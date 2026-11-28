//! Worlds (saves) of one instance: list with name/size/last-played read from
//! `level.dat`, zip backups into the instance's `backups/` folder, and delete.
//!
//! Worlds live in `minecraft/saves/<folder>/`, each folder containing a
//! `level.dat` (gzip-compressed NBT with the world's display name).

use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};

use fastnbt::Value;
use serde::Serialize;
use tokio::{fs, task};

use crate::error::AppError;
use crate::extras::{dir_size, validate_name};
use crate::instance;

/// One world folder found in the instance's `minecraft/saves` directory.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct World {
    /// The folder's name inside `saves/` (what the other commands take).
    pub folder: String,
    /// Display name read from `level.dat` (falls back to the folder name).
    pub name: String,
    /// Total size of the world folder, in bytes.
    pub size: u64,
    /// When the world was last played (ms since epoch), from `level.dat`.
    pub last_played: Option<i64>,
    /// Game mode of the world ("Survival", "Creative", ...), when known.
    pub game_mode: Option<String>,
}

/// What `level.dat` says about a world.
struct LevelMeta {
    /// Display name of the world.
    name: String,
    /// Last played time (ms since epoch).
    last_played: Option<i64>,
    /// Game mode ("Survival", "Creative", ...), when the file says it.
    game_mode: Option<String>,
}

/// The `saves/` folder of one instance.
fn saves_dir(instances_dir: &Path, id: &str) -> PathBuf {
    instance::minecraft_dir(instances_dir, id).join("saves")
}

/// The instance's backup folder, next to the game directory.
fn backups_dir(instances_dir: &Path, id: &str) -> PathBuf {
    instance::instance_dir(instances_dir, id).join("backups")
}

/// Current time in ms since the Unix epoch (backup file names, same format
/// as the timestamps in `instance.json`).
fn current_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// Decompresses gzip bytes; empty output when the data is not gzip.
fn gzip_decompress(bytes: &[u8]) -> Vec<u8> {
    let mut output = Vec::new();
    let mut decoder = flate2::read::GzDecoder::new(bytes);
    if Read::read_to_end(&mut decoder, &mut output).is_err() {
        output.clear();
    }
    output
}

/// Reads a world's display name, last-played time and game mode from raw
/// `level.dat` bytes. Any missing or unreadable field falls back (folder
/// name, no time, no game mode).
fn level_dat_meta(bytes: &[u8], fallback: &str) -> LevelMeta {
    let fallback_meta = LevelMeta {
        name: fallback.to_string(),
        last_played: None,
        game_mode: None,
    };
    let decompressed = gzip_decompress(bytes);
    let Ok(root) = fastnbt::from_bytes::<Value>(&decompressed) else {
        return fallback_meta;
    };
    let Value::Compound(root_fields) = &root else {
        return fallback_meta;
    };
    let Some(Value::Compound(data)) = root_fields.get("Data") else {
        return fallback_meta;
    };
    let name = data
        .get("LevelName")
        .and_then(|value| value.as_str())
        .unwrap_or(fallback)
        .to_string();
    let last_played = data.get("LastPlayed").and_then(|value| value.as_i64());
    let game_mode = game_mode_name(data);
    LevelMeta {
        name,
        last_played,
        game_mode,
    }
}

/// The game mode of a world, read from the `Data` compound of `level.dat`.
///
/// Vanilla stores the mode as a number (`GameType`) and a separate `hardcore`
/// flag. Older files may miss both, in which case the mode is unknown.
fn game_mode_name(data: &HashMap<String, Value>) -> Option<String> {
    // "hardcore" is a byte: 1 means the world is a hardcore world.
    let hardcore = data
        .get("hardcore")
        .and_then(|value| value.as_i64())
        .unwrap_or(0)
        != 0;
    if hardcore {
        return Some("Hardcore".to_string());
    }
    let game_type = data.get("GameType").and_then(|value| value.as_i64())?;
    let name = match game_type {
        0 => "Survival",
        1 => "Creative",
        2 => "Adventure",
        3 => "Spectator",
        _ => return None,
    };
    Some(name.to_string())
}

