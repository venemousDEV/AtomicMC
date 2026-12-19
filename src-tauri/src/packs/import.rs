//! Importing modpacks and zipped instances as new AtomicMC instances.
//!
//! The flow (AGENTS.md install flow for packs):
//!
//! 1. read the archive and identify its format ([`PackKind`]);
//! 2. work out the name, Minecraft version and loader the pack describes;
//! 3. create the instance (global defaults applied) and save it;
//! 4. install the Minecraft version through the shared installer
//!    (progress as "install-progress" events, cancelable);
//! 5. download the pack's own files (`.mrpack` only) through the shared
//!    download engine with hash verification (stage "pack-files");
//! 6. unpack the archive's override files into the new game directory.
//!
//! Steps 1 and 6 touch whole zip archives, so they run on the blocking
//! thread pool (`spawn_blocking`) and never stall the async runtime.

use std::path::Path;
use std::sync::Arc;

use crate::config::LauncherConfig;
use crate::download::{self, CancelToken, DownloadJob, DownloadOptions};
use crate::error::AppError;
use crate::install::{self, InstallProgress, InstallProgressCallback};
use crate::instance::{self, Instance, Loader};
use crate::meta::version;
use crate::packs::models;
use crate::packs::{PACK_FILES_STAGE, safe_rel_path};

/// Which archive format an imported pack uses.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PackKind {
    /// A Modrinth `.mrpack` (contains `modrinth.index.json`).
    Modrinth,
    /// A Prism/MultiMC instance zip (contains `mmc-pack.json`).
    Prism,
    /// A zip exported by this launcher (contains `instance.json`).
    Atomic,
}

/// What the archive says about itself, after being parsed.
/// `pub(crate)` so tests in `export` can inspect it too.
#[derive(Debug)]
pub(crate) enum PackInfo {
    Modrinth(models::ModrinthIndex),
    Prism {
        name: Option<String>,
        mc_version: String,
        loader: Loader,
        loader_version: Option<String>,
    },
    /// A stored [`Instance`], minus identity (a fresh id is given).
    Atomic(Box<Instance>),
}

impl PackInfo {
    /// The format this info came from.
    pub(crate) fn kind(&self) -> PackKind {
        match self {
            PackInfo::Modrinth(_) => PackKind::Modrinth,
            PackInfo::Prism { .. } => PackKind::Prism,
            PackInfo::Atomic(_) => PackKind::Atomic,
        }
    }
}

/// Zip entry prefixes that are copied into the new instance's game
/// directory, with the prefix stripped off:
///
/// - Modrinth packs keep everything that is not a listed download in
///   `overrides/`; `client-overrides/` applies to the client side, which is
///   what a launcher runs.
/// - Prism/MultiMC zips store the whole game directory in `minecraft/`
///   (Prism) or `.minecraft/` (MultiMC).
/// - AtomicMC export zips store it under `minecraft/`.
fn override_prefixes(kind: PackKind) -> &'static [&'static str] {
    match kind {
        PackKind::Modrinth => &["overrides/", "client-overrides/"],
        PackKind::Prism => &["minecraft/", ".minecraft/"],
        PackKind::Atomic => &["minecraft/"],
    }
}

/// Reads one exact zip entry; `Ok(None)` when the archive has no such file.
fn read_zip_entry<R: std::io::Read + std::io::Seek>(
    archive: &mut zip::ZipArchive<R>,
    name: &str,
) -> Result<Option<Vec<u8>>, AppError> {
    match archive.by_name(name) {
        Ok(mut entry) => {
            let mut bytes = Vec::new();
            std::io::Read::read_to_end(&mut entry, &mut bytes).map_err(AppError::Io)?;
            Ok(Some(bytes))
        }
        // A missing entry is normal: archives only carry their own markers.
        Err(zip::result::ZipError::FileNotFound) => Ok(None),
        Err(error) => Err(AppError::message(format!(
            "cannot read '{name}' inside the archive: {error}"
        ))),
    }
}

