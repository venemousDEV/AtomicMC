//! Installing a Minecraft version: downloading the files the game needs to
//! run into the launcher's shared folders.
//!
//! Pieces installed (all shared between instances):
//!
//! - the client jar → `versions/<id>/<id>.jar`;
//! - every library whose rules apply on this OS → `libraries/<maven path>`;
//! - native libraries (the jars a library's `natives` block names for this
//!   OS) → same libraries folder, plus their *contents* unpacked into
//!   `versions/<id>/natives/`, honoring `extract.exclude`;
//! - the asset index → `assets/indexes/<id>.json`, then every asset object
//!   → `assets/objects/<first 2 hash chars>/<hash>`.
//!
//! Very old versions flag their asset index with `virtual` /
//! `map_to_resources`: those objects are additionally copied to
//! `assets/virtual/<index id>/<name>` (what old launchers did). The
//! `map_to_resources` copies belong in an instance's `resources` folder —
//! that is done at launch, because installing happens before any instance
//! knows it will use this version.
//!
//! All downloads run through the shared download engine, so files already on
//! disk with a valid SHA-1 are skipped, and progress flows as
//! [`InstallProgress`] snapshots (the Tauri command emits them as
//! "install-progress" events). Installing the same version twice at the
//! same time is refused.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;

// `CancelToken` is part of this module's public API (callers pass one to
// `install_version`), so re-export it instead of only importing it privately.
pub use crate::download::CancelToken;
use crate::download::{self, DownloadJob, DownloadOptions, DownloadProgress};
use crate::error::AppError;
use crate::meta::asset::{self, AssetIndex};
use crate::meta::rule::current_os_name;
use crate::meta::version::{Library, Version};

/// Mojang's asset object server (see AGENTS.md). Swappable for tests.
const ASSET_BASE_URL: &str = "https://resources.download.minecraft.net";

/// One progress event of an install: the stage plus the download engine's
/// counters for it (mapped 1:1 from the engine's progress).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallProgress {
    /// Install stage: "client", "libraries", "natives", "natives-extract",
    /// "asset-index", "assets", "legacy-assets" or "done".
    pub stage: String,
    /// Files finished (or skipped) so far in this stage.
    pub files_done: u32,
    /// Total file count of this stage.
    pub files_total: u32,
    /// Bytes received so far in this stage.
    pub bytes_done: u64,
    /// Total expected bytes of this stage.
    pub bytes_total: u64,
    /// File name of the most recently started download, if any.
    pub current_file: Option<String>,
}

/// Receives every install progress snapshot. The Tauri command forwards
/// these as "install-progress" events.
pub type InstallProgressCallback = Arc<dyn Fn(&InstallProgress) + Send + Sync>;

/// Minimum time between progress events sent to the frontend.
const PROGRESS_EVENT_INTERVAL: Duration = Duration::from_millis(100);

/// The last progress event sent by one install operation.
struct ProgressEventState {
    last_emit: Instant,
    last_stage: Option<String>,
    /// Whether the last snapshot already showed this stage as complete.
    last_complete: bool,
}

/// Whether a progress snapshot should be sent now. Stage changes and the
/// first complete snapshot are sent immediately; repeated snapshots in the
/// same stage are limited to 10/s.
fn progress_event_is_due(
    state: &mut ProgressEventState,
    stage: &str,
    complete: bool,
    now: Instant,
) -> bool {
    let stage_changed = state.last_stage.as_deref() != Some(stage);
    let completed_now = complete && !state.last_complete;
    if stage_changed
        || completed_now
        || now.duration_since(state.last_emit) >= PROGRESS_EVENT_INTERVAL
    {
        state.last_emit = now;
        state.last_stage = Some(stage.to_string());
        state.last_complete = complete;
        true
    } else {
        state.last_complete = complete;
        false
    }
}

/// A progress callback that emits throttled snapshots to the frontend as an
/// "install-progress" event. Used by the install and launch commands so the
/// same progress dialog works in both flows.
pub fn progress_events(app: tauri::AppHandle) -> InstallProgressCallback {
    use tauri::Emitter;
    let state = Mutex::new(ProgressEventState {
        last_emit: Instant::now(),
        last_stage: None,
        last_complete: false,
    });
    Arc::new(move |progress: &InstallProgress| {
        let stage = progress.stage.clone();
        // The download engine sends one final snapshot when every file is
        // complete. Do not let the frontend throttle drop those exact totals.
        let complete = progress.files_total > 0
            && progress.files_done == progress.files_total
            && progress.bytes_done == progress.bytes_total;
        let should_emit = {
            let mut state = state
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            progress_event_is_due(&mut state, &stage, complete, Instant::now())
        };
        if !should_emit {
            return;
        }
        // A closed window only makes `emit` fail; never abort an install,
        // but do write the reason into the log file.
        if let Err(error) = app.emit("install-progress", progress) {
            tracing::warn!("could not send the install progress to the frontend: {error}");
        }
    })
}

/// Installs a Minecraft version into the launcher root folder
/// (see the module docs for what lands where).
pub async fn install_version(
    version: &Version,
    root: &Path,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    install_with_asset_base(version, root, cancel, on_progress, ASSET_BASE_URL).await
}

