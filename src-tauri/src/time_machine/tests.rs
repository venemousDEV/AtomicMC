use super::*;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use tempfile::{TempDir, tempdir};

const INSTANCE: &str = "11111111-2222-3333-4444-555555555555";

fn write(path: &Path, bytes: &[u8]) {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    fs::write(path, bytes).unwrap();
}

fn game(temp: &TempDir) -> PathBuf {
    temp.path().join("minecraft")
}

fn store(temp: &TempDir) -> PathBuf {
    temp.path().join("timemachine")
}

fn meta() -> serde_json::Value {
    serde_json::json!({ "mcVersion": "1.21.1", "loader": "fabric" })
}

fn manifest_path(store: &Path, instance_id: &str, id: &str) -> PathBuf {
    store.join(instance_id).join("snapshots").join(format!("{id}.json"))
}

fn manifest_json(store: &Path, instance_id: &str, id: &str) -> serde_json::Value {
    let text = fs::read_to_string(manifest_path(store, instance_id, id)).unwrap();
    serde_json::from_str(&text).unwrap()
}

fn manifest_paths(store: &Path, instance_id: &str, id: &str) -> Vec<String> {
    let mut paths: Vec<String> = manifest_json(store, instance_id, id)["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["path"].as_str().unwrap().to_string())
        .collect();
    paths.sort();
    paths
}

fn walk_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let meta = fs::symlink_metadata(&path).unwrap();
        if meta.file_type().is_dir() {
            walk_files(&path, &mut *out);
        } else {
            out.push(path);
        }
    }
}

fn object_files(store: &Path, instance_id: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    walk_files(&store.join(instance_id).join("objects"), &mut out);
    out.sort();
    out
}

fn manifest_files(store: &Path, instance_id: &str, id: &str) -> Vec<serde_json::Value> {
    manifest_json(store, instance_id, id)["files"]
        .as_array()
        .unwrap()
        .clone()
}

/// Creates a directory link (an NTFS junction on Windows). Returns false when
/// the OS refuses, so the test can be skipped quietly.
fn try_dir_link(link: &Path, target: &Path) -> bool {
    if let Some(parent) = link.parent() {
        fs::create_dir_all(parent).unwrap();
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::symlink_dir;
        use std::os::windows::process::CommandExt;
        // `mklink` is a cmd built-in, so the whole command goes as one raw
        // argument; passing it piece by piece makes cmd misread the switches.
        let command = format!("mklink /J \"{}\" \"{}\"", link.display(), target.display());
        let out = std::process::Command::new("cmd")
            .arg("/C")
            .raw_arg(command)
            .output();
        if matches!(out, Ok(o) if o.status.success()) {
            return true;
        }
        symlink_dir(target, link).is_ok()
    }
    #[cfg(not(windows))]
    {
        std::os::unix::fs::symlink(target, link).is_ok()
    }
}

#[tokio::test]
async fn modsandconfigs_captures_only_mods_config_and_options() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"mod-a");
    write(&g.join("config/b.toml"), b"setting = true");
    write(&g.join("options.txt"), b"fov:0.5");
    write(&g.join("saves/world/level.dat"), b"world-data");
    write(&g.join("logs/latest.log"), b"log");

    let snap = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "first", meta())
        .await
        .unwrap();

    assert_eq!(
        manifest_paths(&s, INSTANCE, &snap.id),
        vec!["config/b.toml", "mods/a.jar", "options.txt"]
    );
    assert_eq!(snap.file_count, 3);
    assert_eq!(snap.worlds, Vec::<String>::new());
    assert_eq!(snap.total_bytes, 5 + 14 + 7);
    assert_eq!(object_files(&s, INSTANCE).len(), 3);
    assert_eq!(snap.meta, meta());
    assert_eq!(snap.reason, SnapshotReason::Manual);
    assert_eq!(snap.scope, Scope::ModsAndConfigs);
    assert_eq!(snap.label, "first");
}

#[tokio::test]
async fn identical_content_is_stored_once() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"content-a");
    write(&g.join("config/b.toml"), b"content-b");

    let one = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "one", meta())
        .await
        .unwrap();
    let two = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::GameExit, "two", meta())
        .await
        .unwrap();

    assert_eq!(one.file_count, 2);
    assert_eq!(two.file_count, 2);
    assert_eq!(object_files(&s, INSTANCE).len(), one.file_count as usize);
    assert_eq!(object_files(&s, INSTANCE).len(), 2);
}

