//! Resource packs and shader packs of one instance, and the `options.txt`
//! switches that enable them.
//!
//! `options.txt` uses `key:value` lines. The two keys that matter here:
//!
//! - `resourcePacks` — a JSON list like `["vanilla","file/Pack.zip"]`
//!   (folder packs use `folder/<name>`); a pack is on when listed.
//! - `shaderPack` — the one selected shader pack file (Iris/OptiFine style),
//!   empty = no shader pack, so enabling one disables any other.
//!
//! Every other option line is kept as-is when saving.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tokio::fs;

use crate::error::AppError;
use crate::extras::{dir_size, validate_name};
use crate::instance;

/// One resource or shader pack found in the instance's pack folder.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePack {
    /// File (or folder) name inside the pack folder.
    pub filename: String,
    /// Size, in bytes (for folders: all files inside).
    pub size: u64,
    /// Whether the pack is enabled according to options.txt.
    pub enabled: bool,
}

/// Path of the instance's `minecraft/options.txt`.
fn options_file(instances_dir: &Path, id: &str) -> PathBuf {
    instance::minecraft_dir(instances_dir, id).join("options.txt")
}

/// Path of one pack folder (`resourcepacks` or `shaderpacks`) of an instance.
fn packs_dir(instances_dir: &Path, id: &str, folder: &str) -> PathBuf {
    instance::minecraft_dir(instances_dir, id).join(folder)
}

/// Parses options.txt text into ordered (key, value) pairs. Values may
/// contain ':' themselves (paths), so only the first ':' splits. Lines
/// without a ':' (e.g. blank lines) are skipped.
fn parse_options(text: &str) -> Vec<(String, String)> {
    text.lines()
        .filter_map(|line| line.split_once(':'))
        .map(|(key, value)| (key.trim().to_string(), value.to_string()))
        .collect()
}

/// Reads one options.txt (empty list when the game has not run yet and the
/// file does not exist).
async fn read_options_file(path: &Path) -> Result<Vec<(String, String)>, AppError> {
    match fs::read_to_string(path).await {
        Ok(text) => Ok(parse_options(&text)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(AppError::Io(error)),
    }
}

/// Writes options back to one options.txt, preserving order and unknown lines.
async fn save_options_file(path: &Path, options: &[(String, String)]) -> Result<(), AppError> {
    let mut text = options
        .iter()
        .map(|(key, value)| format!("{key}:{value}"))
        .collect::<Vec<_>>()
        .join("\n");
    text.push('\n');
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).await?;
    }
    fs::write(path, text).await?;
    Ok(())
}

/// Reads the instance's options.txt (empty list when the game has not run
/// yet and the file does not exist).
async fn read_options(instances_dir: &Path, id: &str) -> Result<Vec<(String, String)>, AppError> {
    read_options_file(&options_file(instances_dir, id)).await
}

/// Writes options back to options.txt, preserving order and unknown lines.
async fn save_options(
    instances_dir: &Path,
    id: &str,
    options: &[(String, String)],
) -> Result<(), AppError> {
    save_options_file(&options_file(instances_dir, id), options).await
}

/// Reads an option's value, or "" when the option is missing.
fn option_value(options: &[(String, String)], key: &str) -> String {
    options
        .iter()
        .find(|(name, _)| name == key)
        .map(|(_, value)| value.clone())
        .unwrap_or_default()
}

/// Sets an option's value: replaces an existing line or appends one.
fn set_option(options: &mut Vec<(String, String)>, key: &str, value: String) {
    if let Some(pair) = options.iter_mut().find(|(name, _)| name == key) {
        pair.1 = value;
    } else {
        options.push((key.to_string(), value));
    }
}

/// The resourcePacks option as a list of strings (missing/broken = empty).
fn resource_pack_list(options: &[(String, String)]) -> Vec<String> {
    let raw = option_value(options, "resourcePacks");
    // An empty option means "no packs listed" — the normal case.
    if raw.trim().is_empty() {
        return Vec::new();
    }
    match serde_json::from_str::<Vec<String>>(&raw) {
        Ok(packs) => packs,
        Err(error) => {
            // A broken options.txt must not hide the other settings, but the
            // user should know why the packs look empty.
            tracing::warn!("the resourcePacks option in options.txt is broken: {error}");
            Vec::new()
        }
    }
}

