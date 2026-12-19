//! Exporting instances as archives.
//!
//! Two formats are written:
//!
//! - **Plain instance zip** (this launcher's format): `instance.json` (the
//!   instance settings) plus the whole `minecraft/` folder. Importing it
//!   creates an identical instance.
//! - **Modrinth `.mrpack`**: every installed mod / resource pack / shader /
//!   plugin / datapack is looked up on Modrinth by its SHA-1 hash, so the
//!   pack only stores download URLs and hashes and other launchers fetch
//!   the files from Modrinth's CDN. Files Modrinth does not know (custom
//!   builds, jars from other sites) are copied into the pack's `overrides/`
//!   folder instead.
//!
//! Hashing and zip writing are CPU/disk bound, so they run on the blocking
//! thread pool (`spawn_blocking`) and report progress as "install-progress"
//! events with the "export" stage.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::download;
use crate::error::AppError;
use crate::install::{InstallProgress, InstallProgressCallback};
use crate::instance::{self, Instance, Loader};
use crate::mods::{self, PROJECT_FOLDERS};
use crate::packs::EXPORT_STAGE;
use crate::packs::models::{self, ModrinthPackEntry, ModrinthPackHashes, ModrinthPackIndex};

/// Sends one progress snapshot to the frontend callback, if any.
fn emit(
    on_progress: &Option<InstallProgressCallback>,
    stage: &str,
    files_done: u32,
    files_total: u32,
    current_file: Option<String>,
) {
    if let Some(callback) = on_progress {
        callback(&InstallProgress {
            stage: stage.to_string(),
            files_done,
            files_total,
            bytes_done: 0,
            bytes_total: 0,
            current_file,
        });
    }
}

/// Every file under `dir`, as (relative path, absolute path), sorted for a
/// deterministic archive. Empty/missing folders simply produce nothing.
fn collect_files_blocking(dir: &Path) -> Result<Vec<(PathBuf, PathBuf)>, AppError> {
    let mut files = Vec::new();
    collect_inner(dir, dir, &mut files)?;
    files.sort();
    Ok(files)
}

/// The recursive half of [`collect_files_blocking`] (a plain recursive
/// function is fine because it is blocking, not async).
fn collect_inner(
    root: &Path,
    dir: &Path,
    files: &mut Vec<(PathBuf, PathBuf)>,
) -> Result<(), AppError> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        // A folder that does not exist yet simply has no files.
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(AppError::Io(error)),
    };
    for entry in entries {
        let path = entry?.path();
        if path.is_dir() {
            collect_inner(root, &path, files)?;
        } else if path.is_file() {
            let relative = path
                .strip_prefix(root)
                .map_err(|error| {
                    AppError::message(format!(
                        "cannot compute the relative path of {}: {error}",
                        path.display()
                    ))
                })?
                .to_path_buf();
            files.push((relative, path));
        }
    }
    Ok(())
}

/// The files of an instance's mod folders (mods, resourcepacks, ...):
/// (relative path, absolute path). Disabled files (`<name>.disabled`) are
/// skipped — an exported pack installs mods enabled.
fn collect_mod_files_blocking(minecraft_dir: &Path) -> Result<Vec<(PathBuf, PathBuf)>, AppError> {
    let mut files = Vec::new();
    for (_, folder) in PROJECT_FOLDERS {
        let folder_dir = minecraft_dir.join(folder);
        let all = collect_files_blocking(&folder_dir)?;
        // The relative path keeps the mod folder ("mods/b.jar"), because
        // that is the path a pack index names files by.
        files.extend(
            all.into_iter()
                .filter(|(relative, _)| {
                    !relative
                        .to_string_lossy()
                        .to_lowercase()
                        .ends_with(".disabled")
                })
                .map(|(relative, absolute)| (PathBuf::from(*folder).join(relative), absolute)),
        );
    }
    files.sort();
    Ok(files)
}