/// Lists the worlds of one instance, sorted by display name. Folders without
/// a `level.dat` are not worlds and are skipped.
pub async fn list(instances_dir: &Path, id: &str) -> Result<Vec<World>, AppError> {
    instance::validate_id(id)?;
    let saves = saves_dir(instances_dir, id);
    let mut worlds = Vec::new();
    let Ok(mut entries) = fs::read_dir(&saves).await else {
        return Ok(worlds); // no saves folder (or unreadable) = no worlds
    };
    while let Some(entry) = entries.next_entry().await? {
        let is_dir = entry.file_type().await.map(|t| t.is_dir()).unwrap_or(false);
        let level_dat = entry.path().join("level.dat");
        let is_world = fs::metadata(&level_dat)
            .await
            .map(|metadata| metadata.is_file())
            .unwrap_or(false);
        if !is_dir || !is_world {
            continue;
        }
        let folder = entry.file_name().to_string_lossy().into_owned();
        let bytes = match fs::read(&level_dat).await {
            Ok(bytes) => bytes,
            Err(error) => {
                // The world is still listed (the folder name is used as the
                // name), but the user should know the file is unreadable.
                tracing::warn!("could not read {level_dat:?}: {error}");
                Vec::new()
            }
        };
        let meta = level_dat_meta(&bytes, &folder);
        let size = dir_size(&entry.path()).await;
        worlds.push(World {
            folder,
            name: meta.name,
            size,
            last_played: meta.last_played,
            game_mode: meta.game_mode,
        });
    }
    worlds.sort_by_key(|world| world.name.to_lowercase());
    Ok(worlds)
}

/// Backs up a world: zips the whole world folder into the instance's
/// `backups/` folder and returns the backup's file name.
pub async fn backup(
    instances_dir: &Path,
    id: &str,
    world_folder: &str,
) -> Result<String, AppError> {
    instance::validate_id(id)?;
    validate_name(world_folder)?;
    let world = saves_dir(instances_dir, id).join(world_folder);
    // The async file system is used here so the check cannot block the UI.
    let is_dir = fs::metadata(&world)
        .await
        .map(|metadata| metadata.is_dir())
        .unwrap_or(false);
    if !is_dir {
        return Err(AppError::message(format!(
            "World '{world_folder}' was not found in this instance"
        )));
    }
    let backups = backups_dir(instances_dir, id);
    fs::create_dir_all(&backups).await?;
    let file_name = format!("{world_folder}-{}.zip", current_millis());
    let dest = backups.join(&file_name);
    tracing::info!("Backing up world '{world_folder}' to {}", dest.display());
    // Zip writing is disk-bound, so run it on the blocking thread pool.
    let source = world.clone();
    task::spawn_blocking(move || write_backup_zip(&source, &dest))
        .await
        .map_err(|error| AppError::message(format!("Backup task failed: {error}")))??;
    Ok(file_name)
}

/// Blocking zip writer for a world backup (runs on the blocking thread pool).
/// Files are streamed, so large worlds do not need to fit into memory.
fn write_backup_zip(world: &Path, dest: &Path) -> Result<(), AppError> {
    let files = collect_files(world)?;
    let output = std::fs::File::create(dest)
        .map_err(|error| AppError::message(format!("cannot create the backup file: {error}")))?;
    let mut zip = zip::ZipWriter::new(std::io::BufWriter::new(output));
    for (name, path) in &files {
        let mut file = std::fs::File::open(path).map_err(AppError::Io)?;
        zip.start_file(name.clone(), zip::write::SimpleFileOptions::default())
            .map_err(|error| {
                AppError::message(format!("could not add '{name}' to the backup: {error}"))
            })?;
        std::io::copy(&mut file, &mut zip).map_err(AppError::Io)?;
    }
    let mut output = zip
        .finish()
        .map_err(|error| AppError::message(format!("could not finish the backup: {error}")))?;
    std::io::Write::flush(&mut output).map_err(AppError::Io)
}

/// Collects every file of a world as (zip entry name, absolute path) pairs.
/// Entry names use forward slashes and start with the world folder name.
fn collect_files(world: &Path) -> Result<Vec<(String, PathBuf)>, AppError> {
    let world_name = world
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut files = Vec::new();
    let mut stack = vec![world.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for entry in std::fs::read_dir(&dir).map_err(AppError::Io)? {
            let entry = entry.map_err(AppError::Io)?;
            let path = entry.path();
            if path.is_dir() {
                stack.push(path);
            } else {
                // "sub/dir/file.dat" -> "WorldName/sub/dir/file.dat"
                let relative = path
                    .strip_prefix(world)
                    .map_err(|_| AppError::message("world folder path mismatch"))?
                    .to_string_lossy()
                    .replace('\\', "/");
                files.push((format!("{world_name}/{relative}"), path));
            }
        }
    }
    Ok(files)
}