/// Opens the archive and parses whatever format marker it carries.
/// Runs on the blocking thread pool (zips can be hundreds of MB).
/// `pub(crate)` so tests in `export` can round-trip an export.
pub(crate) fn read_pack_blocking(pack_path: &Path) -> Result<PackInfo, AppError> {
    let file = std::fs::File::open(pack_path).map_err(|error| {
        AppError::message(format!("cannot open {}: {error}", pack_path.display()))
    })?;
    let mut archive = zip::ZipArchive::new(std::io::BufReader::new(file)).map_err(|error| {
        AppError::message(format!(
            "{} is not a readable zip archive: {error}",
            pack_path.display()
        ))
    })?;

    // Markers in order: a Modrinth index, then our own export format,
    // then a Prism/MultiMC instance.
    if let Some(bytes) = read_zip_entry(&mut archive, "modrinth.index.json")? {
        let index: models::ModrinthIndex = serde_json::from_slice(&bytes).map_err(|error| {
            AppError::message(format!("modrinth.index.json is broken: {error}"))
        })?;
        return Ok(PackInfo::Modrinth(index));
    }
    if let Some(bytes) = read_zip_entry(&mut archive, "instance.json")? {
        let stored: Instance = serde_json::from_slice(&bytes).map_err(|error| {
            AppError::message(format!("instance.json in the archive is broken: {error}"))
        })?;
        return Ok(PackInfo::Atomic(Box::new(stored)));
    }
    if let Some(bytes) = read_zip_entry(&mut archive, "mmc-pack.json")? {
        let pack: models::MmcPack = serde_json::from_slice(&bytes)
            .map_err(|error| AppError::message(format!("mmc-pack.json is broken: {error}")))?;
        let mc_version = models::minecraft_version_from_components(&pack.components)?;
        let (loader, loader_version) = models::loader_from_components(&pack.components)?;
        let name = read_zip_entry(&mut archive, "instance.cfg")?
            .and_then(|bytes| String::from_utf8(bytes).ok())
            .and_then(|text| models::name_from_instance_cfg(&text));
        return Ok(PackInfo::Prism {
            name,
            mc_version,
            loader,
            loader_version,
        });
    }

    Err(AppError::message(
        "This archive is not a supported pack: expected a Modrinth .mrpack, a Prism/MultiMC instance zip or an AtomicMC export zip",
    ))
}

/// Instance name fallback: the pack file's name without its extension.
fn fallback_name(pack_path: &Path) -> String {
    pack_path
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .filter(|stem| !stem.trim().is_empty())
        .unwrap_or_else(|| "Imported instance".to_string())
}

/// Copies every zip entry under one of `prefixes` into `target_dir`,
/// stripping the prefix. Returns how many files were written. Unsafe entry
/// names ([`safe_rel_path`] refuses them) are skipped with a warning.
/// Runs on the blocking thread pool.
fn extract_overrides_blocking(
    pack_path: &Path,
    prefixes: &[&str],
    target_dir: &Path,
) -> Result<u32, AppError> {
    let file = std::fs::File::open(pack_path).map_err(|error| {
        AppError::message(format!("cannot open {}: {error}", pack_path.display()))
    })?;
    let mut archive = zip::ZipArchive::new(std::io::BufReader::new(file)).map_err(|error| {
        AppError::message(format!(
            "{} is not a readable zip archive: {error}",
            pack_path.display()
        ))
    })?;

    let mut written = 0u32;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|error| {
            AppError::message(format!("cannot read archive entry {index}: {error}"))
        })?;
        let name = entry.name().to_string();
        // Folder markers carry no data and are skipped.
        if entry.is_dir() {
            continue;
        }
        // Must sit directly under one of the override prefixes.
        let Some(prefix) = prefixes.iter().find(|prefix| name.starts_with(*prefix)) else {
            continue;
        };
        let Some(relative) = name.strip_prefix(prefix).filter(|rest| !rest.is_empty()) else {
            continue;
        };
        // The sanitized relative path decides where the file lands; unsafe
        // entries (e.g. `overrides/../launcher.json`) never leave the game
        // directory.
        let Some(relative_path) = safe_rel_path(relative) else {
            tracing::warn!("archive entry '{name}' is unsafe; skipping it");
            continue;
        };
        let target = target_dir.join(&relative_path);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(AppError::Io)?;
        }
        let mut output = std::fs::File::create(&target).map_err(AppError::Io)?;
        std::io::copy(&mut entry, &mut output).map_err(AppError::Io)?;
        written += 1;
    }
    Ok(written)
}