/// Same as [`install_version`], but the asset object server URL can be
/// pointed at a test server. Crate-private for that reason only.
pub(crate) async fn install_with_asset_base(
    version: &Version,
    root: &Path,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
    asset_base_url: &str,
) -> Result<(), AppError> {
    // Refuse to install the same version twice at the same time (two runs
    // would race on the same destinations). The guard clears the claim on
    // every exit path, including errors.
    let _guard = claim(&version.id)?;

    let client = crate::http::builder().build()?;

    // Shared folders: `versions/<id>/`, `libraries/`, `assets/`.
    let version_dir = root.join("versions").join(&version.id);
    let libraries_dir = root.join("libraries");
    let assets_dir = root.join("assets");
    tokio::fs::create_dir_all(&version_dir).await?;

    // Stage 1: the client jar.
    let client_download = &version.downloads.client;
    let client_job = DownloadJob {
        url: client_download.url.clone(),
        destination: version_dir.join(format!("{}.jar", version.id)),
        sha1: optional_hash(Some(&client_download.sha1)),
        sha512: None,
        size: checked_size(client_download.size),
    };
    run_downloads(&client, &[client_job], "client", cancel, &on_progress).await?;

    // Stage 2: every library whose rules apply on this OS.
    let library_jobs: Vec<DownloadJob> =
        library_jobs(version.active_libraries().iter().copied(), &libraries_dir);
    run_downloads(&client, &library_jobs, "libraries", cancel, &on_progress).await?;

    // Stage 3: native libraries. These are the extra jars a library lists in
    // its `natives` block for this OS; their *contents* are unpacked into a
    // per-version natives folder.
    let natives: Vec<NativeJar> = version
        .active_libraries()
        .into_iter()
        .filter_map(|library| {
            let classifier = library.natives.as_ref()?.get(current_os_name())?.clone();
            let excludes = library
                .extract
                .as_ref()
                .map(|extract| extract.exclude.clone())
                .unwrap_or_default();
            match artifact_target(library, Some(&classifier)) {
                Some(target) => Some(NativeJar {
                    job: target.into_job(&libraries_dir),
                    excludes,
                }),
                None => {
                    tracing::warn!(
                        "library '{}' has no download address for its native jar; skipping",
                        library.name
                    );
                    None
                }
            }
        })
        .collect();
    let native_jobs: Vec<DownloadJob> = natives.iter().map(|jar| jar.job.clone()).collect();
    run_downloads(&client, &native_jobs, "natives", cancel, &on_progress).await?;
    let native_files: Vec<(PathBuf, Vec<String>)> = natives
        .into_iter()
        .map(|jar| (jar.job.destination, jar.excludes))
        .collect();
    extract_natives(&version_dir, native_files, on_progress.clone()).await?;

    // Stage 4: the asset index JSON itself.
    let index_info = &version.asset_index;
    let index_file = assets_dir
        .join("indexes")
        .join(format!("{}.json", index_info.id));
    let index_job = DownloadJob {
        url: index_info.url.clone(),
        destination: index_file.clone(),
        sha1: optional_hash(index_info.sha1.as_ref()),
        sha512: None,
        size: checked_size(index_info.size),
    };
    run_downloads(&client, &[index_job], "asset-index", cancel, &on_progress).await?;

    // Stage 5: every asset object named by the index.
    let index_text = tokio::fs::read_to_string(&index_file)
        .await
        .map_err(|error| {
            AppError::message(format!(
                "could not read the downloaded asset index {}: {error}",
                index_file.display()
            ))
        })?;
    let index = asset::parse_asset_index(&index_text)?;
    let object_jobs = asset_jobs(&index, &assets_dir, asset_base_url);
    run_downloads(&client, &object_jobs, "assets", cancel, &on_progress).await?;

    // Stage 6: very old versions keep their assets unpacked as normal files
    // too ("virtual" / "map_to_resources" indexes).
    if index.r#virtual || index.map_to_resources {
        copy_legacy_assets(&index, &index_info.id, &assets_dir, cancel, &on_progress).await?;
    }

    emit(&on_progress, "done", 0, 0, 0, 0, None);
    tracing::info!("installed version {}", version.id);
    Ok(())
}

/// Download jobs for the plain jars of `libraries`, on their maven paths
/// under the shared libraries folder. Libraries without a download address
/// are skipped with a warning (the same policy as a version install).
fn library_jobs<'a, I>(libraries: I, libraries_dir: &Path) -> Vec<DownloadJob>
where
    I: IntoIterator<Item = &'a Library>,
{
    libraries
        .into_iter()
        .filter_map(|library| match artifact_target(library, None) {
            Some(target) => Some(target.into_job(libraries_dir)),
            None => {
                tracing::warn!(
                    "library '{}' has no download address; skipping",
                    library.name
                );
                None
            }
        })
        .collect()
}

/// Downloads the plain jars of extra libraries into the shared libraries
/// folder — the same "libraries" stage a version install runs, used for
/// mod-loader libraries that are not part of any version JSON.
pub async fn install_libraries(
    libraries: &[Library],
    root: &Path,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    if libraries.is_empty() {
        return Ok(());
    }
    let client = crate::http::builder().build()?;
    let jobs = library_jobs(libraries.iter(), &root.join("libraries"));
    // Libraries without any checksum can never be validated by the engine,
    // which would re-download them on every launch; for exactly those,
    // "file exists" counts as already installed. The check uses the async
    // file system so it does not block the runtime.
    let mut to_download = Vec::with_capacity(jobs.len());
    for job in jobs {
        if job.sha1.is_none() && job.size.is_none() {
            let exists = tokio::fs::metadata(&job.destination)
                .await
                .map(|metadata| metadata.is_file())
                .unwrap_or(false);
            if exists {
                tracing::debug!(
                    "library {} already present (no checksum to verify)",
                    job.destination.display()
                );
                continue;
            }
        }
        to_download.push(job);
    }
    run_downloads(&client, &to_download, "libraries", cancel, &on_progress).await
}

/// Runs one install stage's downloads: emits a stage-start snapshot first,
/// then forwards engine progress to the callback with the stage attached.
/// Duplicate destinations are collapsed (several resource names may share
/// one asset object; libraries could list the same file twice).
async fn run_downloads(
    client: &reqwest::Client,
    jobs: &[DownloadJob],
    stage: &str,
    cancel: &CancelToken,
    on_progress: &Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    emit(on_progress, stage, 0, 0, 0, 0, None);

    let mut unique: Vec<DownloadJob> = Vec::with_capacity(jobs.len());
    let mut seen: HashSet<PathBuf> = HashSet::new();
    for job in jobs {
        if seen.insert(job.destination.clone()) {
            unique.push(job.clone());
        }
    }
    if unique.is_empty() {
        return Ok(());
    }

    // Attach this stage's name to every engine progress snapshot.
    let forward: Option<download::ProgressCallback> = on_progress.clone().map(|callback| {
        let stage = stage.to_string();
        // The explicit type makes the `Arc<closure>` become the expected
        // `Arc<dyn Fn(&DownloadProgress)>` (a trait-object coercion).
        let forward: download::ProgressCallback = Arc::new(move |progress: &DownloadProgress| {
            callback(&InstallProgress {
                stage: stage.clone(),
                files_done: progress.files_done,
                files_total: progress.files_total,
                bytes_done: progress.bytes_done,
                bytes_total: progress.bytes_total,
                current_file: progress.current_file.clone(),
            });
        });
        forward
    });
    download::download(client, unique, DownloadOptions::default(), cancel, forward).await
}

/// Sends one [`InstallProgress`] snapshot to the callback, if there is one.
#[allow(clippy::too_many_arguments)]
fn emit(
    on_progress: &Option<InstallProgressCallback>,
    stage: &str,
    files_done: u32,
    files_total: u32,
    bytes_done: u64,
    bytes_total: u64,
    current_file: Option<String>,
) {
    if let Some(callback) = on_progress {
        callback(&InstallProgress {
            stage: stage.to_string(),
            files_done,
            files_total,
            bytes_done,
            bytes_total,
            current_file,
        });
    }
}