/// Returns the world's `icon.png` as a `data:` URL, or an empty string when
/// the world has no icon. The game saves a small square picture per world.
pub async fn read_icon(
    instances_dir: &Path,
    id: &str,
    world_folder: &str,
) -> Result<String, AppError> {
    instance::validate_id(id)?;
    validate_name(world_folder)?;
    let path = saves_dir(instances_dir, id)
        .join(world_folder)
        .join("icon.png");
    let Ok(bytes) = fs::read(&path).await else {
        // No icon is normal, so this is not an error.
        return Ok(String::new());
    };
    use base64::Engine as _;
    let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:image/png;base64,{encoded}"))
}

/// Deletes a world folder for good.
pub async fn delete(instances_dir: &Path, id: &str, world_folder: &str) -> Result<(), AppError> {
    instance::validate_id(id)?;
    validate_name(world_folder)?;
    let world = saves_dir(instances_dir, id).join(world_folder);
    // The async file system is used here so the check cannot block the UI.
    let is_dir = fs::metadata(&world)
        .await
        .map(|metadata| metadata.is_dir())
        .unwrap_or(false);
    if !is_dir {
        return Err(AppError::message(format!(
            "World '{world_folder}' was not found in this instance"
        )));
    }
    fs::remove_dir_all(world).await?;
    tracing::info!("Deleted world '{world_folder}'");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    /// Creates an instance in a temporary folder for one test.
    async fn temp_instance() -> (tempfile::TempDir, PathBuf, String) {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        (temp, instances, instance.id)
    }

    /// Builds a valid gzipped `level.dat` with the given world name.
    fn test_level_dat(name: &str) -> Vec<u8> {
        test_level_dat_with_mode(name, None, false)
    }

    /// Builds a gzipped `level.dat` with a game mode (`0` = survival,
    /// `1` = creative, ...) and an optional hardcore flag.
    fn test_level_dat_with_mode(name: &str, game_type: Option<i32>, hardcore: bool) -> Vec<u8> {
        let mut data = HashMap::from([
            ("LevelName".to_string(), Value::String(name.to_string())),
            ("LastPlayed".to_string(), Value::Long(1_234)),
        ]);
        if let Some(game_type) = game_type {
            data.insert("GameType".to_string(), Value::Int(game_type));
        }
        if hardcore {
            data.insert("hardcore".to_string(), Value::Byte(1));
        }
        let root = Value::Compound(HashMap::from([("Data".to_string(), Value::Compound(data))]));
        let nbt = fastnbt::to_bytes(&root).expect("NBT should serialize");
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        std::io::Write::write_all(&mut gz, &nbt).expect("gzip write should work");
        gz.finish().expect("gzip should finish")
    }

    /// Creates a world folder with a `level.dat` and one extra file.
    async fn create_world(
        instances: &Path,
        id: &str,
        folder: &str,
        name: &str,
    ) -> Result<(), AppError> {
        let world = saves_dir(instances, id).join(folder);
        fs::create_dir_all(&world).await?;
        fs::write(world.join("level.dat"), test_level_dat(name)).await?;
        fs::write(world.join("notes.txt"), "hello").await?;
        Ok(())
    }

    #[tokio::test]
    async fn list_finds_worlds_with_name_size_and_time() {
        let (_temp, instances, id) = temp_instance().await;
        create_world(&instances, &id, "MyWorld", "My World")
            .await
            .expect("world should be created");

        let worlds = list(&instances, &id).await.expect("list should succeed");
        assert_eq!(worlds.len(), 1);
        assert_eq!(worlds[0].folder, "MyWorld");
        assert_eq!(worlds[0].name, "My World");
        assert_eq!(worlds[0].last_played, Some(1_234));
        // size covers level.dat + notes.txt
        assert!(worlds[0].size > 0);
    }

    #[tokio::test]
    async fn list_skips_folders_without_level_dat_and_bad_files() {
        let (_temp, instances, id) = temp_instance().await;
        create_world(&instances, &id, "Good", "Good")
            .await
            .expect("world should be created");
        // A folder without level.dat and a plain file are not worlds.
        fs::create_dir_all(saves_dir(&instances, &id).join("not-a-world"))
            .await
            .unwrap();
        fs::write(saves_dir(&instances, &id).join("loose_file.txt"), "x")
            .await
            .unwrap();

        let worlds = list(&instances, &id).await.expect("list should succeed");
        assert_eq!(worlds.len(), 1);
        assert_eq!(worlds[0].folder, "Good");
    }

    #[tokio::test]
    async fn missing_saves_folder_is_an_empty_list() {
        let (_temp, instances, id) = temp_instance().await;
        let worlds = list(&instances, &id).await.expect("list should succeed");
        assert!(worlds.is_empty());
    }

    #[tokio::test]
    async fn backup_writes_a_zip_with_the_world_contents() {
        let (_temp, instances, id) = temp_instance().await;
        create_world(&instances, &id, "ZipMe", "Zip Me")
            .await
            .expect("world should be created");

        let file_name = backup(&instances, &id, "ZipMe")
            .await
            .expect("backup should succeed");
        let dest = backups_dir(&instances, &id).join(&file_name);
        assert!(dest.is_file(), "the backup file should exist");
        assert!(file_name.starts_with("ZipMe-"));

        // The zip contains the world's files under the world folder.
        let mut archive =
            zip::ZipArchive::new(std::fs::File::open(&dest).expect("zip should open"))
                .expect("zip should parse");
        assert!(archive.by_name("ZipMe/level.dat").is_ok());
        assert!(archive.by_name("ZipMe/notes.txt").is_ok());
    }

    #[tokio::test]
    async fn backup_rejects_unknown_and_path_shaped_folders() {
        let (_temp, instances, id) = temp_instance().await;
        assert!(backup(&instances, &id, "Nope").await.is_err());
        assert!(backup(&instances, &id, "../evil").await.is_err());
    }

    #[tokio::test]
    async fn list_reads_the_game_mode_of_a_world() {
        let (_temp, instances, id) = temp_instance().await;
        let world = saves_dir(&instances, &id).join("Creative");
        fs::create_dir_all(&world).await.unwrap();
        fs::write(
            world.join("level.dat"),
            test_level_dat_with_mode("Creative World", Some(1), false),
        )
        .await
        .unwrap();

        let worlds = list(&instances, &id).await.expect("list should succeed");
        assert_eq!(worlds[0].game_mode.as_deref(), Some("Creative"));
    }

    #[tokio::test]
    async fn hardcore_worlds_are_named_hardcore() {
        let (_temp, instances, id) = temp_instance().await;
        let world = saves_dir(&instances, &id).join("Hard");
        fs::create_dir_all(&world).await.unwrap();
        fs::write(
            world.join("level.dat"),
            test_level_dat_with_mode("Hard World", Some(0), true),
        )
        .await
        .unwrap();

        let worlds = list(&instances, &id).await.expect("list should succeed");
        assert_eq!(worlds[0].game_mode.as_deref(), Some("Hardcore"));
    }

    #[tokio::test]
    async fn a_world_without_a_game_type_has_no_game_mode() {
        let (_temp, instances, id) = temp_instance().await;
        create_world(&instances, &id, "Plain", "Plain")
            .await
            .expect("world should be created");

        let worlds = list(&instances, &id).await.expect("list should succeed");
        assert_eq!(worlds[0].game_mode, None);
    }

    #[tokio::test]
    async fn read_icon_returns_the_world_picture_or_nothing() {
        let (_temp, instances, id) = temp_instance().await;
        create_world(&instances, &id, "WithIcon", "With Icon")
            .await
            .expect("world should be created");
        // A world without an icon gives an empty string, not an error.
        assert_eq!(
            read_icon(&instances, &id, "WithIcon").await.unwrap(),
            String::new()
        );

        let world = saves_dir(&instances, &id).join("WithIcon");
        fs::write(world.join("icon.png"), b"pngbytes")
            .await
            .unwrap();
        let url = read_icon(&instances, &id, "WithIcon").await.unwrap();
        assert!(url.starts_with("data:image/png;base64,"));
    }

    #[tokio::test]
    async fn delete_removes_the_world_folder() {
        let (_temp, instances, id) = temp_instance().await;
        create_world(&instances, &id, "Doomed", "Doomed")
            .await
            .expect("world should be created");

        delete(&instances, &id, "Doomed")
            .await
            .expect("delete should succeed");
        assert!(!saves_dir(&instances, &id).join("Doomed").exists());
        // A second delete and bad names are refused.
        assert!(delete(&instances, &id, "Doomed").await.is_err());
        assert!(delete(&instances, &id, "..").await.is_err());
    }
}
