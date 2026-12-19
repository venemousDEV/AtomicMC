//! Instance model and on-disk storage.
//!
//! Each instance is a separate Minecraft installation with its own settings,
//! like instances in Prism Launcher. On disk every instance is a folder under
//! `instances/<id>/`:
//!
//! - `instance.json` — the instance settings (the [`Instance`] struct).
//! - `minecraft/`    — the game directory the game runs in (saves, mods, ...).
//!
//! Every storage function takes the `instances/` folder as an argument instead
//! of resolving it itself. That keeps the module testable: unit tests pass a
//! temporary directory, the Tauri commands pass the real one from `paths`.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::error::AppError;

pub mod groups;
pub mod icons;

/// RAM reserved to the game by default: the starting heap size, in megabytes.
pub const DEFAULT_MEMORY_MIN_MB: u32 = 512;
/// RAM reserved to the game by default: the maximum heap size, in megabytes.
pub const DEFAULT_MEMORY_MAX_MB: u32 = 4096;

/// The mod loader an instance uses. Fabric and Quilt install loader
/// libraries and launch through the loader's own main class; Forge and
/// NeoForge will be added in a later phase.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Loader {
    /// Vanilla Minecraft, no mod loader installed.
    #[default]
    None,
    /// Fabric (meta.fabricmc.net).
    Fabric,
    /// Quilt (meta.quiltmc.org).
    Quilt,
}

impl Loader {
    /// Parses a loader name as the frontend sends it ("none", "fabric",
    /// "quilt"). Empty text means vanilla, so old callers keep working.
    pub fn parse(text: &str) -> Result<Loader, AppError> {
        match text.trim().to_lowercase().as_str() {
            "" | "none" => Ok(Loader::None),
            "fabric" => Ok(Loader::Fabric),
            "quilt" => Ok(Loader::Quilt),
            other => Err(AppError::message(format!(
                "'{other}' is not a supported mod loader (use none, fabric or quilt)"
            ))),
        }
    }

    /// The lowercase name, the same form serde stores in `instance.json`.
    pub fn as_str(&self) -> &'static str {
        match self {
            Loader::None => "none",
            Loader::Fabric => "fabric",
            Loader::Quilt => "quilt",
        }
    }
}

/// One game instance: its settings are stored in `instances/<id>/instance.json`.
/// Times (`created`, `last_played`) are milliseconds since the Unix epoch,
/// the same format JavaScript's `Date.now()` produces for the frontend.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    /// Unique id (a UUID), also the name of the instance's folder.
    pub id: String,
    /// Display name shown in the UI.
    pub name: String,
    /// Icon: a key the frontend resolves to a picture (empty = default icon).
    pub icon: String,
    /// Optional group name, used to organize the instance list.
    pub group: Option<String>,
    /// Minecraft version this instance runs.
    pub mc_version: String,
    /// Mod loader in use.
    pub loader: Loader,
    /// The loader's version (e.g. "0.16.14"); `None` for vanilla or when
    /// not chosen yet.
    #[serde(default)]
    pub loader_version: Option<String>,
    /// Optional path to a specific Java executable; empty = auto-detect.
    #[serde(default)]
    pub java_path: Option<String>,
    /// Free-form user notes shown in the settings dialog.
    #[serde(default)]
    pub notes: String,
    /// Minimum RAM for the game, in megabytes.
    pub memory_min: u32,
    /// Maximum RAM for the game, in megabytes.
    pub memory_max: u32,
    /// Extra JVM arguments the user can type, split by spaces at launch time.
    pub jvm_args: String,
    /// Extra environment variables for the game, one `KEY=VALUE` per line.
    #[serde(default)]
    pub env_vars: String,
    /// Command run before the game starts (in the game directory); a
    /// non-zero exit aborts the launch.
    #[serde(default)]
    pub pre_launch_command: String,
    /// Command run after the game exits (in the game directory); failures
    /// are logged but never stop the launcher.
    #[serde(default)]
    pub post_exit_command: String,
    /// When the instance was created (ms since the Unix epoch).
    pub created: i64,
    /// When the instance was last played, or `None` if it never was.
    pub last_played: Option<i64>,
    /// Total time played, in seconds (the launcher adds it up after every
    /// game session ends; `0` = never played).
    #[serde(default)]
    pub play_time: i64,
    /// Optional Time Machine level just for this instance. `None` follows
    /// the launcher-wide default in `config.json`.
    #[serde(default)]
    pub time_machine_scope: Option<crate::time_machine::Scope>,
}