#[tokio::test]
async fn restore_round_trip_brings_back_a_removed_mod_and_removes_an_added_one() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"mod-a");
    write(&g.join("config/c.toml"), b"original-config");
    write(&g.join("options.txt"), b"original-options");

    let snap = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "before", meta())
        .await
        .unwrap();

    fs::remove_file(g.join("mods/a.jar")).unwrap();
    write(&g.join("mods/new.jar"), b"added-later");
    write(&g.join("mods/extra/thing.jar"), b"nested-added-later");
    write(&g.join("config/c.toml"), b"changed-config");
    fs::remove_file(g.join("options.txt")).unwrap();

    let restored = restore(&s, &g, INSTANCE, &snap.id).await.unwrap();

    assert_eq!(restored.id, snap.id);
    assert_eq!(fs::read(g.join("mods/a.jar")).unwrap(), b"mod-a");
    assert!(!g.join("mods/new.jar").exists());
    assert!(!g.join("mods/extra/thing.jar").exists());
    assert_eq!(fs::read(g.join("config/c.toml")).unwrap(), b"original-config");
    assert_eq!(fs::read(g.join("options.txt")).unwrap(), b"original-options");
}

#[tokio::test]
async fn restore_makes_a_beforerestore_snapshot_first() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"mod-a");
    let snap = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "before", meta())
        .await
        .unwrap();

    fs::remove_file(g.join("mods/a.jar")).unwrap();
    write(&g.join("mods/later.jar"), b"later");
    restore(&s, &g, INSTANCE, &snap.id).await.unwrap();

    let all = list(&s, INSTANCE).await.unwrap();
    assert_eq!(all.len(), 2);
    let safety = &all[0];
    assert_eq!(safety.reason, SnapshotReason::BeforeRestore);
    assert_eq!(safety.scope, snap.scope);
    assert!(safety.id != snap.id);
    assert_eq!(manifest_paths(&s, INSTANCE, &safety.id), vec!["mods/later.jar"]);
    assert_eq!(all[1].id, snap.id);
    assert_eq!(all[1].reason, SnapshotReason::Manual);
}

#[tokio::test]
async fn restore_leaves_files_with_matching_hashes_untouched() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    let kept = g.join("mods/kept.jar");
    let changed = g.join("config/changed.toml");
    write(&kept, b"same");
    write(&changed, b"before");

    let old = SystemTime::UNIX_EPOCH + Duration::from_secs(1_700_000_000);
    fs::OpenOptions::new().write(true).open(&kept).unwrap().set_modified(old).unwrap();

    let snap = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "before", meta())
        .await
        .unwrap();

    write(&changed, b"after");
    restore(&s, &g, INSTANCE, &snap.id).await.unwrap();

    assert_eq!(fs::metadata(&kept).unwrap().modified().unwrap(), old);
    assert_eq!(fs::read(&kept).unwrap(), b"same");
    assert_eq!(fs::read(&changed).unwrap(), b"before");
}

#[tokio::test]
async fn plusworlds_includes_only_changed_worlds() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/m.jar"), b"mod");
    write(&g.join("saves/w1/level.dat"), b"w1 data");
    write(&g.join("saves/w2/level.dat"), b"w2 data");

    let first = create(&s, &g, INSTANCE, Scope::PlusWorlds, SnapshotReason::GameExit, "one", meta())
        .await
        .unwrap();
    let mut worlds = first.worlds.clone();
    worlds.sort();
    assert_eq!(worlds, vec!["w1", "w2"]);
    assert_eq!(
        manifest_paths(&s, INSTANCE, &first.id),
        vec!["mods/m.jar", "saves/w1/level.dat", "saves/w2/level.dat"]
    );

    fs::write(g.join("saves/w2/level.dat"), b"w2 data changed").unwrap();

    let second = create(&s, &g, INSTANCE, Scope::PlusWorlds, SnapshotReason::GameExit, "two", meta())
        .await
        .unwrap();
    assert_eq!(second.worlds, vec!["w2"]);
    assert_eq!(
        manifest_paths(&s, INSTANCE, &second.id),
        vec!["mods/m.jar", "saves/w2/level.dat"]
    );

    let third = create(&s, &g, INSTANCE, Scope::PlusWorlds, SnapshotReason::GameExit, "three", meta())
        .await
        .unwrap();
    assert!(third.worlds.is_empty());
    assert_eq!(manifest_paths(&s, INSTANCE, &third.id), vec!["mods/m.jar"]);
}