/// Unpacks the downloaded native jars into `<version dir>/natives/`. The jar
/// files were downloaded in the "natives" stage; this only extracts their
/// contents (skipping `exclude` paths and files already there). Nothing to
/// extract is a common (successful) case.
async fn extract_natives(
    version_dir: &Path,
    jars: Vec<(PathBuf, Vec<String>)>,
    // Owned, because `spawn_blocking` needs a `'static` value it can move.
    on_progress: Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    emit(&on_progress, "natives-extract", 0, 0, 0, 0, None);
    if jars.is_empty() {
        return Ok(());
    }

    let natives_dir = version_dir.join("natives");
    let extraction =
        tokio::task::spawn_blocking(move || extract_jars_blocking(jars, &natives_dir, on_progress));
    let extracted = extraction
        .await
        .map_err(|error| AppError::message(format!("natives extraction crashed: {error}")))??;
    tracing::info!("extracted {extracted} new native files");
    Ok(())
}

/// Blocking twin of [`extract_natives`]: opens every natives jar to learn
/// the total entry count (for progress), then unpacks every entry that is
/// not excluded and not on disk yet. Runs inside `spawn_blocking`.
fn extract_jars_blocking(
    jars: Vec<(PathBuf, Vec<String>)>,
    natives_dir: &Path,
    on_progress: Option<InstallProgressCallback>,
) -> Result<u32, AppError> {
    use std::io::BufReader;

    use zip::ZipArchive;

    // Pass 1: open all jars so progress can know the total entry count.
    let mut archives: Vec<(PathBuf, ZipArchive<BufReader<std::fs::File>>, Vec<String>)> =
        Vec::with_capacity(jars.len());
    for (jar, excludes) in jars {
        let file = std::fs::File::open(&jar).map_err(|error| {
            AppError::message(format!(
                "cannot open the downloaded native jar {}: {error}",
                jar.display()
            ))
        })?;
        let archive = ZipArchive::new(BufReader::new(file)).map_err(|error| {
            AppError::message(format!(
                "the downloaded native jar {} is not a readable jar: {error}",
                jar.display()
            ))
        })?;
        archives.push((jar, archive, excludes));
    }
    let total: u32 = archives
        .iter()
        .map(|(_, archive, _)| archive.len() as u32)
        .sum();

    // Pass 2: unpack every entry that is wanted and not already present.
    let mut entries_done: u32 = 0;
    let mut extracted: u32 = 0;
    for (jar, mut archive, excludes) in archives {
        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).map_err(|error| {
                AppError::message(format!(
                    "cannot read entry {index} inside {}: {error}",
                    jar.display()
                ))
            })?;
            let name = entry.name().to_string();
            entries_done += 1;

            // Directory markers never become files. Excluded paths
            // ("META-INF/" and friends) stay out of the natives folder.
            if entry.is_dir() || excluded(&name, &excludes) {
                continue;
            }
            // `enclosed_name` rejects "../" paths, so nothing can escape.
            if let Some(relative) = entry.enclosed_name() {
                let target = natives_dir.join(relative);
                if !target.exists() {
                    if let Some(parent) = target.parent() {
                        std::fs::create_dir_all(parent).map_err(AppError::Io)?;
                    }
                    let mut file = std::fs::File::create(&target).map_err(AppError::Io)?;
                    std::io::copy(&mut entry, &mut file).map_err(AppError::Io)?;
                    extracted += 1;
                } else {
                    tracing::debug!("natives entry {} already present", target.display());
                }
            } else {
                tracing::warn!(
                    "natives jar {} has an unsafe entry '{name}'; skipping",
                    jar.display()
                );
            }
            emit(
                &on_progress,
                "natives-extract",
                entries_done,
                total,
                0,
                0,
                Some(name.clone()),
            );
        }
    }
    Ok(extracted)
}

/// Whether an extraction entry matches one of the `exclude` prefixes
/// (e.g. "META-INF/MANIFEST.MF" matches the prefix "META-INF/").
fn excluded(name: &str, excludes: &[String]) -> bool {
    excludes
        .iter()
        .any(|prefix| name.starts_with(prefix.as_str()))
}

/// A natives jar to download and unpack: its download job plus the
/// `extract.exclude` paths it must not unpack.
struct NativeJar {
    /// Where the jar comes from and where it is stored.
    job: DownloadJob,
    /// Paths that must not be extracted (e.g. "META-INF/").
    excludes: Vec<String>,
}

/// One resolved downloadable file of a library: URL, maven-style storage
/// path and the checks to run against it.
struct ArtifactTarget {
    /// Download URL.
    url: String,
    /// Path relative to the shared libraries folder, slash-separated.
    path: String,
    /// Expected SHA-1, if the metadata listed one.
    sha1: Option<String>,
    /// Expected size, if the metadata listed one.
    size: Option<u64>,
}

impl ArtifactTarget {
    /// Converts the target into a download job under the libraries folder.
    fn into_job(self, libraries_dir: &Path) -> DownloadJob {
        // The path is slash-separated ("net/.../jna-3.4.0.jar"); Path::join
        // splits those on every platform, Windows included.
        DownloadJob {
            url: self.url,
            destination: libraries_dir.join(&self.path),
            sha1: self.sha1,
            sha512: None,
            size: self.size,
        }
    }
}

/// Resolves the download URL and storage path for a library's plain jar
/// (`classifier == None`) or one of its native classifier jars. Uses the
/// exact data in the library's `downloads` block when present, otherwise
/// derives a maven-style path and URL from the maven coordinates and the
/// library's repo base URL (very old versions only give those).
fn artifact_target(library: &Library, classifier: Option<&str>) -> Option<ArtifactTarget> {
    // Modern metadata: take the exact entry Mojang lists.
    if let Some(downloads) = &library.downloads {
        let download = match classifier {
            Some(id) => downloads.classifiers.get(id),
            None => downloads.artifact.as_ref(),
        }?;
        let path = download
            .path
            .clone()
            .unwrap_or_else(|| maven_path(&library.name, classifier));
        return Some(ArtifactTarget {
            url: download.url.clone(),
            path,
            sha1: optional_hash(Some(&download.sha1)),
            size: checked_size(download.size),
        });
    }
    // Old metadata: only a repo base URL; build "base/grp/art/version/file".
    // A top-level sha1 (Fabric/Quilt meta profiles) is verified too.
    let base = library.url.as_deref()?.trim_end_matches('/');
    let path = maven_path(&library.name, classifier);
    Some(ArtifactTarget {
        url: format!("{base}/{path}"),
        path,
        sha1: optional_hash(library.sha1.as_ref()),
        size: None,
    })
}