/// Writes an instance as a plain zip archive (`instance.json` + the whole
/// game directory under `minecraft/`). Re-importable by this launcher.
pub async fn export_zip(instances_dir: &Path, id: &str, dest_path: &Path) -> Result<(), AppError> {
    let stored = instance::get(instances_dir, id).await?;
    let name = stored.name.clone();
    let minecraft_dir = instance::minecraft_dir(instances_dir, id);
    let dest = dest_path.to_path_buf();
    tokio::task::spawn_blocking(move || {
        write_instance_zip_blocking(&stored, &minecraft_dir, &dest)
    })
    .await
    .map_err(|error| AppError::message(format!("writing the export crashed: {error}")))??;
    tracing::info!("Exported instance '{}' to {}", name, dest_path.display());
    Ok(())
}

/// Blocking twin of [`export_zip`]: collects the game files and writes the
/// archive. Files are read fully into memory (game-directory files and mod
/// jars are a few MB each — the big shared downloads never land here).
fn write_instance_zip_blocking(
    instance: &Instance,
    minecraft_dir: &Path,
    dest_path: &Path,
) -> Result<(), AppError> {
    let files = collect_files_blocking(minecraft_dir)?;
    let json = serde_json::to_string_pretty(instance)?;
    let mut zip = open_zip(dest_path)?;
    write_zip_entry(&mut zip, "instance.json", json.as_bytes())?;
    for (relative, absolute) in files {
        let name = format!("minecraft/{}", to_zip_name(&relative));
        write_zip_entry(
            &mut zip,
            &name,
            std::fs::read(&absolute).map_err(AppError::Io)?.as_slice(),
        )?;
    }
    finish_zip(zip)
}

/// Writes an instance as a Modrinth `.mrpack`. Files are matched against
/// Modrinth by SHA-1 (progress as "export" events); anything Modrinth does
/// not know is copied into the pack's `overrides/` folder.
pub async fn export_mrpack(
    instances_dir: &Path,
    id: &str,
    dest_path: &Path,
    client: &reqwest::Client,
    on_progress: Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    let stored = instance::get(instances_dir, id).await?;
    let minecraft_dir = instance::minecraft_dir(instances_dir, id);

    // Walk the mod folders on the blocking pool: could be many files.
    let files = tokio::task::spawn_blocking(move || collect_mod_files_blocking(&minecraft_dir))
        .await
        .map_err(|error| AppError::message(format!("scanning the instance crashed: {error}")))??;
    let total = files.len() as u32;
    emit(&on_progress, EXPORT_STAGE, 0, total, None);

    // Resolve every file: hash it, ask Modrinth which version it is.
    let mut entries: Vec<ModrinthPackEntry> = Vec::new();
    let mut overrides: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (index, (relative, absolute)) in files.iter().enumerate() {
        let zip_name = to_zip_name(relative);
        emit(
            &on_progress,
            EXPORT_STAGE,
            index as u32,
            total,
            Some(zip_name.clone()),
        );
        let sha1 = download::file_sha1(absolute).await?;
        match mods::get_version_file_by_hash(client, &sha1, "sha1").await? {
            Some(version) => match entry_for_file(&version, &sha1, &zip_name) {
                Some(entry) => entries.push(entry),
                // Known version but no matching file entry: keep the file.
                None => overrides.push((relative.clone(), absolute.clone())),
            },
            None => overrides.push((relative.clone(), absolute.clone())),
        }
    }
    emit(&on_progress, EXPORT_STAGE, total, total, None);
    tracing::info!(
        "Export '{}': {} file(s) resolved on Modrinth, {} override(s)",
        stored.name,
        entries.len(),
        overrides.len()
    );

    let index = build_pack_index(&stored, entries);
    let dest = dest_path.to_path_buf();
    tokio::task::spawn_blocking(move || write_mrpack_blocking(&index, &overrides, &dest))
        .await
        .map_err(|error| AppError::message(format!("writing the export crashed: {error}")))??;
    Ok(())
}