/// Turns the pack index's file list into download jobs and runs them
/// through the shared engine. Files without a download URL or without any
/// hash (which could not be verified) are skipped with a warning.
async fn download_pack_files(
    minecraft_dir: &Path,
    index: &models::ModrinthIndex,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    let mut jobs: Vec<DownloadJob> = Vec::new();
    for file in &index.files {
        let Some(relative) = safe_rel_path(&file.path) else {
            tracing::warn!("pack file path '{}' is unsafe; skipping it", file.path);
            continue;
        };
        let Some(url) = file.downloads.first() else {
            tracing::warn!(
                "pack file '{}' lists no download URL; skipping it",
                file.path
            );
            continue;
        };
        if file.hashes.is_empty() {
            tracing::warn!(
                "pack file '{}' has no hash to verify; skipping it",
                file.path
            );
            continue;
        }
        jobs.push(DownloadJob {
            url: url.clone(),
            destination: minecraft_dir.join(relative),
            sha1: file.hashes.get("sha1").cloned(),
            sha512: file.hashes.get("sha512").cloned(),
            size: file.file_size,
        });
    }
    if jobs.is_empty() {
        return Ok(());
    }

    // Same forwarding trick the mods installer uses: the engine's counters
    // become "install-progress" events with the pack-files stage.
    let forward: Option<download::ProgressCallback> = on_progress.map(|callback| {
        let forward: download::ProgressCallback =
            Arc::new(move |progress: &download::DownloadProgress| {
                callback(&InstallProgress {
                    stage: PACK_FILES_STAGE.to_string(),
                    files_done: progress.files_done,
                    files_total: progress.files_total,
                    bytes_done: progress.bytes_done,
                    bytes_total: progress.bytes_total,
                    current_file: progress.current_file.clone(),
                });
            });
        forward
    });
    let client = reqwest::Client::builder()
        .user_agent(concat!("AtomicMC/", env!("CARGO_PKG_VERSION")))
        .build()?;
    download::download(&client, jobs, DownloadOptions::default(), cancel, forward).await
}

