//! Downloading a Java runtime when none is installed (Windows x64).
//!
//! A version JSON names the Java major version it needs (8, 17, 21, ...).
//! When [`super::detect`] finds no matching runtime on the computer, this
//! module fetches a ready-made JRE from Adoptium (Eclipse Temurin) and
//! unpacks it into the launcher's own `runtimes/java-<major>/` folder, so
//! the user never has to install Java by hand:
//!
//! 1. the Adoptium API (`/v3/assets/latest/<major>/hotspot?...os=windows`)
//!    lists the newest JRE as a zip with its download URL and size;
//! 2. the zip downloads through the shared download engine, reported to the
//!    frontend as the usual install-progress events (stage "java-download");
//! 3. the zip is unpacked into `runtimes/java-<major>/` with its top folder
//!    stripped, so the runtime's `bin/java.exe` sits directly in it (stage
//!    "java-extract");
//! 4. the freshly unpacked `java.exe` is run once (`java -version`) to prove
//!    it works and really is the requested major version.
//!
//! The API response also carries a SHA-256 checksum. It is deliberately not
//! verified: that would need a second hashing crate, while the checks above
//! (a valid zip that runs and reports the right version) already catch
//! corrupted or truncated downloads, and the download itself is HTTPS.
//!
//! Already-installed runtimes always win: [`ensure_runtime`] only downloads
//! when nothing suitable exists on the computer.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Deserialize;

use crate::download::{self, CancelToken, DownloadJob, DownloadOptions, DownloadProgress};
use crate::error::AppError;
use crate::install::{InstallProgress, InstallProgressCallback};

/// Adoptium's asset API: the newest Temurin JRE for one Java major version.
/// The query pins the platform (Windows x64 — the launcher's target).
const ADOPTIUM_API: &str = "https://api.adoptium.net/v3/assets/latest";

/// Stage name in install-progress events while the JRE zip downloads.
const DOWNLOAD_STAGE: &str = "java-download";
/// Stage name in install-progress events while the zip is unpacked.
const EXTRACT_STAGE: &str = "java-extract";

/// The Adoptium asset selected for download.
#[derive(Debug, Clone, PartialEq)]
pub struct RuntimeDownload {
    /// Download URL of the JRE zip.
    pub url: String,
    /// Expected zip size in bytes (drives the download progress bar).
    pub size: u64,
}

// Only the fields we need are parsed; serde ignores the rest of the
// response (installers, checksums, JVM details, ...).

/// One entry of the Adoptium API response.
#[derive(Debug, Deserialize)]
struct AdoptiumAsset {
    binary: AdoptiumBinary,
    version: AdoptiumVersion,
}

/// The downloadable part of an asset (the zip; the `.msi` is under a
/// different key we do not read).
#[derive(Debug, Deserialize)]
struct AdoptiumBinary {
    package: AdoptiumPackage,
}

/// The zip package: URL and size. The SHA-256 checksum is ignored on purpose
/// (see the module docs).
#[derive(Debug, Deserialize)]
struct AdoptiumPackage {
    link: String,
    #[serde(default)]
    size: u64,
}

/// The version block, used to match the requested major version.
#[derive(Debug, Deserialize)]
struct AdoptiumVersion {
    major: i32,
}

/// Parses an Adoptium API response and picks the JRE for `required_major`.
pub fn parse_adoptium_assets(text: &str, required_major: i32) -> Result<RuntimeDownload, AppError> {
    let assets: Vec<AdoptiumAsset> = serde_json::from_str(text)?;
    assets
        .into_iter()
        .find(|asset| asset.version.major == required_major)
        .map(|asset| RuntimeDownload {
            url: asset.binary.package.link,
            size: asset.binary.package.size,
        })
        .filter(|download| !download.url.is_empty())
        .ok_or_else(|| {
            AppError::message(format!(
                "Adoptium lists no Windows x64 JRE for Java {required_major}"
            ))
        })
}

/// The folder a downloaded runtime for `major` lives in.
fn runtime_dir(root: &Path, major: i32) -> PathBuf {
    root.join("runtimes").join(format!("java-{major}"))
}