/// Builds the index entry for a file matched on Modrinth: the version's
/// file whose SHA-1 is the one we searched for. `None` when that version
/// lists no such file (then the file becomes an override).
fn entry_for_file(
    version: &mods::ModVersion,
    sha1: &str,
    relative: &str,
) -> Option<ModrinthPackEntry> {
    let file = version.files.iter().find(|file| {
        file.hashes
            .sha1
            .as_deref()
            .is_some_and(|hash| hash.eq_ignore_ascii_case(sha1))
    })?;
    // The env block comes from the project type, which the mod folder
    // tells us ("mods" = mod, "resourcepacks" = resourcepack, ...).
    let folder = relative.split('/').next().unwrap_or_default();
    let env = PROJECT_FOLDERS
        .iter()
        .find(|(_, name)| *name == folder)
        .and_then(|(kind, _)| models::env_for_project_type(kind));
    Some(ModrinthPackEntry {
        path: relative.to_string(),
        hashes: ModrinthPackHashes {
            sha1: sha1.to_lowercase(),
            sha512: file.hashes.sha512.clone(),
        },
        env,
        downloads: vec![file.url.clone()],
        file_size: file.size,
    })
}

/// Builds the `modrinth.index.json` document for an exported instance.
fn build_pack_index(instance: &Instance, entries: Vec<ModrinthPackEntry>) -> ModrinthPackIndex {
    let mut dependencies = BTreeMap::new();
    dependencies.insert("minecraft".to_string(), instance.mc_version.clone());
    match instance.loader {
        Loader::Fabric | Loader::Quilt => {
            if let Some(version) = &instance.loader_version {
                let key = if instance.loader == Loader::Fabric {
                    "fabric-loader"
                } else {
                    "quilt-loader"
                };
                dependencies.insert(key.to_string(), version.clone());
            } else {
                tracing::warn!(
                    "instance '{}' uses {} but has no loader version; the pack will not pin one",
                    instance.name,
                    instance.loader.as_str()
                );
            }
        }
        Loader::None => {}
    }
    ModrinthPackIndex {
        format_version: 1,
        game: "minecraft".to_string(),
        version_id: "1.0.0".to_string(),
        project_name: instance.name.clone(),
        files: entries,
        dependencies,
    }
}

/// Converts a relative path into the zip name form (forward slashes).
fn to_zip_name(relative: &Path) -> String {
    relative.to_string_lossy().replace('\\', "/")
}

/// Opens a new zip file for writing (shared by both export formats).
fn open_zip(
    dest_path: &Path,
) -> Result<zip::ZipWriter<std::io::BufWriter<std::fs::File>>, AppError> {
    let output = std::fs::File::create(dest_path).map_err(|error| {
        AppError::message(format!(
            "cannot create the export file {}: {error}",
            dest_path.display()
        ))
    })?;
    Ok(zip::ZipWriter::new(std::io::BufWriter::new(output)))
}

/// Writes one file entry into an export zip.
fn write_zip_entry<W: std::io::Write + std::io::Seek>(
    zip: &mut zip::ZipWriter<W>,
    name: &str,
    content: &[u8],
) -> Result<(), AppError> {
    zip.start_file(name.to_string(), zip::write::SimpleFileOptions::default())
        .map_err(|error| {
            AppError::message(format!("could not add '{name}' to the archive: {error}"))
        })?;
    std::io::Write::write_all(zip, content).map_err(AppError::Io)
}

/// Finishes an export zip (writes the central directory) and flushes it.
fn finish_zip(zip: zip::ZipWriter<std::io::BufWriter<std::fs::File>>) -> Result<(), AppError> {
    let mut output = zip
        .finish()
        .map_err(|error| AppError::message(format!("could not finish the archive: {error}")))?;
    std::io::Write::flush(&mut output).map_err(AppError::Io)
}