/// Returns the current time as milliseconds since the Unix epoch, or 0 if
/// the system clock is before 1970 (should never happen).
fn now_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// Folder of one instance: `<instances_dir>/<id>`.
pub fn instance_dir(instances_dir: &Path, id: &str) -> PathBuf {
    instances_dir.join(id)
}

/// The game directory of one instance: `<instances_dir>/<id>/minecraft`.
pub fn minecraft_dir(instances_dir: &Path, id: &str) -> PathBuf {
    instance_dir(instances_dir, id).join("minecraft")
}

/// Path of the `instance.json` file of one instance.
fn json_file(instances_dir: &Path, id: &str) -> PathBuf {
    instance_dir(instances_dir, id).join("instance.json")
}

/// Checks that an id is a real UUID. Ids become folder names, so this also
/// stops anything path-shaped that a user might send (`..`, `C:\`, ...).
/// `pub(crate)` so the `extras` module can validate ids too.
pub(crate) fn validate_id(id: &str) -> Result<(), AppError> {
    uuid::Uuid::parse_str(id)
        .map(|_| ())
        .map_err(|_| AppError::message(format!("'{id}' is not a valid instance id")))
}

/// Checks the user-editable fields of an instance.
fn validate_instance(instance: &Instance) -> Result<(), AppError> {
    if instance.name.trim().is_empty() {
        return Err(AppError::message("Instance name cannot be empty"));
    }
    if instance.mc_version.trim().is_empty() {
        return Err(AppError::message(
            "Instance needs a Minecraft version, but none was given",
        ));
    }
    if instance.memory_min > instance.memory_max {
        return Err(AppError::message(
            "Minimum memory cannot be larger than maximum memory",
        ));
    }
    Ok(())
}

/// Writes an instance's `instance.json` (and makes sure its folders exist).
/// Call it after every change so the file on disk is always current.
async fn save(instances_dir: &Path, instance: &Instance) -> Result<(), AppError> {
    validate_instance(instance)?;
    fs::create_dir_all(minecraft_dir(instances_dir, &instance.id)).await?;
    let json = serde_json::to_string_pretty(instance)?;
    fs::write(json_file(instances_dir, &instance.id), json).await?;
    Ok(())
}

/// Creates a new instance: makes its folder (with an empty `minecraft/`
/// folder inside), writes `instance.json` and returns the new instance.
pub async fn create(
    instances_dir: &Path,
    name: &str,
    mc_version: &str,
    group: Option<&str>,
    icon: Option<&str>,
) -> Result<Instance, AppError> {
    let instance = Instance {
        id: uuid::Uuid::new_v4().to_string(),
        name: name.trim().to_string(),
        icon: icon.unwrap_or_default().to_string(),
        group: group
            .map(|group| group.trim().to_string())
            .filter(|group| !group.is_empty()),
        mc_version: mc_version.trim().to_string(),
        loader: Loader::None,
        loader_version: None,
        java_path: None,
        notes: String::new(),
        memory_min: DEFAULT_MEMORY_MIN_MB,
        memory_max: DEFAULT_MEMORY_MAX_MB,
        jvm_args: String::new(),
        env_vars: String::new(),
        pre_launch_command: String::new(),
        post_exit_command: String::new(),
        created: now_millis(),
        last_played: None,
        play_time: 0,
        time_machine_scope: None,
    };
    save(instances_dir, &instance).await?;
    tracing::info!("Created instance '{}' ({})", instance.name, instance.id);
    Ok(instance)
}

/// Reads one instance's `instance.json`.
async fn read_one(instances_dir: &Path, id: &str) -> Result<Instance, AppError> {
    let path = json_file(instances_dir, id);
    let text = fs::read_to_string(&path).await.map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            AppError::message("This instance does not exist (its folder was not found)")
        } else {
            AppError::Io(error)
        }
    })?;
    serde_json::from_str(&text)
        .map_err(|error| AppError::message(format!("instance.json of '{id}' is broken: {error}")))
}