/// The Maven-style relative path of a library coordinate, e.g.
/// "com.mojang:netty:1.8.8" → "com/mojang/netty/1.8.8/netty-1.8.8.jar";
/// with a classifier the file gets a "-classifier" suffix
/// ("com.test:lib:1.0" + "natives-windows" → .../lib-1.0-natives-windows.jar).
pub(crate) fn maven_path(coordinate: &str, classifier: Option<&str>) -> String {
    let parts: Vec<&str> = coordinate.split(':').collect();
    if let [group, artifact, version] = parts.as_slice() {
        let file = match classifier {
            Some(classifier) => format!("{artifact}-{version}-{classifier}"),
            None => format!("{artifact}-{version}"),
        };
        return format!(
            "{}/{}/{}/{}.jar",
            group.replace('.', "/"),
            artifact,
            version,
            file
        );
    }
    // Malformed coordinate (should not happen with Mojang data): flatten it
    // into one safe file name under "unresolved/" so installation continues.
    let safe = coordinate.replace([':', '/', '\\', ' '], "-");
    format!("unresolved/{safe}.jar")
}

/// Download jobs for every distinct object of an asset index: one per
/// content hash, because several resource names can share one file.
fn asset_jobs(index: &AssetIndex, assets_dir: &Path, asset_base_url: &str) -> Vec<DownloadJob> {
    let objects_dir = assets_dir.join("objects");
    let mut seen: HashSet<String> = HashSet::new();
    index
        .objects
        .values()
        .filter_map(|object| {
            if object.hash.len() < 2 {
                tracing::warn!("asset index object '{}' has a broken hash", object.hash);
                return None;
            }
            if !seen.insert(object.hash.clone()) {
                return None; // this content already has a job
            }
            Some(DownloadJob {
                url: object_url(asset_base_url, &object.hash),
                destination: object_destination(&objects_dir, &object.hash),
                sha1: Some(object.hash.clone()),
                sha512: None,
                size: Some(object.size),
            })
        })
        .collect()
}

/// Mojang's asset object URL: `<base>/<first 2 hash chars>/<hash>` (AGENTS.md).
fn object_url(base: &str, hash: &str) -> String {
    format!("{base}/{}/{hash}", &hash[..2])
}

/// Storage path of one object under `assets/objects/`.
fn object_destination(objects_dir: &Path, hash: &str) -> PathBuf {
    objects_dir.join(&hash[..2]).join(hash)
}

/// Copies every object of a legacy ("virtual"/"map_to_resources") asset
/// index to `assets/virtual/<index id>/<object name>`, skipping copies that
/// already exist. The launch phase later maps the "map_to_resources" copies
/// into an instance's `resources` folder.
async fn copy_legacy_assets(
    index: &AssetIndex,
    index_id: &str,
    assets_dir: &Path,
    cancel: &CancelToken,
    on_progress: &Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    // Real ids and object names are plain file names; a hostile index must
    // not be able to escape the assets folder with "../".
    if index_id.contains("..") || index_id.is_empty() {
        return Err(AppError::message(
            "asset index id is empty or contains '..' — refusing to copy legacy assets",
        ));
    }
    let virtual_dir = assets_dir.join("virtual").join(index_id);
    let objects_dir = assets_dir.join("objects");
    let total = index.objects.len() as u32;
    emit(on_progress, "legacy-assets", 0, total, 0, 0, None);

    let mut copied: u32 = 0;
    for (name, object) in &index.objects {
        if cancel.is_cancelled() {
            return Err(AppError::message("Install was cancelled"));
        }
        if name.contains("..") {
            return Err(AppError::message(format!(
                "asset name '{name}' contains '..' — refusing to copy legacy assets"
            )));
        }
        let source = object_destination(&objects_dir, &object.hash);
        // Names use forward slashes ("music/menu/menu1.ogg"), which
        // Path::join understands on every platform.
        let target = virtual_dir.join(name);
        let already_copied = tokio::fs::metadata(&target)
            .await
            .map(|metadata| metadata.is_file())
            .unwrap_or(false);
        if !already_copied {
            // Names can contain sub folders ("music/menu/menu1.ogg"), so the
            // target's parent has to exist before the copy.
            if let Some(parent) = target.parent()
                && let Err(error) = tokio::fs::create_dir_all(parent).await
            {
                return Err(AppError::message(format!(
                    "could not create the legacy asset folder {}: {error}",
                    parent.display()
                )));
            }
            if let Err(error) = tokio::fs::copy(&source, &target).await {
                return Err(AppError::message(format!(
                    "could not copy legacy asset '{name}' from {}: {error}",
                    source.display()
                )));
            }
        }
        copied += 1;
        emit(
            on_progress,
            "legacy-assets",
            copied,
            total,
            0,
            0,
            Some(name.clone()),
        );
    }
    Ok(())
}

/// `Some(hash)` for non-empty hash strings, `None` otherwise — empty SHA-1
/// strings must not enable checksum checking.
fn optional_hash(hash: Option<&String>) -> Option<String> {
    match hash {
        Some(hash) if !hash.is_empty() => Some(hash.clone()),
        _ => None,
    }
}

/// Sizes are signed in the metadata; makes them a positive `u64` or `None`.
fn checked_size(size: Option<i64>) -> Option<u64> {
    match size {
        Some(size) if size > 0 => Some(size as u64),
        _ => None,
    }
}

/// The versions currently being installed, shared globally so two commands
/// cannot install the same version at once.
fn installing() -> &'static Mutex<HashSet<String>> {
    static INSTALLING: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    INSTALLING.get_or_init(|| Mutex::new(HashSet::new()))
}

/// Cancel tokens of running installs, keyed by version id. The Tauri command
/// registers one here before starting, so the frontend can cancel an install
/// knowing only the version id.
fn cancel_tokens() -> &'static Mutex<HashMap<String, CancelToken>> {
    static TOKENS: OnceLock<Mutex<HashMap<String, CancelToken>>> = OnceLock::new();
    TOKENS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Version ids are folder names, never paths: reject anything that could
/// escape the versions folder. `install_version` also fetches the id from
/// Mojang first, but `is_installed` is called with raw frontend input.
fn is_safe_version_id(version_id: &str) -> bool {
    !version_id.is_empty() && !version_id.contains("..") && !version_id.contains(['/', '\\', ':'])
}