/// Blocking twin of the `.mrpack` write: the index JSON plus every override
/// file (also read fully into memory; they are small).
fn write_mrpack_blocking(
    index: &ModrinthPackIndex,
    overrides: &[(PathBuf, PathBuf)],
    dest_path: &Path,
) -> Result<(), AppError> {
    let json = serde_json::to_string_pretty(index)?;
    let mut zip = open_zip(dest_path)?;
    write_zip_entry(&mut zip, "modrinth.index.json", json.as_bytes())?;
    for (relative, absolute) in overrides {
        let name = format!("overrides/{}", to_zip_name(relative));
        let content = std::fs::read(absolute).map_err(AppError::Io)?;
        write_zip_entry(&mut zip, &name, &content)?;
    }
    finish_zip(zip)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::instance::Loader;
    use crate::packs::import::{PackInfo, read_pack_blocking};

    #[test]
    fn mod_files_exclude_disabled_and_sort_deterministically() {
        let temp = tempfile::tempdir().expect("temp dir");
        let minecraft = temp.path().join("minecraft");
        let mods_dir = minecraft.join("mods");
        std::fs::create_dir_all(&mods_dir).expect("mods folder");
        std::fs::create_dir_all(minecraft.join("config")).expect("config folder");
        std::fs::write(mods_dir.join("b.jar"), b"b").expect("mod file");
        std::fs::write(mods_dir.join("a.disabled"), b"off").expect("disabled mod");
        std::fs::write(minecraft.join("config/other.toml"), b"x").expect("config file");

        let files = collect_mod_files_blocking(&minecraft).expect("scan should work");
        // Only enabled mod-folder files; the config folder is not a mod folder.
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].0.to_string_lossy(), "mods\\b.jar");
    }

    #[test]
    fn mod_folders_are_walked_recursively() {
        let temp = tempfile::tempdir().expect("temp dir");
        let nested = temp.path().join("minecraft").join("mods").join("1.20");
        std::fs::create_dir_all(&nested).expect("nested folder");
        std::fs::write(nested.join("deep.jar"), b"d").expect("mod file");

        let files =
            collect_mod_files_blocking(&temp.path().join("minecraft")).expect("scan should work");
        assert_eq!(files.len(), 1);
        assert!(files[0].0.ends_with("deep.jar"));
    }

    #[test]
    fn entry_for_file_matches_the_sha1_case_insensitively() {
        let version = mods::ModVersion {
            id: "v1".to_string(),
            project_id: "p1".to_string(),
            name: "Fabric API".to_string(),
            version_number: "0.100.0".to_string(),
            date_published: None,
            version_type: None,
            game_versions: vec!["1.21.4".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![mods::VersionFile {
                url: "https://cdn.modrinth.com/fabric-api.jar".to_string(),
                filename: "fabric-api.jar".to_string(),
                primary: true,
                size: 2048,
                hashes: mods::FileHashes {
                    sha1: Some("ABCDEF1234567890ABCDEF1234567890ABCDEF12".to_string()),
                    sha512: Some("fedcba".to_string()),
                },
            }],
            dependencies: vec![],
        };

        let entry = entry_for_file(
            &version,
            "abcdef1234567890abcdef1234567890abcdef12",
            "mods/fabric-api.jar",
        )
        .expect("the file should match");
        assert_eq!(entry.path, "mods/fabric-api.jar");
        assert_eq!(
            entry.downloads,
            vec!["https://cdn.modrinth.com/fabric-api.jar"]
        );
        assert_eq!(entry.file_size, 2048);
        // Hashes are stored lowercase; the sha512 comes from the version.
        assert_eq!(
            entry.hashes.sha1,
            "abcdef1234567890abcdef1234567890abcdef12"
        );
        assert_eq!(entry.hashes.sha512.as_deref(), Some("fedcba"));
        // "mods" folder means a mod: no env block (both sides need it).
        assert_eq!(entry.env, None);
    }

    #[test]
    fn entry_for_file_refuses_a_different_file() {
        let version = mods::ModVersion {
            id: "v1".to_string(),
            project_id: "p1".to_string(),
            name: "Fabric API".to_string(),
            version_number: "0.100.0".to_string(),
            date_published: None,
            version_type: None,
            game_versions: vec!["1.21.4".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![mods::VersionFile {
                url: "https://cdn.modrinth.com/other.jar".to_string(),
                filename: "other.jar".to_string(),
                primary: true,
                size: 1,
                hashes: mods::FileHashes {
                    sha1: None,
                    sha512: None,
                },
            }],
            dependencies: vec![],
        };
        assert!(
            entry_for_file(
                &version,
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                "mods/x.jar"
            )
            .is_none()
        );
    }

    #[test]
    fn env_block_comes_from_the_mod_folder() {
        // resourcepacks → resourcepack env; unknown folders → none.
        let version = mods::ModVersion {
            id: "v1".to_string(),
            project_id: "p1".to_string(),
            name: "Pack".to_string(),
            version_number: "1".to_string(),
            date_published: None,
            version_type: None,
            game_versions: vec![],
            loaders: vec![],
            files: vec![mods::VersionFile {
                url: "https://cdn.modrinth.com/pack.zip".to_string(),
                filename: "pack.zip".to_string(),
                primary: true,
                size: 1,
                hashes: mods::FileHashes {
                    sha1: Some("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb".to_string()),
                    sha512: None,
                },
            }],
            dependencies: vec![],
        };
        let entry = entry_for_file(
            &version,
            "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            "resourcepacks/pack.zip",
        )
        .expect("the file should match");
        let env = entry.env.expect("resource packs carry an env block");
        assert_eq!(env.get("client").map(String::as_str), Some("required"));
        assert_eq!(env.get("server").map(String::as_str), Some("unsupported"));
    }

    #[test]
    fn pack_index_carries_the_loader_dependency() {
        let mut instance = Instance {
            id: "abc".to_string(),
            name: "Cool Pack".to_string(),
            icon: String::new(),
            group: None,
            mc_version: "1.21.4".to_string(),
            loader: Loader::Fabric,
            loader_version: Some("0.16.14".to_string()),
            java_path: None,
            notes: String::new(),
            memory_min: 512,
            memory_max: 4096,
            jvm_args: String::new(),
            env_vars: String::new(),
            pre_launch_command: String::new(),
            post_exit_command: String::new(),
            created: 0,
            last_played: None,
            play_time: 0,
            time_machine_scope: None,
        };
        let index = build_pack_index(&instance, Vec::new());
        assert_eq!(index.format_version, 1);
        assert_eq!(index.project_name, "Cool Pack");
        assert_eq!(
            index.dependencies.get("fabric-loader").map(String::as_str),
            Some("0.16.14")
        );
        assert_eq!(
            index.dependencies.get("minecraft").map(String::as_str),
            Some("1.21.4")
        );

        // Quilt uses its own key; vanilla adds none.
        instance.loader = Loader::Quilt;
        instance.loader_version = Some("0.26.0".to_string());
        let index = build_pack_index(&instance, Vec::new());
        assert!(index.dependencies.contains_key("quilt-loader"));

        instance.loader = Loader::None;
        instance.loader_version = None;
        let index = build_pack_index(&instance, Vec::new());
        assert_eq!(index.dependencies.len(), 1);
    }

    #[tokio::test]
    async fn plain_zip_export_round_trips_through_import_detection() {
        // Build an instance folder by hand and export it as a plain zip.
        let temp = tempfile::tempdir().expect("temp dir");
        let instances = temp.path().join("instances");
        let instance = instance::create(&instances, "Exported", "1.21.4", Some("Group"), None)
            .await
            .expect("instance should be created");
        let minecraft = instance::minecraft_dir(&instances, &instance.id);
        let mods_dir = minecraft.join("mods");
        std::fs::create_dir_all(&mods_dir).expect("mods folder");
        std::fs::write(mods_dir.join("mod.jar"), b"jar-bytes").expect("mod file");

        let export_path = temp.path().join("export.zip");
        export_zip(&instances, &instance.id, &export_path)
            .await
            .expect("export should work");
        assert!(export_path.is_file(), "the archive should exist");

        // The exported archive is recognized as our own format...
        let info = tokio::task::spawn_blocking({
            let path = export_path.clone();
            move || read_pack_blocking(&path)
        })
        .await
        .expect("no join error")
        .expect("the export should be recognized");
        assert_eq!(info.kind(), crate::packs::PackKind::Atomic);
        // ...and carries the stored instance settings plus the game files.
        if let PackInfo::Atomic(stored) = info {
            assert_eq!(stored.name, "Exported");
            assert_eq!(stored.mc_version, "1.21.4");
            assert_eq!(stored.group.as_deref(), Some("Group"));
        } else {
            panic!("expected an AtomicMC export");
        }
    }
}