/// Returns every instance found in `instances/`, sorted by name.
///
/// Folders without a readable `instance.json` are skipped with a warning, so
/// one broken or half-deleted instance cannot hide all the others.
pub async fn list(instances_dir: &Path) -> Result<Vec<Instance>, AppError> {
    fs::create_dir_all(instances_dir).await?;
    let mut instances = Vec::new();
    let mut entries = fs::read_dir(instances_dir).await?;
    while let Some(entry) = entries.next_entry().await? {
        let id = entry.file_name().to_string_lossy().into_owned();
        let json_path = json_file(instances_dir, &id);
        let is_file = fs::metadata(&json_path)
            .await
            .map(|metadata| metadata.is_file())
            .unwrap_or(false);
        if !is_file {
            continue; // not an instance folder
        }
        match read_one(instances_dir, &id).await {
            Ok(instance) => instances.push(instance),
            Err(error) => {
                tracing::warn!("Skipping instance folder '{id}': {error}");
            }
        }
    }
    instances.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(instances)
}

/// Returns one instance by id. The id must be a UUID, which also makes the
/// path built from it safe against input like `..`.
pub async fn get(instances_dir: &Path, id: &str) -> Result<Instance, AppError> {
    validate_id(id)?;
    read_one(instances_dir, id).await
}

/// Saves user edits to an instance. The id in `edit` selects the instance and
/// the fields the launcher manages itself (`created`, `last_played`,
/// `play_time`) are kept from the file on disk instead of trusting the caller.
pub async fn update(instances_dir: &Path, edit: &Instance) -> Result<Instance, AppError> {
    validate_id(&edit.id)?;
    let mut stored = edit.clone();
    let current = read_one(instances_dir, &edit.id).await?;
    stored.created = current.created;
    stored.last_played = current.last_played;
    stored.play_time = current.play_time;
    save(instances_dir, &stored).await?;
    tracing::info!("Updated instance '{}'", stored.name);
    Ok(stored)
}

/// Records a play session: sets `last_played` to `started_at` (ms since the
/// Unix epoch) and adds the session length to the total `play_time`. The
/// launcher calls this when a game starts (duration 0, so "last played" is
/// up to date immediately) and again when it exits with the real duration.
pub async fn record_play(
    instances_dir: &Path,
    id: &str,
    started_at: i64,
    duration_ms: i64,
) -> Result<Instance, AppError> {
    validate_id(id)?;
    let mut instance = read_one(instances_dir, id).await?;
    instance.last_played = Some(started_at);
    // Round the session up to whole seconds; durations under a second add 0.
    // (`div_ceil` on signed ints is still unstable, so this is done by hand.)
    instance.play_time += (duration_ms + 999) / 1000;
    save(instances_dir, &instance).await?;
    Ok(instance)
}

/// Whether a directory entry is a junction or symbolic link. On Windows a
/// junction reports as a folder, so `FileType::is_symlink` alone is not
/// enough; the `junction` crate recognizes those reparse points.
pub(crate) fn is_link(path: &Path, file_type: &std::fs::FileType) -> bool {
    if file_type.is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        junction::exists(path).unwrap_or(false)
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        false
    }
}

/// Whether `path` itself is a junction or symbolic link (without following it).
pub(crate) fn is_link_path(path: &Path) -> bool {
    match std::fs::symlink_metadata(path) {
        Ok(metadata) => is_link(path, &metadata.file_type()),
        Err(_) => false,
    }
}