/// Registers a fresh cancel token for `version_id` and returns it. The
/// install command passes the token to [`install_version`];
/// [`cancel_install`] finds the same token here.
pub fn register_cancel_token(version_id: &str) -> CancelToken {
    let token = CancelToken::new();
    cancel_tokens()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .insert(version_id.to_string(), token.clone());
    token
}

/// Forgets a version's cancel token once its install has ended.
pub fn unregister_cancel_token(version_id: &str) {
    cancel_tokens()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .remove(version_id);
}

/// Asks a running install of `version_id` to stop. Cancelling when nothing
/// is running is not an error — the install may just have finished.
pub fn cancel_install(version_id: &str) -> Result<(), AppError> {
    let tokens = cancel_tokens()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    match tokens.get(version_id) {
        Some(token) => {
            token.cancel();
            tracing::info!("cancelling install of {version_id}");
            Ok(())
        }
        None => {
            tracing::debug!("cancel for {version_id} ignored: no install running");
            Ok(())
        }
    }
}

/// Whether `version_id`'s client jar is already on disk. This is the cheap
/// check the UI uses to choose between "Install" and "Play"; an install
/// still verifies every file against its SHA-1.
pub fn is_installed(root: &Path, version_id: &str) -> bool {
    is_safe_version_id(version_id)
        && root
            .join("versions")
            .join(version_id)
            .join(format!("{version_id}.jar"))
            .is_file()
}

/// Marks `version_id` as installing (fails when it already is). The
/// returned guard clears the claim when the install ends.
fn claim(version_id: &str) -> Result<InstallGuard, AppError> {
    let mut set = installing()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if !set.insert(version_id.to_string()) {
        return Err(AppError::message(format!(
            "'{version_id}' is already being installed right now"
        )));
    }
    Ok(InstallGuard(version_id.to_string()))
}

/// Clears one version's "installing" claim when the install ends.
struct InstallGuard(String);