#[tokio::test]
async fn everything_includes_all_worlds() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/m.jar"), b"mod");
    write(&g.join("saves/w1/level.dat"), b"w1 data");
    write(&g.join("saves/w2/level.dat"), b"w2 data");
    create(&s, &g, INSTANCE, Scope::Everything, SnapshotReason::GameExit, "one", meta())
        .await
        .unwrap();

    let second = create(&s, &g, INSTANCE, Scope::Everything, SnapshotReason::Manual, "two", meta())
        .await
        .unwrap();
    let mut worlds = second.worlds.clone();
    worlds.sort();
    assert_eq!(worlds, vec!["w1", "w2"]);
    assert_eq!(
        manifest_paths(&s, INSTANCE, &second.id),
        vec!["mods/m.jar", "saves/w1/level.dat", "saves/w2/level.dat"]
    );
}

#[tokio::test]
async fn restore_replaces_only_the_worlds_in_the_snapshot() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/m.jar"), b"mod");
    write(&g.join("saves/w1/level.dat"), b"w1 original");
    create(&s, &g, INSTANCE, Scope::Everything, SnapshotReason::Manual, "one", meta())
        .await
        .unwrap();

    write(&g.join("saves/w2/level.dat"), b"w2 original");
    let snap = create(&s, &g, INSTANCE, Scope::PlusWorlds, SnapshotReason::Manual, "two", meta())
        .await
        .unwrap();
    assert_eq!(snap.worlds, vec!["w2"]);

    // Change both worlds, add a file to w2 and create a third world.
    write(&g.join("saves/w1/level.dat"), b"w1 modified later");
    write(&g.join("saves/w1/extra.dat"), b"keep me");
    write(&g.join("saves/w2/level.dat"), b"w2 modified later");
    write(&g.join("saves/w2/added/extra.dat"), b"remove me");
    write(&g.join("saves/w3/level.dat"), b"w3 untouched");

    restore(&s, &g, INSTANCE, &snap.id).await.unwrap();

    // w2 was in the snapshot, so it is replaced exactly.
    assert_eq!(fs::read(g.join("saves/w2/level.dat")).unwrap(), b"w2 original");
    assert!(!g.join("saves/w2/added/extra.dat").exists());
    // w1 and w3 were not in the snapshot, so they are untouched.
    assert_eq!(fs::read(g.join("saves/w1/level.dat")).unwrap(), b"w1 modified later");
    assert_eq!(fs::read(g.join("saves/w1/extra.dat")).unwrap(), b"keep me");
    assert_eq!(fs::read(g.join("saves/w3/level.dat")).unwrap(), b"w3 untouched");
}

#[tokio::test]
async fn junctions_and_symlinks_are_skipped() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    let outside = temp.path().join("outside");
    write(&outside.join("secret.txt"), b"do not touch");

    write(&g.join("mods/real.jar"), b"real");
    if !try_dir_link(&g.join("mods/linked"), &outside) {
        // The OS refused to create a link, so there is nothing to test.
        return;
    }

    let snap = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "one", meta())
        .await
        .unwrap();
    assert_eq!(manifest_paths(&s, INSTANCE, &snap.id), vec!["mods/real.jar"]);
    assert_eq!(snap.file_count, 1);

    // A link added after the snapshot must not be followed during restore,
    // and removing it must not delete the folder it points to.
    let after = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "two", meta())
        .await
        .unwrap();
    assert!(after.id != snap.id);
    restore(&s, &g, INSTANCE, &snap.id).await.unwrap();
    assert_eq!(fs::read(outside.join("secret.txt")).unwrap(), b"do not touch");
}