/// Finds or downloads a `java.exe` of exactly `major`, and returns its path.
///
/// Order of preference: the launcher's own downloaded runtime for this major
/// version, then any runtime already installed on the computer ([`super::detect`]
/// covers the `runtimes/` folder, `JAVA_HOME`, PATH, the registry and the
/// Program Files folders), then a fresh Adoptium download. Progress is
/// reported as install-progress events (stages "java-download" and
/// "java-extract") so the normal install dialog can show it.
pub async fn ensure_runtime(
    major: i32,
    root: &Path,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<PathBuf, AppError> {
    let dir = runtime_dir(root, major);
    let exe = dir.join("bin").join(super::JAVA_EXE);

    // Fast path: our own copy is already there and actually works (a previous
    // launch downloaded it).
    if super::runs_with_major(&exe, major).await {
        return Ok(exe);
    }
    // A leftover folder that does not run (cancelled extraction, power loss)
    // would never heal by itself; remove it so the fresh download is trusted.
    // The async file system is used here so the check cannot block the UI.
    let leftover = tokio::fs::metadata(&dir).await.is_ok();
    if leftover {
        tokio::fs::remove_dir_all(&dir).await?;
    }

    // Then anything already installed on the computer — a system Java avoids
    // a ~50 MB download. `detect` also scans the runtimes folder, so this
    // covers runtimes downloaded for *other* major versions too.
    let installed = super::detect(&root.join("runtimes")).await;
    if let Some(found) = super::best_for(&installed, major) {
        return Ok(PathBuf::from(&found.path));
    }

    // Offline mode: a JRE that is not on this computer yet cannot be fetched.
    // Fail at once with a plain message instead of waiting for a timeout.
    if crate::http::is_offline() {
        return Err(AppError::message(format!(
            "Offline mode is on: Java {major} has not been installed yet \
             (install Java {major} or turn off Work offline in Settings)"
        )));
    }

    // Nothing usable: download Adoptium's JRE. The claim refuses a second
    // concurrent download of the same major (two Play clicks racing).
    let name = format!("java-{major}");
    let _guard = claim(&name)?;
    tracing::info!("no Java {major} found; downloading a Temurin JRE");
    download_runtime(major, &dir, cancel, on_progress).await
}

/// Downloads a fresh JRE of `major` into `dir` and verifies it runs. Split
/// from [`ensure_runtime`] so tests can exercise the real download path even
/// when a suitable Java is already installed on the computer.
async fn download_runtime(
    major: i32,
    dir: &Path,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<PathBuf, AppError> {
    let name = format!("java-{major}");

    // Ask Adoptium which zip to use.
    let client = crate::http::builder().build()?;
    let release = fetch_release(&client, major).await?;

    // Download the zip into runtimes/ (the engine writes to a .part file
    // first, so a failed download leaves no half-written zip behind).
    let runtimes_dir = dir.parent().ok_or_else(|| {
        AppError::message("the runtimes folder has no parent — bad launcher root?")
    })?;
    tokio::fs::create_dir_all(runtimes_dir).await?;
    let zip_path = runtimes_dir.join(format!("{name}.zip"));
    if on_progress.is_some() {
        emit(&on_progress, DOWNLOAD_STAGE, 0, 0, 0, 0, None);
    }
    let forward = forward_download_progress(on_progress.clone(), DOWNLOAD_STAGE);
    download::download(
        &client,
        vec![DownloadJob {
            url: release.url,
            destination: zip_path.clone(),
            // No checksum check: the zip is validated by opening and running
            // it (see the module docs).
            sha1: None,
            sha512: None,
            size: Some(release.size),
        }],
        DownloadOptions::default(),
        cancel,
        forward,
    )
    .await?;

    // Unpack it (top folder stripped) and clean the zip up. The path is
    // cloned because the blocking task needs an owned value.
    let extract_dir = dir.to_path_buf();
    let unpacked = tokio::task::spawn_blocking(move || {
        extract_runtime_zip(&zip_path, &extract_dir, on_progress)
    })
    .await
    .map_err(|error| AppError::message(format!("Java extraction crashed: {error}")))?;
    let extracted = unpacked?;
    tracing::info!("extracted {extracted} files into {}", dir.display());

    // The downloaded Java must actually run and report the right version.
    let exe = dir.join("bin").join(super::JAVA_EXE);
    if !super::runs_with_major(&exe, major).await {
        return Err(AppError::message(format!(
            "The downloaded Java {major} did not run correctly; please try again"
        )));
    }
    tracing::info!("Java {major} is ready at {}", exe.display());
    Ok(exe)
}

/// Asks the Adoptium API for the newest Windows x64 JRE of `major`.
async fn fetch_release(client: &reqwest::Client, major: i32) -> Result<RuntimeDownload, AppError> {
    let url = format!(
        "{ADOPTIUM_API}/{major}/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse"
    );
    let response = client.get(url).send().await?.error_for_status()?;
    let text = response.text().await?;
    parse_adoptium_assets(&text, major)
}

/// Maps the download engine's progress onto install-progress events with a
/// fixed stage name (the same way `install::` forwards its stages).
fn forward_download_progress(
    on_progress: Option<InstallProgressCallback>,
    stage: &'static str,
) -> Option<download::ProgressCallback> {
    on_progress.map(|callback| {
        let forward: download::ProgressCallback = Arc::new(move |progress: &DownloadProgress| {
            callback(&InstallProgress {
                stage: stage.to_string(),
                files_done: progress.files_done,
                files_total: progress.files_total,
                bytes_done: progress.bytes_done,
                bytes_total: progress.bytes_total,
                current_file: progress.current_file.clone(),
            });
        });
        forward
    })
}

/// Sends one progress snapshot to the callback, if there is one.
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

/// Unpacks a runtime zip into `dest`, stripping the one top folder every
/// Adoptium zip nests everything in ("jdk-21.0.13+9-jre/..."), so the result
/// is `dest/bin/java.exe`. Files already on disk are skipped. Runs on a
/// blocking thread; progress is reported as "java-extract" events.
fn extract_runtime_zip(
    zip_path: &Path,
    dest: &Path,
    on_progress: Option<InstallProgressCallback>,
) -> Result<u32, AppError> {
    use std::io::BufReader;

    use zip::ZipArchive;

    let file = std::fs::File::open(zip_path).map_err(|error| {
        AppError::message(format!(
            "cannot open the downloaded Java archive {}: {error}",
            zip_path.display()
        ))
    })?;
    let mut archive = ZipArchive::new(BufReader::new(file)).map_err(|error| {
        AppError::message(format!(
            "the downloaded Java archive {} is not a readable zip: {error}",
            zip_path.display()
        ))
    })?;

    // Discover the shared top folder before touching the disk.
    let mut names = Vec::with_capacity(archive.len());
    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|error| AppError::message(format!("cannot read the Java zip: {error}")))?;
        names.push(entry.name().to_string());
    }
    let top = common_top_folder(&names);

    let total = archive.len() as u32;
    emit(&on_progress, EXTRACT_STAGE, 0, total, 0, 0, None);

    let mut entries_done: u32 = 0;
    let mut extracted: u32 = 0;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|error| {
            AppError::message(format!(
                "cannot read entry {index} of the Java zip: {error}"
            ))
        })?;
        let name = entry.name().to_string();
        entries_done += 1;

        if !entry.is_dir() {
            // `enclosed_name` rejects "../" paths, so nothing can escape.
            if let Some(safe) = entry.enclosed_name() {
                // Strip the shared top folder ("jdk-...-jre/") from the path.
                let relative = match &top {
                    Some(top)
                        if safe.iter().next().is_some_and(|first| {
                            first.to_string_lossy().as_ref() == top.as_str()
                        }) =>
                    {
                        safe.iter().skip(1).collect::<PathBuf>()
                    }
                    _ => safe,
                };
                if !relative.as_os_str().is_empty() {
                    let target = dest.join(relative);
                    if !target.exists() {
                        if let Some(parent) = target.parent() {
                            std::fs::create_dir_all(parent).map_err(AppError::Io)?;
                        }
                        let mut output = std::fs::File::create(&target).map_err(AppError::Io)?;
                        std::io::copy(&mut entry, &mut output).map_err(AppError::Io)?;
                        extracted += 1;
                    }
                }
            } else {
                tracing::warn!("Java zip has an unsafe entry '{name}'; skipping it");
            }
        }

        emit(
            &on_progress,
            EXTRACT_STAGE,
            entries_done,
            total,
            0,
            0,
            Some(name),
        );
    }
    Ok(extracted)
}