/// The options.txt entry of a pack: `file/<name>` for files, `folder/<name>`
/// for folders (the same form the vanilla game writes).
fn pack_entry(filename: &str, is_dir: bool) -> String {
    if is_dir {
        format!("folder/{filename}")
    } else {
        format!("file/{filename}")
    }
}

/// Lists the files and folders of one pack folder, asking `enabled` whether
/// each pack is on. A missing folder simply means an empty list.
async fn list_packs<F>(
    instances_dir: &Path,
    id: &str,
    folder: &str,
    enabled: F,
) -> Result<Vec<GamePack>, AppError>
where
    F: Fn(&str, bool) -> bool,
{
    instance::validate_id(id)?;
    let dir = packs_dir(instances_dir, id, folder);
    let mut packs = Vec::new();
    let Ok(mut entries) = fs::read_dir(&dir).await else {
        return Ok(packs);
    };
    while let Some(entry) = entries.next_entry().await? {
        let is_dir = entry.file_type().await.map(|t| t.is_dir()).unwrap_or(false);
        let filename = entry.file_name().to_string_lossy().into_owned();
        let is_enabled = enabled(&filename, is_dir);
        let size = if is_dir {
            dir_size(&entry.path()).await
        } else {
            entry
                .metadata()
                .await
                .map(|metadata| metadata.len())
                .unwrap_or(0)
        };
        packs.push(GamePack {
            filename,
            size,
            enabled: is_enabled,
        });
    }
    packs.sort_by_key(|pack| pack.filename.to_lowercase());
    Ok(packs)
}

/// Lists the resource packs of one instance with their enabled state.
pub async fn resource_packs(instances_dir: &Path, id: &str) -> Result<Vec<GamePack>, AppError> {
    let options = read_options(instances_dir, id).await?;
    let enabled = resource_pack_list(&options);
    list_packs(instances_dir, id, "resourcepacks", |filename, is_dir| {
        enabled
            .iter()
            .any(|entry| entry == &pack_entry(filename, is_dir))
    })
    .await
}

/// Enables or disables a resource pack by adding/removing its options.txt
/// entry. The pack must exist in the instance's `resourcepacks` folder.
pub async fn set_resource_pack_enabled(
    instances_dir: &Path,
    id: &str,
    filename: &str,
    enabled: bool,
) -> Result<(), AppError> {
    instance::validate_id(id)?;
    validate_name(filename)?;
    let path = packs_dir(instances_dir, id, "resourcepacks").join(filename);
    // The async file system is used here so the check cannot block the UI.
    let metadata = match fs::metadata(&path).await {
        Ok(metadata) => metadata,
        Err(_) => {
            return Err(AppError::message(format!(
                "Resource pack '{filename}' was not found in this instance"
            )));
        }
    };
    let entry = pack_entry(filename, metadata.is_dir());
    let mut options = read_options(instances_dir, id).await?;
    let mut packs = resource_pack_list(&options);
    if enabled && !packs.contains(&entry) {
        packs.push(entry.clone());
    }
    if !enabled {
        packs.retain(|pack| pack != &entry);
    }
    set_option(
        &mut options,
        "resourcePacks",
        serde_json::to_string(&packs)?,
    );
    save_options(instances_dir, id, &options).await?;
    tracing::info!("Resource pack '{filename}' enabled: {enabled}");
    Ok(())
}

/// Enables or disables one file resource pack given the instance's
/// `minecraft/` folder directly instead of its id. Used by the offline skin
/// pack, which is written into the game folder before a launch. Nothing is
/// written when the option already has the wanted state (so a folder without
/// `options.txt` does not get one for a pack that is being disabled).
pub(crate) async fn set_resource_pack_in_game_dir(
    game_dir: &Path,
    filename: &str,
    enabled: bool,
) -> Result<(), AppError> {
    let path = game_dir.join("options.txt");
    let mut options = read_options_file(&path).await?;
    let entry = pack_entry(filename, false);
    let mut packs = resource_pack_list(&options);
    let was_present = packs.contains(&entry);
    if enabled == was_present {
        return Ok(());
    }
    if enabled {
        packs.push(entry);
    } else {
        packs.retain(|pack| pack != &entry);
    }
    set_option(
        &mut options,
        "resourcePacks",
        serde_json::to_string(&packs)?,
    );
    save_options_file(&path, &options).await?;
    tracing::info!("Resource pack '{filename}' enabled: {enabled}");
    Ok(())
}