#[tokio::test]
async fn prune_keeps_the_newest_thirty_and_five_per_world() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/m.jar"), b"mod");
    write(&g.join("saves/w/level.dat"), b"world");

    let mut ids = Vec::new();
    for i in 0..32 {
        let info = create(&s, &g, INSTANCE, Scope::Everything, SnapshotReason::Manual, &format!("s{i}"), meta())
            .await
            .unwrap();
        ids.push(info.id);
    }
    assert_eq!(list(&s, INSTANCE).await.unwrap().len(), 32);

    prune(&s, INSTANCE, &Retention::default()).await.unwrap();

    let remaining = list(&s, INSTANCE).await.unwrap();
    assert_eq!(remaining.len(), 30);
    let mut with_world = 0;
    for info in &remaining {
        let has_world_file = manifest_paths(&s, INSTANCE, &info.id)
            .iter()
            .any(|p| p.starts_with("saves/"));
        if has_world_file {
            with_world += 1;
            assert_eq!(info.worlds, vec!["w"]);
            assert_eq!(info.file_count, 2);
        } else {
            assert!(info.worlds.is_empty());
            assert_eq!(info.file_count, 1);
        }
    }
    assert_eq!(with_world, 5);
    // The newest five snapshots are the ones that keep the world.
    for info in remaining.iter().take(5) {
        assert_eq!(info.worlds, vec!["w"]);
    }
    for info in remaining.iter().skip(5) {
        assert!(info.worlds.is_empty());
    }

    // A snapshot left with no files at all is deleted by prune.
    let other = "empty-instance";
    let empty_game = temp.path().join("empty-game");
    fs::create_dir_all(empty_game.join("mods")).unwrap();
    let empty = create(&s, &empty_game, other, Scope::ModsAndConfigs, SnapshotReason::Manual, "empty", meta())
        .await
        .unwrap();
    assert_eq!(empty.file_count, 0);
    prune(&s, other, &Retention::default()).await.unwrap();
    assert!(list(&s, other).await.unwrap().is_empty());
}

#[tokio::test]
async fn prune_deletes_objects_no_manifest_uses() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"first version");
    create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "one", meta())
        .await
        .unwrap();
    write(&g.join("mods/a.jar"), b"second version with new bytes");
    let second = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "two", meta())
        .await
        .unwrap();
    assert_eq!(object_files(&s, INSTANCE).len(), 2);

    prune(&s, INSTANCE, &Retention { max_snapshots: 1, snapshots_per_world: 5 })
        .await
        .unwrap();

    let left = list(&s, INSTANCE).await.unwrap();
    assert_eq!(left.len(), 1);
    assert_eq!(left[0].id, second.id);
    let objects = object_files(&s, INSTANCE);
    assert_eq!(objects.len(), 1);
    assert_eq!(fs::read(&objects[0]).unwrap(), b"second version with new bytes");
}

#[tokio::test]
async fn usage_counts_each_object_once() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"same content");
    write(&g.join("mods/b.jar"), b"same content");
    write(&g.join("config/c.toml"), b"other content here");

    let snap = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "one", meta())
        .await
        .unwrap();
    create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "two", meta())
        .await
        .unwrap();

    assert_eq!(snap.file_count, 3);
    let objects = object_files(&s, INSTANCE);
    assert_eq!(objects.len(), 2);
    let expected: u64 = objects.iter().map(|p| fs::metadata(p).unwrap().len()).sum();
    assert_eq!(expected, 12 + 18);
    assert_eq!(usage_bytes(&s, INSTANCE).await.unwrap(), expected);
    // A missing store simply uses zero bytes.
    assert_eq!(usage_bytes(&s, "no-such-instance").await.unwrap(), 0);
}

#[tokio::test]
async fn list_is_newest_first_and_skips_a_corrupt_manifest() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"a");
    let one = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "one", meta())
        .await
        .unwrap();
    let two = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "two", meta())
        .await
        .unwrap();
    let three = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "three", meta())
        .await
        .unwrap();

    let snaps = s.join(INSTANCE).join("snapshots");
    fs::write(snaps.join("9999999999999-dead.json"), b"{ not valid json").unwrap();
    fs::write(snaps.join("also-broken.json"), b"").unwrap();

    let all = list(&s, INSTANCE).await.unwrap();
    let ids: Vec<&str> = all.iter().map(|x| x.id.as_str()).collect();
    assert_eq!(ids, vec![three.id.as_str(), two.id.as_str(), one.id.as_str()]);
    assert!(all[0].created_ms >= all[1].created_ms);
    assert!(all[1].created_ms >= all[2].created_ms);

    // Listing an instance that has no snapshots is an empty list, not an error.
    assert!(list(&s, "never-snapshotted").await.unwrap().is_empty());
}