/// The one folder every zip entry lives under, if such a folder exists
/// (`Some("jdk-21.0.13+9-jre")` for Adoptium zips, `None` when entries sit
/// at the zip root or under more than one top folder).
fn common_top_folder(names: &[String]) -> Option<String> {
    let mut top: Option<String> = None;
    for name in names {
        match name.split_once('/') {
            // Every entry must share the same first path component.
            Some((first, _rest)) => match &top {
                Some(existing) if existing != first => return None,
                _ => top = Some(first.to_string()),
            },
            // A file at the zip root: there is no top folder to strip.
            None => return None,
        }
    }
    top
}

/// Runtime names currently being downloaded, shared globally so two launches
/// cannot download the same runtime at once.
fn downloads_in_progress() -> &'static Mutex<HashSet<String>> {
    static DOWNLOADS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    DOWNLOADS.get_or_init(|| Mutex::new(HashSet::new()))
}

/// Marks a runtime as downloading (fails when it already is). The guard
/// clears the claim when the download ends, errors included.
fn claim(name: &str) -> Result<DownloadGuard, AppError> {
    let mut set = downloads_in_progress()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if !set.insert(name.to_string()) {
        return Err(AppError::message(format!(
            "Java {name} is already being downloaded right now"
        )));
    }
    Ok(DownloadGuard(name.to_string()))
}