/// Deletes a resource or shader pack (file or folder) and clears the
/// options.txt entry that pointed at it, so the game does not keep listing a
/// pack that is gone.
///
/// `kind` is the project type of the pack: `"resourcepack"` or `"shader"`.
pub async fn remove_pack(
    instances_dir: &Path,
    id: &str,
    kind: &str,
    filename: &str,
) -> Result<(), AppError> {
    instance::validate_id(id)?;
    validate_name(filename)?;
    let folder = match kind {
        "resourcepack" => "resourcepacks",
        "shader" => "shaderpacks",
        other => {
            return Err(AppError::message(format!(
                "'{other}' is not a resource pack or a shader pack"
            )));
        }
    };
    let path = packs_dir(instances_dir, id, folder).join(filename);
    // The file type decides the options.txt entry (files and folders are
    // listed differently) and how it is deleted.
    let is_dir = fs::metadata(&path)
        .await
        .map(|metadata| metadata.is_dir())
        .map_err(|_| {
            AppError::message(format!(
                "'{filename}' was not found in {folder}/ of this instance"
            ))
        })?;
    if is_dir {
        fs::remove_dir_all(&path).await?;
    } else {
        fs::remove_file(&path).await?;
    }
    clear_pack_option(instances_dir, id, kind, filename, is_dir).await?;
    tracing::info!("Removed {folder}/{filename}");
    Ok(())
}

/// Removes the options.txt entry of a pack that was just deleted.
async fn clear_pack_option(
    instances_dir: &Path,
    id: &str,
    kind: &str,
    filename: &str,
    is_dir: bool,
) -> Result<(), AppError> {
    let mut options = read_options(instances_dir, id).await?;
    if kind == "resourcepack" {
        let entry = pack_entry(filename, is_dir);
        let mut packs = resource_pack_list(&options);
        let before = packs.len();
        packs.retain(|pack| pack != &entry);
        // Only write options.txt back when an entry really pointed at the
        // pack that was deleted.
        if packs.len() == before {
            return Ok(());
        }
        set_option(
            &mut options,
            "resourcePacks",
            serde_json::to_string(&packs)?,
        );
    } else if option_value(&options, "shaderPack").trim() == filename {
        set_option(&mut options, "shaderPack", String::new());
    } else {
        // Nothing in options.txt pointed at this pack.
        return Ok(());
    }
    save_options(instances_dir, id, &options).await
}

/// Lists the shader packs of one instance. The `shaderPack` option holds the
/// one selected pack's file name (empty or missing = none enabled).
pub async fn shader_packs(instances_dir: &Path, id: &str) -> Result<Vec<GamePack>, AppError> {
    let options = read_options(instances_dir, id).await?;
    let selected = option_value(&options, "shaderPack").trim().to_string();
    list_packs(instances_dir, id, "shaderpacks", |filename, _| {
        !selected.is_empty() && filename == selected
    })
    .await
}