/// Removes a junction or symbolic link itself, leaving its target untouched.
fn remove_link(path: &Path) -> Result<(), AppError> {
    #[cfg(windows)]
    if junction::exists(path).unwrap_or(false) {
        junction::delete(path).map_err(|error| {
            AppError::message(format!(
                "Could not remove the junction '{}': {error}",
                path.display()
            ))
        })?;
        // Clearing the reparse point leaves the empty directory itself behind;
        // remove that entry too so the parent folder can be deleted.
        if let Err(error) = std::fs::remove_dir(path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            return Err(error.into());
        }
        return Ok(());
    }
    let link_is_dir = std::fs::metadata(path)
        .map(|metadata| metadata.is_dir())
        .unwrap_or(false);
    if link_is_dir {
        if std::fs::remove_dir(path).is_err() {
            std::fs::remove_file(path)?;
        }
    } else {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

/// Deletes a folder tree without ever following a junction or symlink: a
/// link is removed itself, so shared content outside the folder survives.
pub(crate) async fn remove_dir_all_safe(path: &Path) -> Result<(), AppError> {
    if is_link_path(path) {
        remove_link(path)?;
        return Ok(());
    }
    let mut entries = fs::read_dir(path).await?;
    while let Some(entry) = entries.next_entry().await? {
        let entry_path = entry.path();
        let file_type = entry.file_type().await?;
        if is_link(&entry_path, &file_type) {
            remove_link(&entry_path)?;
        } else if file_type.is_dir() {
            Box::pin(remove_dir_all_safe(&entry_path)).await?;
        } else {
            fs::remove_file(&entry_path).await?;
        }
    }
    fs::remove_dir(path).await?;
    Ok(())
}

/// Deletes an instance by removing its whole folder (settings and game files).
pub async fn delete(instances_dir: &Path, id: &str) -> Result<(), AppError> {
    validate_id(id)?;
    let dir = instance_dir(instances_dir, id);
    // The async file system is used here so the check cannot block the UI.
    let exists = fs::metadata(&dir).await.is_ok();
    if !exists {
        return Err(AppError::message("This instance does not exist"));
    }
    // Shared folders are junctions inside the instance; remove those links
    // instead of walking into the shared content.
    remove_dir_all_safe(&dir).await?;
    tracing::info!("Deleted instance '{id}'");
    Ok(())
}

/// Copies a folder and everything inside it (recursively) to a new location.
/// Junctions and symlinks are skipped so shared content is never duplicated
/// or followed into another folder.
pub(crate) async fn copy_dir(from: &Path, to: &Path) -> Result<(), AppError> {
    fs::create_dir_all(to).await?;
    let mut entries = fs::read_dir(from).await?;
    while let Some(entry) = entries.next_entry().await? {
        let from_path = entry.path();
        let file_type = entry.file_type().await?;
        if is_link(&from_path, &file_type) {
            continue;
        }
        let to_path = to.join(entry.file_name());
        if file_type.is_dir() {
            // `Box::pin` is needed because `copy_dir` calls itself: it puts the
            // nested future on the heap instead of the stack, which keeps its
            // size finite so the compiler accepts the recursion.
            Box::pin(copy_dir(&from_path, &to_path)).await?;
        } else {
            fs::copy(&from_path, &to_path).await?;
        }
    }
    Ok(())
}

/// Duplicates an instance: copies the whole folder to a new id and writes a
/// fresh `instance.json` with the new name. The copy starts out as "never
/// played", because it is a different instance.
pub async fn duplicate(
    instances_dir: &Path,
    id: &str,
    new_name: &str,
) -> Result<Instance, AppError> {
    validate_id(id)?;
    let source = get(instances_dir, id).await?;
    if new_name.trim().is_empty() {
        return Err(AppError::message("Instance name cannot be empty"));
    }
    let new_id = uuid::Uuid::new_v4().to_string();
    copy_dir(
        &instance_dir(instances_dir, id),
        &instance_dir(instances_dir, &new_id),
    )
    .await?;

    let mut copy = source;
    copy.id = new_id;
    copy.name = new_name.trim().to_string();
    copy.created = now_millis();
    copy.last_played = None;
    copy.play_time = 0;
    save(instances_dir, &copy).await?;
    tracing::info!("Duplicated instance '{}' as '{}'", copy.name, copy.id);
    Ok(copy)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Creates an empty temporary `instances/` folder for one test.
    /// The `TempDir` value must stay alive: dropping it deletes the folder.
    async fn temp_instances_dir() -> (tempfile::TempDir, PathBuf) {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let dir = temp.path().join("instances");
        fs::create_dir_all(&dir)
            .await
            .expect("instances dir should be created");
        (temp, dir)
    }

    #[tokio::test]
    async fn create_writes_json_and_folders() {
        let (_temp, dir) = temp_instances_dir().await;

        let instance = create(&dir, "  My World  ", "1.21.4", Some("Survival"), None)
            .await
            .expect("create should succeed");

        // Name and group are trimmed and stored clean.
        assert_eq!(instance.name, "My World");
        assert_eq!(instance.group.as_deref(), Some("Survival"));
        // An empty icon stays an empty string, id is a real UUID.
        assert_eq!(instance.icon, "");
        uuid::Uuid::parse_str(&instance.id).expect("id should be a UUID");
        // Defaults and timestamps are filled in.
        assert_eq!(instance.loader, Loader::None);
        assert_eq!(instance.loader_version, None);
        assert_eq!(instance.memory_min, DEFAULT_MEMORY_MIN_MB);
        assert_eq!(instance.memory_max, DEFAULT_MEMORY_MAX_MB);
        assert_eq!(instance.last_played, None);

        // The folder structure exists on disk, next to each other.
        assert!(minecraft_dir(&dir, &instance.id).is_dir());
        assert!(json_file(&dir, &instance.id).is_file());

        // The saved JSON round-trips to the same values.
        let saved = read_one(&dir, &instance.id)
            .await
            .expect("json should parse");
        assert_eq!(saved.name, "My World");
        assert_eq!(saved.mc_version, "1.21.4");
    }

    #[test]
    fn loader_names_round_trip() {
        for name in ["none", "fabric", "quilt"] {
            let loader = Loader::parse(name).expect("a known loader name parses");
            assert_eq!(loader.as_str(), name);
        }
        // Case and whitespace do not matter, empty means vanilla.
        assert_eq!(Loader::parse("  Fabric ").expect("trimmed"), Loader::Fabric);
        assert_eq!(Loader::parse("").expect("empty is vanilla"), Loader::None);
        // Unknown loaders are refused with a readable error.
        let error = Loader::parse("forge").expect_err("forge is not supported yet");
        assert!(error.to_string().contains("not a supported mod loader"));
    }

    #[test]
    fn old_instance_json_without_loader_version_loads() {
        // `loaderVersion` did not exist before the loader phase; serde's
        // default must keep such files loading.
        let old = r#"{
            "id": "abc", "name": "Old", "icon": "", "group": null,
            "mcVersion": "1.21.4", "loader": "fabric",
            "javaPath": null, "memoryMin": 512, "memoryMax": 4096,
            "jvmArgs": "", "envVars": "", "preLaunchCommand": "",
            "postExitCommand": "", "created": 0, "lastPlayed": null
        }"#;
        let instance: Instance = serde_json::from_str(old).expect("old json should parse");
        assert_eq!(instance.loader, Loader::Fabric);
        assert_eq!(instance.loader_version, None);
        // The play-time fields are newer still; they default for old files.
        assert_eq!(instance.play_time, 0);
        assert_eq!(instance.notes, "");
    }

    #[test]
    fn old_instance_json_without_time_machine_scope_loads() {
        // The per-instance Time Machine override is optional: an instance
        // that never chose one follows the launcher default.
        let old = r#"{
            "id": "abc", "name": "Old", "icon": "", "group": null,
            "mcVersion": "1.21.4", "loader": "none",
            "javaPath": null, "memoryMin": 512, "memoryMax": 4096,
            "jvmArgs": "", "envVars": "", "preLaunchCommand": "",
            "postExitCommand": "", "created": 0, "lastPlayed": null
        }"#;
        let instance: Instance = serde_json::from_str(old).expect("old json should parse");
        assert_eq!(instance.time_machine_scope, None);
    }

    #[tokio::test]
    async fn list_returns_created_instances_sorted_by_name() {
        let (_temp, dir) = temp_instances_dir().await;

        let _b = create(&dir, "Beta", "1.8.9", None, None).await.unwrap();
        let _a = create(&dir, "alpha world", "b1.7.3", None, None)
            .await
            .unwrap();

        let listed = list(&dir).await.expect("list should succeed");
        let names: Vec<&str> = listed.iter().map(|i| i.name.as_str()).collect();
        assert_eq!(names, ["alpha world", "Beta"]);
    }

    #[tokio::test]
    async fn list_skips_folders_without_instance_json() {
        let (_temp, dir) = temp_instances_dir().await;

        create(&dir, "Good", "1.21.4", None, None).await.unwrap();
        // A random folder that did not come from the launcher.
        fs::create_dir_all(dir.join("not-an-instance"))
            .await
            .unwrap();

        let listed = list(&dir).await.expect("list should succeed");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].name, "Good");
    }

    #[tokio::test]
    async fn get_unknown_or_bad_id_is_an_error() {
        let (_temp, dir) = temp_instances_dir().await;

        // A UUID that was never created.
        let missing = get(&dir, &uuid::Uuid::new_v4().to_string()).await;
        assert!(missing.is_err(), "getting a missing instance should fail");

        // Something that is not a UUID (would be unsafe as a folder name).
        let bad = get(&dir, "..\\evil").await;
        assert!(bad.is_err(), "getting a non-UUID id should fail");
    }

    #[tokio::test]
    async fn update_keeps_created_and_last_played() {
        let (_temp, dir) = temp_instances_dir().await;
        let original = create(&dir, "Mine", "1.21.4", None, None).await.unwrap();

        // The frontend sends the whole instance with changes applied.
        let mut edit = original.clone();
        edit.name = "Renamed".to_string();
        edit.java_path = Some("C:\\Java\\bin\\javaw.exe".to_string());
        edit.memory_max = 8192;
        edit.created = 0;
        edit.last_played = Some(123_456);

        let updated = update(&dir, &edit).await.expect("update should succeed");

        assert_eq!(updated.name, "Renamed");
        assert_eq!(
            updated.java_path.as_deref(),
            Some("C:\\Java\\bin\\javaw.exe")
        );
        assert_eq!(updated.memory_max, 8192);
        // Launcher-managed fields survive unchanged.
        assert_eq!(updated.created, original.created);
        assert_eq!(updated.last_played, None);
        assert_eq!(updated.play_time, 0);

        let on_disk = get(&dir, &original.id).await.unwrap();
        assert_eq!(on_disk, updated, "the file should match the result");
    }

    #[tokio::test]
    async fn record_play_tracks_last_played_and_total_time() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = create(&dir, "Played", "1.21.4", None, None).await.unwrap();

        // When the game starts: "last played" moves, total time does not.
        let started = record_play(&dir, &instance.id, 1_000, 0)
            .await
            .expect("start record should succeed");
        assert_eq!(started.last_played, Some(1_000));
        assert_eq!(started.play_time, 0);

        // When the game exits: the session length is added (rounded up to
        // whole seconds; 1500 ms counts as 2).
        let exited = record_play(&dir, &instance.id, 1_000, 1_500)
            .await
            .expect("exit record should succeed");
        assert_eq!(exited.last_played, Some(1_000));
        assert_eq!(exited.play_time, 2);

        // A second session keeps adding up.
        let again = record_play(&dir, &instance.id, 5_000, 60_000)
            .await
            .expect("second session should be recorded");
        assert_eq!(again.last_played, Some(5_000));
        assert_eq!(again.play_time, 62);
    }

    #[tokio::test]
    async fn update_rejects_min_memory_over_max() {
        let (_temp, dir) = temp_instances_dir().await;
        let original = create(&dir, "Bad memory", "1.21.4", None, None)
            .await
            .unwrap();

        let mut edit = original.clone();
        edit.memory_min = 4096;
        edit.memory_max = 2048;

        let result = update(&dir, &edit).await;
        assert!(result.is_err(), "min > max should be rejected");
        assert_eq!(
            result.unwrap_err().to_string(),
            "Minimum memory cannot be larger than maximum memory"
        );
    }

    #[tokio::test]
    async fn delete_removes_the_instance_folder() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = create(&dir, "Doomed", "1.21.4", None, None).await.unwrap();

        delete(&dir, &instance.id)
            .await
            .expect("delete should succeed");

        assert!(
            !instance_dir(&dir, &instance.id).exists(),
            "folder should be gone"
        );
        // A second delete fails because the instance no longer exists.
        assert!(delete(&dir, &instance.id).await.is_err());
        // Other instances are untouched.
        let _other = create(&dir, "Safe", "1.21.4", None, None).await.unwrap();
        assert_eq!(list(&dir).await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn duplicate_copies_minecraft_folder_and_resets_played_time() {
        let (_temp, dir) = temp_instances_dir().await;
        let original = create(&dir, "Worlds", "1.21.4", None, None).await.unwrap();

        // Put a "save" in the minecraft folder, as if the user had played.
        let saves = minecraft_dir(&dir, &original.id).join("saves");
        fs::create_dir_all(&saves).await.unwrap();
        fs::write(saves.join("world.txt"), "hello").await.unwrap();

        let copy = duplicate(&dir, &original.id, "Worlds Copy")
            .await
            .expect("duplicate should succeed");

        // New identity, new name, reset timestamps.
        assert_ne!(copy.id, original.id);
        assert_eq!(copy.name, "Worlds Copy");
        assert_eq!(copy.mc_version, "1.21.4");
        assert!(copy.last_played.is_none());

        // The copied folder contains the game directory contents...
        let copied_save = minecraft_dir(&dir, &copy.id)
            .join("saves")
            .join("world.txt");
        assert_eq!(fs::read_to_string(copied_save).await.unwrap(), "hello");
        // ...and both instances are listed.
        assert_eq!(list(&dir).await.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn duplicate_rejects_empty_name() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = create(&dir, "Source", "1.21.4", None, None).await.unwrap();

        let result = duplicate(&dir, &instance.id, "   ").await;
        assert!(result.is_err(), "an empty name should be rejected");
        // Only the original exists, nothing was partially copied.
        assert_eq!(list(&dir).await.unwrap().len(), 1);
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn deleting_an_instance_with_a_junction_keeps_the_shared_content() {
        let (temp, dir) = temp_instances_dir().await;
        let shared_saves = temp.path().join("shared-content").join("saves");
        fs::create_dir_all(shared_saves.join("World"))
            .await
            .unwrap();
        fs::write(shared_saves.join("World").join("level.dat"), "keep-me")
            .await
            .unwrap();

        let instance = create(&dir, "Shared", "1.21.4", None, None).await.unwrap();
        let local_saves = minecraft_dir(&dir, &instance.id).join("saves");
        junction::create(&shared_saves, &local_saves).expect("junction should be created");

        delete(&dir, &instance.id)
            .await
            .expect("delete should succeed");

        assert!(!instance_dir(&dir, &instance.id).exists());
        assert_eq!(
            fs::read_to_string(shared_saves.join("World").join("level.dat"))
                .await
                .unwrap(),
            "keep-me"
        );
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn duplicating_an_instance_skips_junctions_and_the_clone_joins_no_group() {
        let (temp, dir) = temp_instances_dir().await;
        let shared_dir = temp.path().join("shared");
        let sync_file = temp.path().join("sync.json");
        let original = create(&dir, "Source", "1.21.4", None, None).await.unwrap();
        let saves = minecraft_dir(&dir, &original.id).join("saves");
        fs::create_dir_all(saves.join("World")).await.unwrap();
        fs::write(saves.join("World").join("level.dat"), "shared-world")
            .await
            .unwrap();
        fs::write(
            minecraft_dir(&dir, &original.id).join("options.txt"),
            "fov:90",
        )
        .await
        .unwrap();

        let group = crate::sharing::create_group(
            &sync_file,
            "Friends",
            vec![crate::sharing::SharedItem::Saves],
        )
        .await
        .unwrap();
        crate::sharing::join(&sync_file, &shared_dir, &dir, &group.id, &original.id)
            .await
            .unwrap();
        assert!(
            junction::exists(minecraft_dir(&dir, &original.id).join("saves")).unwrap(),
            "setup: the original should share its saves through a junction"
        );

        let copy = duplicate(&dir, &original.id, "Copy")
            .await
            .expect("duplicate should succeed");

        // The clone is a separate instance and did not join the original's group.
        let groups = crate::sharing::list(&sync_file).await.unwrap();
        assert!(groups.iter().all(|group| !group.members.contains(&copy.id)));
        assert!(
            groups
                .iter()
                .any(|group| group.members.contains(&original.id))
        );
        // The junction was skipped rather than copied, and the shared world is intact.
        let clone_saves = minecraft_dir(&dir, &copy.id).join("saves");
        assert!(
            !clone_saves.exists(),
            "the junction should not be copied into the clone"
        );
        assert_eq!(
            fs::read_to_string(minecraft_dir(&dir, &copy.id).join("options.txt"))
                .await
                .unwrap(),
            "fov:90"
        );
        assert_eq!(
            fs::read_to_string(
                shared_dir
                    .join(&group.id)
                    .join("saves")
                    .join("World")
                    .join("level.dat")
            )
            .await
            .unwrap(),
            "shared-world"
        );
        // The original still shares its saves.
        assert!(junction::exists(minecraft_dir(&dir, &original.id).join("saves")).unwrap());
        assert_eq!(
            fs::read_to_string(
                minecraft_dir(&dir, &original.id)
                    .join("saves")
                    .join("World")
                    .join("level.dat")
            )
            .await
            .unwrap(),
            "shared-world"
        );
    }
}