#[tokio::test]
async fn concurrent_creates_on_one_instance_do_not_corrupt_the_store() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    write(&g.join("mods/a.jar"), b"a");
    write(&g.join("config/b.toml"), b"b");

    let mut handles = Vec::new();
    for i in 0..8 {
        let s = s.clone();
        let g = g.clone();
        handles.push(tokio::spawn(async move {
            create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, &format!("c{i}"), meta())
                .await
        }));
    }
    let mut ids = Vec::new();
    for handle in handles {
        ids.push(handle.await.unwrap().unwrap().id);
    }
    ids.sort();
    ids.dedup();
    assert_eq!(ids.len(), 8);

    let all = list(&s, INSTANCE).await.unwrap();
    assert_eq!(all.len(), 8);
    for info in &all {
        assert_eq!(info.file_count, 2);
    }
    assert_eq!(object_files(&s, INSTANCE).len(), 2);
}

#[tokio::test]
async fn unicode_and_space_paths_round_trip() {
    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    let mod_path = g.join("mods/мой мод (v2).jar");
    let cfg_path = g.join("config/my settings/привет мир.toml");
    let world_file = g.join("saves/world with space/данные.dat");
    write(&mod_path, "мод".as_bytes());
    write(&cfg_path, b"key = value");
    write(&world_file, "мир".as_bytes());

    let snap = create(&s, &g, INSTANCE, Scope::Everything, SnapshotReason::Manual, "юникод", meta())
        .await
        .unwrap();

    let paths = manifest_paths(&s, INSTANCE, &snap.id);
    assert!(paths.contains(&"mods/мой мод (v2).jar".to_string()));
    assert!(paths.contains(&"config/my settings/привет мир.toml".to_string()));
    assert!(paths.contains(&"saves/world with space/данные.dat".to_string()));
    for p in &paths {
        assert!(!p.contains('\\'), "paths in manifests use forward slashes: {p}");
    }
    assert_eq!(snap.worlds, vec!["world with space"]);

    fs::remove_file(&mod_path).unwrap();
    fs::remove_file(&cfg_path).unwrap();
    fs::remove_file(&world_file).unwrap();
    restore(&s, &g, INSTANCE, &snap.id).await.unwrap();

    assert_eq!(fs::read(&mod_path).unwrap(), "мод".as_bytes());
    assert_eq!(fs::read(&cfg_path).unwrap(), b"key = value");
    assert_eq!(fs::read(&world_file).unwrap(), "мир".as_bytes());
}

#[cfg(windows)]
#[tokio::test]
async fn restore_into_a_locked_file_returns_an_error_and_keeps_the_beforerestore_snapshot() {
    use std::os::windows::fs::OpenOptionsExt;

    let temp = tempdir().unwrap();
    let (g, s) = (game(&temp), store(&temp));
    let locked = g.join("mods/locked.jar");
    write(&locked, b"original bytes");
    let snap = create(&s, &g, INSTANCE, Scope::ModsAndConfigs, SnapshotReason::Manual, "before", meta())
        .await
        .unwrap();

    // Change the file so restore has to overwrite it, and hold it open for
    // writing while allowing reads (share_mode 1 = FILE_SHARE_READ). The
    // safety snapshot can still read the file, but restore cannot replace it.
    write(&locked, b"changed bytes");
    let handle = fs::OpenOptions::new().write(true).share_mode(1).open(&locked).unwrap();

    let result = restore(&s, &g, INSTANCE, &snap.id).await;
    assert!(result.is_err());

    drop(handle);

    let all = list(&s, INSTANCE).await.unwrap();
    assert_eq!(all.len(), 2);
    let safety = &all[0];
    assert_eq!(safety.reason, SnapshotReason::BeforeRestore);
    let safety_paths = manifest_paths(&s, INSTANCE, &safety.id);
    let entry = manifest_files(&s, INSTANCE, &safety.id)
        .into_iter()
        .find(|f| f["path"] == "mods/locked.jar")
        .unwrap();
    assert!(entry["sha256"].as_str().unwrap().len() == 64);
    // The safety snapshot captured the changed bytes, so the user can roll back.
    let objects_dir = s.join(INSTANCE).join("objects");
    let mut objects = Vec::new();
    walk_files(&objects_dir, &mut objects);
    let safety_hash = entry["sha256"].as_str().unwrap();
    let safety_obj = objects
        .iter()
        .find(|p| p.file_name().unwrap().to_str().unwrap() == safety_hash)
        .unwrap();
    assert_eq!(fs::read(safety_obj).unwrap(), b"changed bytes");
    assert!(safety_paths.contains(&"mods/locked.jar".to_string()));
}