/// Clears one runtime's "downloading" claim when the download ends.
#[derive(Debug)]
struct DownloadGuard(String);

impl Drop for DownloadGuard {
    fn drop(&mut self) {
        let mut set = downloads_in_progress()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        set.remove(self.0.as_str());
    }
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;

    use super::*;

    /// The real shape of the Adoptium API response, shortened but with
    /// original field names and values (verified against the live API).
    const API_RESPONSE: &str = r#"[
        {
            "binary": {
                "package": {
                    "checksum": "2332c0b4cff6bed722da3567c91d5e47568bcba863fa4945d0a8d6fc76158628",
                    "link": "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13%2B9/OpenJDK21U-jre_x64_windows_hotspot_21.0.13_9.zip",
                    "name": "OpenJDK21U-jre_x64_windows_hotspot_21.0.13_9.zip",
                    "size": 49106397
                }
            },
            "release_name": "jdk-21.0.13+9",
            "vendor": "eclipse",
            "version": { "build": 9, "major": 21, "semver": "21.0.13+9.0.LTS" }
        }
    ]"#;

    #[test]
    fn parses_the_adoptium_response_and_picks_the_right_major() {
        let download = parse_adoptium_assets(API_RESPONSE, 21).expect("Java 21 should be found");
        assert_eq!(
            download.url,
            "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13%2B9/OpenJDK21U-jre_x64_windows_hotspot_21.0.13_9.zip"
        );
        assert_eq!(download.size, 49106397);

        // A major the response does not contain is an error, not a guess.
        let error =
            parse_adoptium_assets(API_RESPONSE, 17).expect_err("Java 17 is not in the response");
        assert!(error.to_string().contains("no Windows x64 JRE"));
    }

    #[test]
    fn broken_adoptium_responses_are_errors() {
        assert!(parse_adoptium_assets("not json", 21).is_err());
        // An empty list means "no such runtime".
        assert!(parse_adoptium_assets("[]", 21).is_err());
        // An entry without a download link is not usable.
        let linkless =
            r#"[{"version": {"major": 21}, "binary": {"package": {"link": "", "size": 1}}}]"#;
        assert!(parse_adoptium_assets(linkless, 21).is_err());
    }

    #[test]
    fn one_runtime_download_at_a_time() {
        // Unique names so parallel tests never share a claim.
        static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);
        let name = format!(
            "java-21-test-{}",
            NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst)
        );

        let _guard = claim(&name).expect("the first claim should succeed");
        let error = claim(&name).expect_err("a second claim must be refused");
        assert!(
            error.to_string().contains("already being downloaded"),
            "the error should explain the conflict: {error}"
        );

        // Once the first download ends, the runtime can be claimed again.
        drop(_guard);
        claim(&name).expect("the claim works again after the guard drops");
    }

    /// Builds a real ZIP file in memory with the given name → content pairs.
    fn zip_with_entries(entries: &[(&str, &[u8])]) -> Vec<u8> {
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

    #[test]
    fn extraction_strips_the_adoption_top_folder() {
        let temp = tempfile::tempdir().expect("temp dir");
        let zip_path = temp.path().join("java.zip");
        let dest = temp.path().join("java-21");
        let java_bytes = b"fake-java-exe";
        std::fs::write(
            &zip_path,
            zip_with_entries(&[
                ("jdk-21.0.13+9-jre/bin/java.exe", java_bytes),
                ("jdk-21.0.13+9-jre/bin/server/jvm.dll", b"jvm"),
                ("jdk-21.0.13+9-jre/release", b"JAVA_VERSION=21"),
            ]),
        )
        .expect("zip should be written");

        let events: Arc<Mutex<Vec<InstallProgress>>> = Arc::default();
        let log = events.clone();
        let callback = Some(Arc::new(move |event: &InstallProgress| {
            log.lock().expect("log lock").push(event.clone());
        }) as InstallProgressCallback);

        let extracted =
            extract_runtime_zip(&zip_path, &dest, callback).expect("extraction should succeed");
        assert_eq!(extracted, 3, "every file entry is extracted once");

        // Everything landed directly in the destination, top folder gone.
        assert_eq!(
            std::fs::read(dest.join("bin/java.exe")).expect("java.exe exists"),
            java_bytes
        );
        assert!(dest.join("bin/server/jvm.dll").is_file());
        assert!(dest.join("release").is_file());
        assert!(!dest.join("jdk-21.0.13+9-jre").exists(), "no stray folder");

        // Progress was reported as "java-extract" events, counting up.
        let events = events.lock().expect("log lock").clone();
        assert!(events.iter().all(|event| event.stage == "java-extract"));
        assert_eq!(events.first().map(|event| event.files_total), Some(3));
        let last = events.last().expect("at least one event");
        assert_eq!((last.files_done, last.files_total), (3, 3));
    }

    #[test]
    fn extraction_of_a_zip_without_a_top_folder_keeps_the_layout() {
        let temp = tempfile::tempdir().expect("temp dir");
        let zip_path = temp.path().join("java.zip");
        let dest = temp.path().join("java-8");
        std::fs::write(
            &zip_path,
            zip_with_entries(&[("bin/java.exe", b"exe"), ("release", b"meta")]),
        )
        .expect("zip should be written");

        extract_runtime_zip(&zip_path, &dest, None).expect("extraction should succeed");
        assert!(dest.join("bin/java.exe").is_file());
        assert!(dest.join("release").is_file());
    }

    #[tokio::test]
    async fn offline_mode_without_a_runtime_reports_it_without_downloading() {
        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });
        let root = tempfile::tempdir().expect("temp dir");

        // Major 99 is never installed anywhere, so the search finds nothing
        // and the offline check must stop the launch before any download.
        let error = ensure_runtime(99, root.path(), &CancelToken::new(), None)
            .await
            .expect_err("no Java 99 exists, so offline mode must fail");
        let message = error.to_string();
        assert!(message.contains("Offline mode"), "{message}");
        assert!(message.contains("Java 99"), "{message}");
    }

    /// Downloads a real JRE 21 from Adoptium into a temp folder and checks
    /// that the unpacked `java.exe` runs and reports major version 21.
    /// This is the download path only — no already-installed Java can short
    /// circuit it. Ignored because it downloads ~50 MB; run manually:
    /// `cargo test downloads_a_real -- --ignored`
    #[tokio::test]
    #[ignore = "downloads ~50 MB of real Adoptium data; run manually with -- --ignored"]
    async fn downloads_a_real_java_21_runtime() {
        let temp = tempfile::tempdir().expect("temp dir");
        let dir = temp.path().join("runtimes").join("java-21");
        let exe = download_runtime(21, &dir, &CancelToken::new(), None)
            .await
            .expect("the real download should succeed");
        assert!(exe.is_file());
        assert!(exe.to_string_lossy().contains("runtimes"));
        // The runtime really is Java 21 — this is the "verify it runs" check.
        assert!(crate::java::runs_with_major(&exe, 21).await);
    }
}