/// Enables or disables the shader pack: `shaderPack` holds the single
/// selected pack, so enabling one pack disables any other.
pub async fn set_shader_pack_enabled(
    instances_dir: &Path,
    id: &str,
    filename: &str,
    enabled: bool,
) -> Result<(), AppError> {
    instance::validate_id(id)?;
    validate_name(filename)?;
    let path = packs_dir(instances_dir, id, "shaderpacks").join(filename);
    // The async file system is used here so the check cannot block the UI.
    if fs::metadata(&path).await.is_err() {
        return Err(AppError::message(format!(
            "Shader pack '{filename}' was not found in this instance"
        )));
    }
    let mut options = read_options(instances_dir, id).await?;
    let value = if enabled {
        filename.to_string()
    } else {
        String::new()
    };
    set_option(&mut options, "shaderPack", value);
    save_options(instances_dir, id, &options).await?;
    tracing::info!("Shader pack '{filename}' enabled: {enabled}");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// Creates an instance with a given options.txt content.
    async fn temp_instance_with_options(text: &str) -> (tempfile::TempDir, PathBuf, String) {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        let minecraft = instance::minecraft_dir(&instances, &instance.id);
        fs::create_dir_all(&minecraft).await.unwrap();
        if !text.is_empty() {
            fs::write(minecraft.join("options.txt"), text)
                .await
                .unwrap();
        }
        (temp, instances, instance.id)
    }

    #[test]
    fn parse_options_splits_on_first_colon_only() {
        let options = parse_options(
            "musicVolume:1.0\nresourcePacks:[\"vanilla\",\"file/a:b.zip\"]\n\nbrokenline",
        );
        assert_eq!(options.len(), 2);
        assert_eq!(options[0], ("musicVolume".to_string(), "1.0".to_string()));
        assert_eq!(
            options[1],
            (
                "resourcePacks".to_string(),
                "[\"vanilla\",\"file/a:b.zip\"]".to_string()
            )
        );
    }

    #[test]
    fn set_option_replaces_or_appends() {
        let mut options = vec![
            ("musicVolume".to_string(), "1.0".to_string()),
            ("resourcePacks".to_string(), "[\"vanilla\"]".to_string()),
        ];
        set_option(
            &mut options,
            "resourcePacks",
            "[\"vanilla\",\"file/X.zip\"]".to_string(),
        );
        set_option(&mut options, "shaderPack", "S.zip".to_string());
        assert_eq!(options[1].1, "[\"vanilla\",\"file/X.zip\"]");
        assert_eq!(option_value(&options, "shaderPack"), "S.zip");
        assert_eq!(option_value(&options, "missing"), "");
    }

    #[tokio::test]
    async fn resource_packs_reflect_options_and_folders() {
        let (temp, instances, id) = temp_instance_with_options(
            "musicVolume:1.0\nresourcePacks:[\"vanilla\",\"file/A.zip\",\"folder/B\"]\n",
        )
        .await;
        let dir = packs_dir(&instances, &id, "resourcepacks");
        fs::create_dir_all(dir.join("B")).await.unwrap();
        fs::write(dir.join("B").join("pack.mcmeta"), "{}")
            .await
            .unwrap();
        std::fs::File::create(dir.join("A.zip"))
            .and_then(|mut file| file.write_all(b"zipbytes"))
            .unwrap();
        fs::write(dir.join("C.zip"), b"other").await.unwrap();

        let packs = resource_packs(&instances, &id)
            .await
            .expect("list should succeed");
        // Sorted by file name, sizes and enabled flags from options.txt.
        assert_eq!(packs.len(), 3);
        assert_eq!(packs[0].filename, "A.zip");
        assert!(packs[0].enabled);
        assert_eq!(packs[0].size, 8);
        assert_eq!(packs[1].filename, "B");
        assert!(packs[1].enabled);
        assert_eq!(packs[2].filename, "C.zip");
        assert!(!packs[2].enabled);

        // Cleanup guard (the temp dir must live until here).
        drop(temp);
    }

    #[tokio::test]
    async fn resource_pack_toggle_writes_options_and_keeps_other_lines() {
        let (_temp, instances, id) = temp_instance_with_options("musicVolume:1.0\n").await;
        // The pack must exist on disk before it can be toggled.
        let dir = packs_dir(&instances, &id, "resourcepacks");
        fs::create_dir_all(&dir).await.unwrap();
        fs::write(dir.join("X.zip"), b"zip").await.unwrap();

        set_resource_pack_enabled(&instances, &id, "X.zip", true)
            .await
            .expect("enable should succeed");
        let text = fs::read_to_string(options_file(&instances, &id))
            .await
            .unwrap();
        assert!(text.contains("resourcePacks:[\"file/X.zip\"]"));
        assert!(text.contains("musicVolume:1.0"), "other options survive");

        // Listing reflects the change.
        let packs = resource_packs(&instances, &id).await.unwrap();
        assert_eq!(packs.len(), 1);
        assert!(packs[0].enabled);

        // Disabling removes the entry again.
        set_resource_pack_enabled(&instances, &id, "X.zip", false)
            .await
            .expect("disable should succeed");
        let text = fs::read_to_string(options_file(&instances, &id))
            .await
            .unwrap();
        assert!(text.contains("resourcePacks:[]"));
    }

    #[tokio::test]
    async fn resource_pack_toggle_rejects_unknown_packs() {
        let (temp, instances, id) = temp_instance_with_options("").await;
        assert!(
            set_resource_pack_enabled(&instances, &id, "../evil", true)
                .await
                .is_err()
        );
        assert!(
            set_resource_pack_enabled(&instances, &id, "missing.zip", true)
                .await
                .is_err()
        );
        drop(temp);
    }

    #[tokio::test]
    async fn shader_packs_enable_one_disable_any_other() {
        let (_temp, instances, id) = temp_instance_with_options("version:4200\n").await;
        let dir = packs_dir(&instances, &id, "shaderpacks");
        fs::create_dir_all(&dir).await.unwrap();
        fs::write(dir.join("A.zip"), b"a").await.unwrap();
        fs::write(dir.join("B.zip"), b"b").await.unwrap();

        // Nothing selected: none are enabled.
        let packs = shader_packs(&instances, &id).await.unwrap();
        assert!(packs.iter().all(|pack| !pack.enabled));

        // Enabling A selects it.
        set_shader_pack_enabled(&instances, &id, "A.zip", true)
            .await
            .unwrap();
        let packs = shader_packs(&instances, &id).await.unwrap();
        assert!(
            packs
                .iter()
                .find(|pack| pack.filename == "A.zip")
                .unwrap()
                .enabled
        );
        assert!(
            !packs
                .iter()
                .find(|pack| pack.filename == "B.zip")
                .unwrap()
                .enabled
        );

        // Enabling B moves the selection (only one shader pack at a time).
        set_shader_pack_enabled(&instances, &id, "B.zip", true)
            .await
            .unwrap();
        let options = read_options(&instances, &id).await.unwrap();
        assert_eq!(option_value(&options, "shaderPack"), "B.zip");

        // Disabling clears the selection.
        set_shader_pack_enabled(&instances, &id, "B.zip", false)
            .await
            .unwrap();
        let packs = shader_packs(&instances, &id).await.unwrap();
        assert!(packs.iter().all(|pack| !pack.enabled));
        let options = read_options(&instances, &id).await.unwrap();
        assert_eq!(option_value(&options, "shaderPack"), "");
    }

    #[tokio::test]
    async fn removing_a_resource_pack_deletes_it_and_clears_its_entry() {
        let (_temp, instances, id) =
            temp_instance_with_options("resourcePacks:[\"vanilla\",\"file/A.zip\"]\n").await;
        let dir = packs_dir(&instances, &id, "resourcepacks");
        fs::create_dir_all(&dir).await.unwrap();
        fs::write(dir.join("A.zip"), b"zip").await.unwrap();

        remove_pack(&instances, &id, "resourcepack", "A.zip")
            .await
            .expect("remove should succeed");
        assert!(!dir.join("A.zip").exists());
        // The pack is gone, so options.txt must not list it any more.
        let options = read_options(&instances, &id).await.unwrap();
        assert_eq!(option_value(&options, "resourcePacks"), "[\"vanilla\"]");
    }

    #[tokio::test]
    async fn removing_a_shader_pack_clears_the_selected_pack() {
        let (_temp, instances, id) = temp_instance_with_options("shaderPack:S.zip\n").await;
        let dir = packs_dir(&instances, &id, "shaderpacks");
        fs::create_dir_all(&dir).await.unwrap();
        fs::write(dir.join("S.zip"), b"zip").await.unwrap();

        remove_pack(&instances, &id, "shader", "S.zip")
            .await
            .expect("remove should succeed");
        assert!(!dir.join("S.zip").exists());
        let options = read_options(&instances, &id).await.unwrap();
        assert_eq!(option_value(&options, "shaderPack"), "");
    }

    #[tokio::test]
    async fn removing_a_pack_folder_removes_the_whole_folder() {
        let (_temp, instances, id) =
            temp_instance_with_options("resourcePacks:[\"folder/B\"]\n").await;
        let dir = packs_dir(&instances, &id, "resourcepacks");
        fs::create_dir_all(dir.join("B")).await.unwrap();
        fs::write(dir.join("B").join("pack.mcmeta"), "{}")
            .await
            .unwrap();

        remove_pack(&instances, &id, "resourcepack", "B")
            .await
            .expect("remove should succeed");
        assert!(!dir.join("B").exists());
        let options = read_options(&instances, &id).await.unwrap();
        assert_eq!(option_value(&options, "resourcePacks"), "[]");
    }

    #[tokio::test]
    async fn removing_a_pack_rejects_unknown_names_and_kinds() {
        let (_temp, instances, id) = temp_instance_with_options("").await;
        assert!(
            remove_pack(&instances, &id, "resourcepack", "../evil")
                .await
                .is_err()
        );
        assert!(
            remove_pack(&instances, &id, "resourcepack", "missing.zip")
                .await
                .is_err()
        );
        assert!(
            remove_pack(&instances, &id, "mod", "whatever.zip")
                .await
                .is_err()
        );
    }
}