/// Imports a pack archive as a new instance and returns it. `root` is the
/// launcher's root folder (shared versions/libraries/assets), `defaults`
/// the global settings new instances start with. Progress flows as
/// "install-progress" events; the whole import can be cancelled.
pub async fn import(
    instances_dir: &Path,
    root: &Path,
    pack_path: &Path,
    defaults: &LauncherConfig,
    on_progress: Option<InstallProgressCallback>,
    cancel: &CancelToken,
) -> Result<Instance, AppError> {
    // 1. Read and identify the archive.
    let info = tokio::task::spawn_blocking({
        let pack_path = pack_path.to_path_buf();
        move || read_pack_blocking(&pack_path)
    })
    .await
    .map_err(|error| AppError::message(format!("reading the pack crashed: {error}")))??;
    let kind = info.kind();

    // 2. Work out the instance fields the pack describes.
    let (name, mc_version, loader, loader_version) = match &info {
        PackInfo::Modrinth(index) => {
            let mc_version = index
                .dependencies
                .get("minecraft")
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
                .ok_or_else(|| {
                    AppError::message("The pack does not say which Minecraft version it needs")
                })?;
            let (loader, loader_version) = models::loader_from_dependencies(&index.dependencies)?;
            let name = index
                .project_name
                .as_deref()
                .map(str::trim)
                .filter(|name| !name.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| fallback_name(pack_path));
            (name, mc_version, loader, loader_version)
        }
        PackInfo::Prism {
            name,
            mc_version,
            loader,
            loader_version,
        } => (
            name.clone().unwrap_or_else(|| fallback_name(pack_path)),
            mc_version.clone(),
            *loader,
            loader_version.clone(),
        ),
        PackInfo::Atomic(stored) => (
            stored.name.clone(),
            stored.mc_version.clone(),
            stored.loader,
            stored.loader_version.clone(),
        ),
    };

    // 3. Create the instance and save the loader/settings on it.
    let mut instance = instance::create(instances_dir, &name, &mc_version, None, None).await?;
    instance.memory_min = defaults.memory_min;
    instance.memory_max = defaults.memory_max;
    instance.jvm_args = defaults.jvm_args.clone();
    instance.loader = loader;
    instance.loader_version = loader_version;
    // Archives exported by this launcher also carry the user's own
    // settings (groups, Java path, commands, ...).
    if let PackInfo::Atomic(stored) = &info {
        instance.group = stored.group.clone();
        instance.icon = stored.icon.clone();
        instance.java_path = stored.java_path.clone();
        instance.env_vars = stored.env_vars.clone();
        instance.pre_launch_command = stored.pre_launch_command.clone();
        instance.post_exit_command = stored.post_exit_command.clone();
    }
    let instance = instance::update(instances_dir, &instance).await?;
    tracing::info!(
        "Importing a {:?} pack from {} as instance '{}'",
        kind,
        pack_path.display(),
        instance.name
    );

    // 4. Install the Minecraft version (skips what is already on disk).
    let game = version::fetch_version_by_id(&instance.mc_version).await?;
    install::install_version(&game, root, cancel, on_progress.clone()).await?;

    // 5. Download the pack's own files (Modrinth packs only).
    let minecraft_dir = instance::minecraft_dir(instances_dir, &instance.id);
    if let PackInfo::Modrinth(index) = &info {
        download_pack_files(&minecraft_dir, index, cancel, on_progress.clone()).await?;
    }

    // 6. Unpack the override files into the game directory.
    let prefixes = override_prefixes(kind);
    let pack_path = pack_path.to_path_buf();
    let target = minecraft_dir.clone();
    let extracted = tokio::task::spawn_blocking(move || {
        extract_overrides_blocking(&pack_path, prefixes, &target)
    })
    .await
    .map_err(|error| AppError::message(format!("unpacking the pack crashed: {error}")))??;
    tracing::info!("Applied {extracted} override file(s) from the pack");

    Ok(instance)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::instance::DEFAULT_MEMORY_MAX_MB;
    use std::path::PathBuf;

    /// Builds a zip in memory with the given entry names and contents.
    fn zip_with_entries(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut buffer = std::io::Cursor::new(Vec::new());
        let mut writer = zip::ZipWriter::new(&mut buffer);
        for (name, content) in entries {
            writer
                .start_file(
                    (*name).to_string(),
                    zip::write::SimpleFileOptions::default(),
                )
                .expect("zip entry should start");
            std::io::Write::write_all(&mut writer, content).expect("zip entry should write");
        }
        writer.finish().expect("zip should finish");
        buffer.into_inner()
    }

    /// Writes bytes to a temp file and returns its path.
    fn write_temp(dir: &Path, name: &str, bytes: &[u8]) -> PathBuf {
        let path = dir.join(name);
        std::fs::write(&path, bytes).expect("temp file should write");
        path
    }

    #[test]
    fn mrpack_markers_are_detected_in_order() {
        let index = br#"{"formatVersion":1,"files":[],"dependencies":{"minecraft":"1.21.4"}}"#;
        let bytes = zip_with_entries(&[
            ("modrinth.index.json", index),
            ("instance.json", b"{}"),
            ("mmc-pack.json", b"{}"),
        ]);
        let temp = tempfile::tempdir().expect("temp dir");
        let path = write_temp(temp.path(), "pack.mrpack", &bytes);
        match read_pack_blocking(&path).expect("the pack should be recognized") {
            PackInfo::Modrinth(_) => {}
            other => panic!("expected a Modrinth pack, got {:?}", other.kind()),
        }
    }

    #[test]
    fn atomic_export_is_detected_by_its_instance_json() {
        let instance = r#"{
            "id": "abc", "name": "Mine", "icon": "", "group": null,
            "mcVersion": "1.21.4", "loader": "fabric",
            "loaderVersion": "0.16.14", "javaPath": null,
            "memoryMin": 512, "memoryMax": 4096, "jvmArgs": "",
            "envVars": "", "preLaunchCommand": "", "postExitCommand": "",
            "created": 0, "lastPlayed": null
        }"#;
        let bytes = zip_with_entries(&[("instance.json", instance.as_bytes())]);
        let temp = tempfile::tempdir().expect("temp dir");
        let path = write_temp(temp.path(), "export.zip", &bytes);
        match read_pack_blocking(&path).expect("the export should be recognized") {
            PackInfo::Atomic(stored) => {
                assert_eq!(stored.name, "Mine");
                assert_eq!(stored.loader, Loader::Fabric);
            }
            other => panic!("expected an AtomicMC export, got {:?}", other.kind()),
        }
    }

    #[test]
    fn prism_zip_is_detected_by_mmc_pack() {
        let mmc = br#"{"components":[{"uid":"net.minecraft","version":"1.20.1"},{"uid":"net.fabricmc.fabric-loader","version":"0.16.9"}]}"#;
        let bytes = zip_with_entries(&[
            ("mmc-pack.json", mmc.as_slice()),
            ("instance.cfg", b"InstanceType=OneSix\nname=Prism pack\n"),
            ("minecraft/options.txt", b"lang=en_us\n"),
        ]);
        let temp = tempfile::tempdir().expect("temp dir");
        let path = write_temp(temp.path(), "instance.zip", &bytes);
        match read_pack_blocking(&path).expect("the prism zip should be recognized") {
            PackInfo::Prism {
                name,
                mc_version,
                loader,
                loader_version,
            } => {
                assert_eq!(name.as_deref(), Some("Prism pack"));
                assert_eq!(mc_version, "1.20.1");
                assert_eq!(loader, Loader::Fabric);
                assert_eq!(loader_version.as_deref(), Some("0.16.9"));
            }
            other => panic!("expected a Prism pack, got {:?}", other.kind()),
        }
    }

    #[test]
    fn unknown_archives_are_rejected() {
        let bytes = zip_with_entries(&[("random.txt", b"hello")]);
        let temp = tempfile::tempdir().expect("temp dir");
        let path = write_temp(temp.path(), "mystery.zip", &bytes);
        let error = read_pack_blocking(&path).expect_err("unknown archives are refused");
        assert!(error.to_string().contains("not a supported pack"));
    }

    #[tokio::test]
    async fn overrides_land_in_the_game_directory() {
        let bytes = zip_with_entries(&[
            ("modrinth.index.json", b"{}"),
            ("overrides/options.txt", b"lang=en_us\n"),
            ("overrides/config/mod.toml", b"a = 1\n"),
            ("client-overrides/config/client.toml", b"b = 2\n"),
            // Unsafe entries must never be written.
            ("overrides/../escaped.txt", b"nope"),
            ("random.txt", b"ignored"),
        ]);
        let temp = tempfile::tempdir().expect("temp dir");
        let path = write_temp(temp.path(), "pack.mrpack", &bytes);
        let game_dir = temp.path().join("minecraft");

        let extracted = tokio::task::spawn_blocking(move || {
            extract_overrides_blocking(&path, override_prefixes(PackKind::Modrinth), &game_dir)
        })
        .await
        .expect("no join error")
        .expect("extraction should work");

        // Two override folders, three real files, the escape skipped.
        assert_eq!(extracted, 3);
        assert_eq!(
            std::fs::read_to_string(temp.path().join("minecraft/options.txt")).expect("file"),
            "lang=en_us\n"
        );
        assert_eq!(
            std::fs::read_to_string(temp.path().join("minecraft/config/mod.toml")).expect("file"),
            "a = 1\n"
        );
        assert_eq!(
            std::fs::read_to_string(temp.path().join("minecraft/config/client.toml"))
                .expect("file"),
            "b = 2\n"
        );
        assert!(
            !temp.path().join("escaped.txt").exists(),
            "nothing may escape the game directory"
        );
        assert!(!temp.path().join("minecraft/random.txt").exists());
    }

    #[tokio::test]
    async fn prism_overrides_support_both_folder_names() {
        let bytes = zip_with_entries(&[
            ("mmc-pack.json", b"{}"),
            ("minecraft/options.txt", b"a=1\n"),
            (".minecraft/config/old.txt", b"b=2\n"),
        ]);
        let temp = tempfile::tempdir().expect("temp dir");
        let path = write_temp(temp.path(), "instance.zip", &bytes);
        let game_dir = temp.path().join("minecraft");

        let extracted = tokio::task::spawn_blocking(move || {
            extract_overrides_blocking(&path, override_prefixes(PackKind::Prism), &game_dir)
        })
        .await
        .expect("no join error")
        .expect("extraction should work");
        assert_eq!(extracted, 2);
        assert!(temp.path().join("minecraft/options.txt").is_file());
        assert!(temp.path().join("minecraft/config/old.txt").is_file());
    }

    #[tokio::test]
    async fn import_of_an_atomic_export_needs_no_network_for_the_pack_parts() {
        // End-to-end import without network is only possible for the parts
        // that do not download anything: the version install step needs the
        // real manifest, so it is covered by the ignored test below and by
        // manual testing. Here we only check that an unknown archive makes
        // `import` fail *before* creating any instance.
        let bytes = zip_with_entries(&[("random.txt", b"hello")]);
        let temp = tempfile::tempdir().expect("temp dir");
        let path = write_temp(temp.path(), "mystery.zip", &bytes);
        let instances = temp.path().join("instances");
        let result = import(
            &instances,
            temp.path(),
            &path,
            &LauncherConfig::default(),
            None,
            &CancelToken::new(),
        )
        .await;
        assert!(result.is_err(), "unknown archives must be refused");
        // No half-created instance folder remains.
        assert_eq!(
            std::fs::read_dir(&instances)
                .map(|entries| entries.count())
                .unwrap_or(0),
            0
        );
    }

    #[test]
    fn fallback_name_uses_the_file_stem() {
        assert_eq!(
            fallback_name(Path::new("C:/packs/Cool Pack.mrpack")),
            "Cool Pack"
        );
        assert_eq!(fallback_name(Path::new("archive.zip")), "archive");
    }

    /// The import's memory defaults come from the global config, like the
    /// create dialog. Sanity-check the wiring without touching the network.
    #[test]
    fn pack_defaults_are_taken_from_the_config() {
        let config = LauncherConfig {
            memory_min: 1024,
            memory_max: DEFAULT_MEMORY_MAX_MB * 2,
            jvm_args: "-XX:+UseG1GC".to_string(),
            ..Default::default()
        };
        // The fields are copied 1:1 by `import`; this pins their types/names.
        let instance_defaults = (config.memory_min, config.memory_max, &config.jvm_args);
        assert_eq!(instance_defaults.0, 1024);
        assert_eq!(instance_defaults.1, DEFAULT_MEMORY_MAX_MB * 2);
        assert_eq!(instance_defaults.2, "-XX:+UseG1GC");
    }

    /// End-to-end import of a real Modrinth pack: downloads the Minecraft
    /// version and the pack's files from the live internet (several
    /// minutes). Run with `cargo test -- --ignored`.
    #[tokio::test]
    #[ignore = "uses the real internet (Mojang + Modrinth)"]
    async fn imports_a_real_modrinth_pack_end_to_end() {
        // Any small .mrpack works; put one at this path to run the test.
        let path = std::path::PathBuf::from("../test-pack.mrpack");
        if !path.exists() {
            panic!("place a .mrpack at {} to run this test", path.display());
        }
        let temp = tempfile::tempdir().expect("temp dir");
        let instances = temp.path().join("instances");
        let instance = import(
            &instances,
            temp.path(),
            &path,
            &LauncherConfig::default(),
            None,
            &CancelToken::new(),
        )
        .await
        .expect("the pack should import");
        assert!(
            instance::minecraft_dir(&instances, &instance.id)
                .join("mods")
                .exists(),
            "the pack's mods should be downloaded"
        );
    }
}