impl Drop for InstallGuard {
    fn drop(&mut self) {
        let mut set = installing()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        set.remove(self.0.as_str());
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::collections::HashMap;
    use std::net::SocketAddr;
    use std::sync::Arc;

    use sha1::{Digest, Sha1};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    use super::*;
    use crate::meta::asset::{AssetIndex, AssetObject};
    use crate::meta::version::{
        self, ArtifactDownloads, AssetIndexInfo, ClientDownloads, DownloadInfo, ExtractInfo,
    };

    /// SHA-1 of `bytes` as lowercase hex, like the metadata uses.
    fn sha1_hex(bytes: &[u8]) -> String {
        Sha1::digest(bytes)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }

    #[test]
    fn progress_events_are_throttled_but_stage_changes_are_immediate() {
        let now = Instant::now();
        let mut state = ProgressEventState {
            last_emit: now,
            last_stage: None,
            last_complete: false,
        };

        assert!(progress_event_is_due(&mut state, "client", false, now));
        assert!(!progress_event_is_due(
            &mut state,
            "client",
            false,
            now + Duration::from_millis(20)
        ));
        assert!(progress_event_is_due(
            &mut state,
            "libraries",
            false,
            now + Duration::from_millis(20)
        ));
        assert!(progress_event_is_due(
            &mut state,
            "libraries",
            false,
            now + PROGRESS_EVENT_INTERVAL + Duration::from_millis(21)
        ));
    }

    #[test]
    fn a_complete_stage_is_sent_immediately_once() {
        let now = Instant::now();
        let mut state = ProgressEventState {
            last_emit: now,
            last_stage: Some("client".to_string()),
            last_complete: false,
        };

        assert!(progress_event_is_due(
            &mut state,
            "client",
            true,
            now + Duration::from_millis(20)
        ));
        assert!(!progress_event_is_due(
            &mut state,
            "client",
            true,
            now + Duration::from_millis(40)
        ));
    }

    #[test]
    fn maven_paths_come_from_coordinates() {
        assert_eq!(
            maven_path("com.mojang:netty:1.8.8", None),
            "com/mojang/netty/1.8.8/netty-1.8.8.jar"
        );
        assert_eq!(
            maven_path("net.java.dev.jna:platform:3.4.0", None),
            "net/java/dev/jna/platform/3.4.0/platform-3.4.0.jar"
        );
        assert_eq!(
            maven_path("com.test:native-lib:1.0", Some("natives-windows")),
            "com/test/native-lib/1.0/native-lib-1.0-natives-windows.jar"
        );
        // A malformed coordinate must not panic or escape its parent folder.
        assert!(maven_path("just-a-name", None).starts_with("unresolved/"));
    }

    #[test]
    fn old_format_library_builds_url_from_repo_base() {
        let library = Library {
            name: "com.mojang:torch:1.0".to_string(),
            downloads: None,
            url: Some("https://libraries.minecraft.net/".to_string()),
            sha1: None,
            rules: vec![],
            natives: Some(BTreeMap::from([(
                "windows".to_string(),
                "natives-windows".to_string(),
            )])),
            extract: None,
        };
        let target = artifact_target(&library, Some("natives-windows"))
            .expect("old-style library should resolve");
        assert_eq!(
            target.url,
            "https://libraries.minecraft.net/com/mojang/torch/1.0/torch-1.0-natives-windows.jar"
        );
        assert_eq!(
            target.path,
            "com/mojang/torch/1.0/torch-1.0-natives-windows.jar"
        );
        assert_eq!(target.sha1, None, "old format has no checksum to check");
        assert_eq!(target.size, None);
    }

    #[test]
    fn asset_index_objects_map_to_object_paths_and_urls() {
        let index = AssetIndex {
            objects: BTreeMap::from([
                (
                    "music/a.ogg".to_string(),
                    AssetObject {
                        hash: "abcdef0123456789".to_string(),
                        size: 12,
                    },
                ),
                // Same hash under a second name: only one download job.
                (
                    "music/b.ogg".to_string(),
                    AssetObject {
                        hash: "abcdef0123456789".to_string(),
                        size: 12,
                    },
                ),
            ]),
            r#virtual: false,
            map_to_resources: false,
        };

        let jobs = asset_jobs(&index, Path::new("/data/assets"), ASSET_BASE_URL);
        assert_eq!(jobs.len(), 1, "duplicate hashes must share one job");
        assert_eq!(
            jobs[0].destination,
            PathBuf::from("/data/assets/objects/ab/abcdef0123456789")
        );
        assert_eq!(
            object_url(ASSET_BASE_URL, "abcdef0123456789"),
            "https://resources.download.minecraft.net/ab/abcdef0123456789"
        );
        assert_eq!(jobs[0].sha1.as_deref(), Some("abcdef0123456789"));
    }

    #[test]
    fn hash_and_size_filters() {
        assert_eq!(optional_hash(Some(&String::new())), None);
        assert_eq!(
            optional_hash(Some(&"abc".to_string())),
            Some("abc".to_string())
        );
        assert_eq!(checked_size(None), None);
        assert_eq!(checked_size(Some(0)), None);
        assert_eq!(checked_size(Some(-5)), None);
        assert_eq!(checked_size(Some(12)), Some(12));
    }

    #[test]
    fn install_check_looks_for_the_client_jar_and_rejects_paths() {
        let temp = tempfile::tempdir().expect("temp dir");
        let root = temp.path();

        // Nothing installed yet.
        assert!(!is_installed(root, "1.8.9"));

        // An empty version folder is not enough: the client jar decides.
        let version_dir = root.join("versions/1.8.9");
        std::fs::create_dir_all(&version_dir).expect("version dir");
        assert!(!is_installed(root, "1.8.9"));

        std::fs::write(version_dir.join("1.8.9.jar"), b"jar").expect("client jar");
        assert!(is_installed(root, "1.8.9"));

        // Path tricks from the frontend must never reach the filesystem.
        assert!(!is_installed(root, "../escape"));
        assert!(!is_installed(root, "..\\escape"));
        assert!(!is_installed(root, ""));
    }

    #[test]
    fn exclusion_prefixes_match_entry_names() {
        let excludes = vec!["META-INF/".to_string()];
        assert!(excluded("META-INF/MANIFEST.MF", &excludes));
        assert!(excluded("META-INF/", &excludes));
        assert!(!excluded("net/test/Native.class", &excludes));
        assert!(!excluded("anything", &[]));
    }

    /// A complete fake "Mojang" environment for one install: mock server
    /// plus a version whose client, libraries, natives jar, asset index and
    /// asset objects are all served by it. Tests assert on the fixture's
    /// byte bodies.
    struct Fixture {
        hits: Arc<Mutex<HashMap<String, u32>>>,
        version: version::Version,
        client_body: Vec<u8>,
        lib_body: Vec<u8>,
        native_lib_body: Vec<u8>,
        natives_bytes: Vec<u8>,
        native_class: Vec<u8>,
        object_body: Vec<u8>,
        object_hash: String,
        index_text: String,
        asset_base: String,
    }

    /// Builds a real ZIP file in memory with the given name → content pairs.
    fn zip_with_entries(entries: &[(&str, &[u8])]) -> Vec<u8> {
        use std::io::Write as _;

        use zip::write::SimpleFileOptions;
        let cursor = std::io::Cursor::new(Vec::new());
        let mut writer = zip::ZipWriter::new(cursor);
        for (name, contents) in entries {
            writer
                .start_file((*name).to_string(), SimpleFileOptions::default())
                .expect("zip entry should start");
            writer.write_all(contents).expect("zip entry should write");
        }
        writer.finish().expect("zip should finish").into_inner()
    }

    /**
     * Minimal mock HTTP server mapping exact request paths to response
     * bodies (unknown paths answer 404). Records a hit count per path so
     * tests can assert "nothing was re-requested".
     */
    async fn start_mock_server(
        bodies: HashMap<String, Vec<u8>>,
    ) -> (SocketAddr, Arc<Mutex<HashMap<String, u32>>>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("test server should bind");
        let address = listener.local_addr().expect("bound address");
        let bodies: Arc<HashMap<String, Vec<u8>>> = Arc::new(bodies);
        let hits: Arc<Mutex<HashMap<String, u32>>> = Arc::default();
        let hits_loop = hits.clone();

        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    break; // listener dropped at test end
                };
                let bodies = bodies.clone();
                let hits = hits_loop.clone();
                tokio::spawn(async move {
                    // Read the request head (ends at "\r\n\r\n").
                    let mut request: Vec<u8> = Vec::new();
                    let mut buffer = [0u8; 4096];
                    loop {
                        let read = socket.read(&mut buffer).await.unwrap_or(0);
                        if read == 0 {
                            break;
                        }
                        request.extend_from_slice(&buffer[..read]);
                        if request.windows(4).any(|window| window == b"\r\n\r\n") {
                            break;
                        }
                    }
                    let path = String::from_utf8_lossy(&request)
                        .split(' ')
                        .nth(1)
                        .unwrap_or("")
                        .to_string();
                    *hits
                        .lock()
                        .expect("hits lock")
                        .entry(path.clone())
                        .or_insert(0) += 1;

                    let (code, body) = match bodies.get(&path) {
                        Some(body) => (200u16, body.clone()),
                        None => (404, b"not found".to_vec()),
                    };
                    // reqwest only looks at the status code and the length.
                    let head = format!(
                        "HTTP/1.1 {code} Served\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                        body.len()
                    );
                    let _ = socket.write_all(head.as_bytes()).await;
                    let _ = socket.write_all(&body).await;
                });
            }
        });
        (address, hits)
    }

    /// Spawns the mock server and builds the full test version around it.
    async fn start_fixture() -> Fixture {
        // Every fixture gets its own version id: the "installing" claim is
        // global, so tests running in parallel must not share one id.
        static NEXT_ID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);
        let version_id = format!(
            "1.0-test-{}",
            NEXT_ID.fetch_add(1, std::sync::atomic::Ordering::SeqCst)
        );
        let client_body = b"client-jar-bytes".to_vec();
        let lib_body = b"library-jar-bytes".to_vec();
        let native_lib_body = b"native-library-jar-bytes".to_vec();
        let native_class = b"native-class-bytes".to_vec();
        // A real ZIP: one excluded entry, one to extract.
        let natives_bytes = zip_with_entries(&[
            ("META-INF/MANIFEST.MF", b"manifest"),
            ("net/test/Native.class", &native_class),
        ]);
        let object_body = b"asset-object-bytes".to_vec();
        let object_hash = sha1_hex(&object_body);

        let index = AssetIndex {
            objects: BTreeMap::from([(
                "music/menu1.ogg".to_string(),
                AssetObject {
                    hash: object_hash.clone(),
                    size: object_body.len() as u64,
                },
            )]),
            r#virtual: true,
            map_to_resources: true,
        };
        let index_text = serde_json::to_string(&index).expect("index serializes");

        let mut bodies = HashMap::new();
        bodies.insert("/client.jar".to_string(), client_body.clone());
        bodies.insert("/lib/fake.jar".to_string(), lib_body.clone());
        bodies.insert("/lib/native.jar".to_string(), native_lib_body.clone());
        bodies.insert("/natives.jar".to_string(), natives_bytes.clone());
        bodies.insert("/index.json".to_string(), index_text.clone().into_bytes());
        bodies.insert(
            format!("/assets/{}/{object_hash}", &object_hash[..2]),
            object_body.clone(),
        );
        let (address, hits) = start_mock_server(bodies).await;
        let base = format!("http://{address}");

        let version = version::Version {
            id: version_id,
            r#type: Some("release".to_string()),
            main_class: "net.minecraft.client.main.Main".to_string(),
            asset_index: AssetIndexInfo {
                id: "test-index".to_string(),
                url: format!("{base}/index.json"),
                sha1: Some(sha1_hex(index_text.as_bytes())),
                size: Some(index_text.len() as i64),
                total_size: None,
            },
            assets: "test-index".to_string(),
            downloads: ClientDownloads {
                client: DownloadInfo {
                    url: format!("{base}/client.jar"),
                    sha1: sha1_hex(&client_body),
                    size: Some(client_body.len() as i64),
                    path: None,
                },
            },
            java_version: None,
            libraries: vec![
                // Plain library with an explicit maven path.
                Library {
                    name: "com.test:fake-lib:1.0".to_string(),
                    downloads: Some(ArtifactDownloads {
                        artifact: Some(DownloadInfo {
                            url: format!("{base}/lib/fake.jar"),
                            sha1: sha1_hex(&lib_body),
                            size: Some(lib_body.len() as i64),
                            path: Some("com/test/fake/1.0/fake-lib-1.0.jar".to_string()),
                        }),
                        classifiers: BTreeMap::new(),
                    }),
                    url: None,
                    sha1: None,
                    rules: vec![],
                    natives: None,
                    extract: None,
                },
                // Library with natives whose classifier path is derived from
                // the maven coordinates (no explicit `path`).
                Library {
                    name: "com.test:native-lib:1.0".to_string(),
                    downloads: Some(ArtifactDownloads {
                        artifact: Some(DownloadInfo {
                            url: format!("{base}/lib/native.jar"),
                            sha1: sha1_hex(&native_lib_body),
                            size: Some(native_lib_body.len() as i64),
                            path: Some("com/test/native/1.0/native-lib-1.0.jar".to_string()),
                        }),
                        classifiers: BTreeMap::from([(
                            "natives-windows".to_string(),
                            DownloadInfo {
                                url: format!("{base}/natives.jar"),
                                sha1: sha1_hex(&natives_bytes),
                                size: Some(natives_bytes.len() as i64),
                                path: None,
                            },
                        )]),
                    }),
                    url: None,
                    sha1: None,
                    rules: vec![],
                    natives: Some(BTreeMap::from([(
                        "windows".to_string(),
                        "natives-windows".to_string(),
                    )])),
                    extract: Some(ExtractInfo {
                        exclude: vec!["META-INF/".to_string()],
                    }),
                },
            ],
            minecraft_arguments: None,
            arguments: None,
        };

        Fixture {
            hits,
            version,
            client_body,
            lib_body,
            native_lib_body,
            natives_bytes,
            native_class,
            object_body,
            object_hash,
            index_text,
            asset_base: format!("{base}/assets"),
        }
    }

    /// Progress snapshots collected by a callback, shared for inspection.
    #[derive(Clone, Default)]
    struct ProgressLog(Arc<Mutex<Vec<InstallProgress>>>);

    impl ProgressLog {
        /// Registers the log as an install progress callback.
        fn callback(&self) -> Option<InstallProgressCallback> {
            let log = self.clone();
            Some(Arc::new(move |event: &InstallProgress| {
                log.0.lock().expect("progress lock").push(event.clone());
            }))
        }

        /// All snapshots (a copy, so the lock is released).
        fn events(&self) -> Vec<InstallProgress> {
            self.0.lock().expect("progress lock").clone()
        }

        /// The stage names in event order, consecutive duplicates merged.
        fn stages(&self) -> Vec<String> {
            let mut stages: Vec<String> = self
                .events()
                .iter()
                .map(|event| event.stage.clone())
                .collect();
            stages.dedup();
            stages
        }
    }

    /// One full install against the mock server: client jar, libraries,
    /// natives (downloaded + extracted, exclusions honored), asset index,
    /// asset objects and legacy "virtual" copies all land where they should.
    #[tokio::test]
    async fn installs_a_version_end_to_end() {
        let fixture = start_fixture().await;
        let log = ProgressLog::default();
        let temp = tempfile::tempdir().expect("temp dir");
        let root = temp.path();

        install_with_asset_base(
            &fixture.version,
            root,
            &CancelToken::new(),
            log.callback(),
            &fixture.asset_base,
        )
        .await
        .expect("install should succeed"); // Client jar where it belongs with the right bytes.
        let jar = root
            .join("versions")
            .join(&fixture.version.id)
            .join(format!("{}.jar", fixture.version.id));
        assert_eq!(
            std::fs::read(&jar).expect("jar exists"),
            fixture.client_body
        );

        // Libraries landed on their maven paths.
        assert_eq!(
            std::fs::read(root.join("libraries/com/test/fake/1.0/fake-lib-1.0.jar"))
                .expect("plain lib exists"),
            fixture.lib_body
        );
        assert_eq!(
            std::fs::read(root.join("libraries/com/test/native/1.0/native-lib-1.0.jar"))
                .expect("native lib exists"),
            fixture.native_lib_body
        );
        // The natives jar download derived its maven path from the coordinate.
        assert_eq!(
            std::fs::read(
                root.join("libraries/com/test/native-lib/1.0/native-lib-1.0-natives-windows.jar")
            )
            .expect("natives jar exists"),
            fixture.natives_bytes
        );

        // Natives extracted, exclusions honored, no stray folders.
        let natives_dir = root
            .join("versions")
            .join(&fixture.version.id)
            .join("natives");
        assert_eq!(
            std::fs::read(natives_dir.join("net/test/Native.class")).expect("class file exists"),
            fixture.native_class
        );
        assert!(
            !natives_dir.join("META-INF").exists(),
            "excluded META-INF/ must not be extracted"
        );

        // Asset index + object downloaded and verified.
        let index_file = root.join("assets/indexes/test-index.json");
        assert_eq!(
            std::fs::read(&index_file).expect("index exists"),
            fixture.index_text.as_bytes()
        );
        let object_file = root
            .join("assets/objects")
            .join(&fixture.object_hash[..2])
            .join(&fixture.object_hash);
        assert_eq!(
            std::fs::read(&object_file).expect("object exists"),
            fixture.object_body
        );

        // Legacy copy for the "virtual"/"map_to_resources" index.
        let legacy = root.join("assets/virtual/test-index/music/menu1.ogg");
        assert_eq!(
            std::fs::read(&legacy).expect("legacy copy exists"),
            fixture.object_body
        );

        // Every stage was reported, in order, ending with a first-pass count:
        // the client stage saw 1 file and a byte total equal to the jar size.
        assert_eq!(
            log.stages(),
            vec![
                "client",
                "libraries",
                "natives",
                "natives-extract",
                "asset-index",
                "assets",
                "legacy-assets",
                "done",
            ]
        );
        // The *last* client event: each stage first emits a zero-count
        // "starting" snapshot, so the first one would still say 0 files.
        let client_progress = log
            .events()
            .into_iter()
            .rev()
            .find(|event| event.stage == "client")
            .expect("client stage events");
        assert_eq!(client_progress.files_done, 1);
        assert_eq!(client_progress.files_total, 1);
        assert_eq!(
            client_progress.bytes_total,
            fixture.client_body.len() as u64
        );
    }

    /// Installing the same version twice never re-requests anything: the
    /// engine skips files whose SHA-1 already matches, and extraction only
    /// writes entries that are missing.
    #[tokio::test]
    async fn reinstalling_skips_everything_already_present() {
        let fixture = start_fixture().await;
        let temp = tempfile::tempdir().expect("temp dir");
        let root = temp.path();
        install_with_asset_base(
            &fixture.version,
            root,
            &CancelToken::new(),
            None,
            &fixture.asset_base,
        )
        .await
        .expect("first install should succeed");

        install_with_asset_base(
            &fixture.version,
            root,
            &CancelToken::new(),
            None,
            &fixture.asset_base,
        )
        .await
        .expect("second install should succeed");

        // Every path was requested exactly once, by the first install.
        for (path, count) in fixture.hits.lock().expect("hits lock").iter() {
            assert_eq!(*count, 1, "no re-download for {path}");
        }
        // The extracted native file survived the second extraction run.
        let native_file = root
            .join("versions")
            .join(&fixture.version.id)
            .join("natives/net/test/Native.class");
        assert_eq!(
            std::fs::read(native_file).expect("still extracted"),
            fixture.native_class
        );
    }

    /// Installing the same version twice at the same time is refused.
    #[tokio::test]
    async fn concurrent_installs_of_one_version_are_refused() {
        let fixture = start_fixture().await;
        // Hold the "installing" claim the way a running install would.
        let guard = claim(&fixture.version.id).expect("first claim should succeed");

        let result = install_with_asset_base(
            &fixture.version,
            Path::new("/somewhere"),
            &CancelToken::new(),
            None,
            "https://resources.download.minecraft.net",
        )
        .await;

        let error = result.expect_err("a second install of one version must fail");
        assert!(
            error.to_string().contains("already being installed"),
            "error should explain the conflict: {error}"
        );

        // Once the first install ends, the same version can start again.
        drop(guard);
        let _guard_again =
            claim(&fixture.version.id).expect("claim works again after the guard drops");
    }

    /// Verifies the real 1.8.9 install end to end against Mojang's servers.
    /// Marked `#[ignore]` because it downloads ~115 MB of real assets; run
    /// it manually with `cargo test installs_1_8_9 -- --ignored`.
    #[tokio::test]
    #[ignore = "downloads ~115 MB of real Mojang data; run manually with -- --ignored"]
    async fn installs_1_8_9_from_mojang_end_to_end() {
        // The real version JSON for 1.8.9 (fetched through meta::version).
        let version = crate::meta::version::fetch_version_by_id("1.8.9")
            .await
            .expect("1.8.9 should fetch and parse");
        let temp = tempfile::tempdir().expect("temp dir");
        let root = temp.path();

        let log = ProgressLog::default();
        install_version(&version, root, &CancelToken::new(), log.callback())
            .await
            .expect("installing 1.8.9 should work end to end");

        // Client jar with the hash Mojang lists for 1.8.9.
        let jar = root.join("versions").join("1.8.9").join("1.8.9.jar");
        assert_eq!(
            tokio::fs::read(&jar)
                .await
                .expect("client jar exists")
                .len(),
            8461484, // size from the 1.8.9 version JSON
            "the downloaded client jar should be complete"
        );

        // A known library on its maven path.
        assert!(
            root.join("libraries/com/mojang/netty/1.8.8/netty-1.8.8.jar")
                .exists(),
            "netty library should be installed"
        );

        // Natives extracted: at least one .dll in the natives folder.
        let natives_dir = root.join("versions").join("1.8.9").join("natives");
        let natives = std::fs::read_dir(&natives_dir).expect("natives folder exists");
        assert!(
            natives
                .filter_map(|entry| entry.ok())
                .any(|entry| entry.path().extension().is_some_and(|ext| ext == "dll")),
            "natives folder should contain extracted .dll files"
        );

        // Asset index and objects.
        assert!(
            root.join("assets/indexes/1.8.json").exists(),
            "asset index should be installed"
        );
        let objects =
            std::fs::read_dir(root.join("assets/objects")).expect("objects folder exists");
        assert!(
            objects.filter_map(|entry| entry.ok()).count() > 50,
            "1.8 asset objects should be downloaded in buckets"
        );

        // All stages ran and the install finished.
        let stages: Vec<String> = log
            .events()
            .iter()
            .map(|event| event.stage.clone())
            .collect();
        for stage in [
            "client",
            "libraries",
            "natives",
            "asset-index",
            "assets",
            "done",
        ] {
            assert!(
                stages.iter().any(|seen| seen == stage),
                "stage {stage} missing"
            );
        }
    }

    #[tokio::test]
    async fn install_in_offline_mode_with_everything_cached_makes_no_requests() {
        let fixture = start_fixture().await;
        let temp = tempfile::tempdir().expect("temp dir");
        let root = temp.path();

        // First install online so every file the version needs is on disk.
        install_with_asset_base(
            &fixture.version,
            root,
            &CancelToken::new(),
            None,
            &fixture.asset_base,
        )
        .await
        .expect("the warm-up install should succeed");
        let before = fixture.hits.lock().expect("hits lock").clone();

        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });
        install_with_asset_base(
            &fixture.version,
            root,
            &CancelToken::new(),
            None,
            &fixture.asset_base,
        )
        .await
        .expect("installing with everything cached should work offline");

        let after = fixture.hits.lock().expect("hits lock").clone();
        assert_eq!(before, after, "offline install must not make any request");
    }
}
