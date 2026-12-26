//! The Mojang version manifest (`version_manifest_v2.json`).
//!
//! The manifest is the entry point for installing Minecraft: it lists every
//! release and snapshot along with the URL of each version's detailed JSON.
//! It is cached in the `meta` folder and refreshed in the background when it
//! gets old, so opening the version picker stays fast and the launcher still
//! works offline.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};

use crate::{error::AppError, paths};

/// Mojang's published URL of the version manifest (see AGENTS.md).
const VERSION_MANIFEST_URL: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

/// File name the manifest is cached as inside the `meta` folder.
const CACHE_FILE_NAME: &str = "version_manifest_v2.json";

/// How long a downloaded manifest is considered fresh.
const CACHE_TTL: Duration = Duration::from_secs(60 * 60);
/// How long to wait before retrying a failed background refresh. This keeps
/// an offline launcher from trying Mojang on every metadata request.
const REFRESH_RETRY_DELAY: Duration = Duration::from_secs(5 * 60);

/// The manifest kept in memory for the current app session.
struct CachedManifest {
    manifest: VersionManifest,
    /// The instant after which the manifest needs refreshing.
    fresh_until: Instant,
}

/// The in-memory manifest cache.
fn memory_cache() -> &'static RwLock<Option<CachedManifest>> {
    static CACHE: OnceLock<RwLock<Option<CachedManifest>>> = OnceLock::new();
    CACHE.get_or_init(|| RwLock::new(None))
}

/// Serializes manifest downloads so two callers cannot fetch it at once.
fn fetch_lock() -> &'static tokio::sync::Mutex<()> {
    static LOCK: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| tokio::sync::Mutex::new(()))
}

/// Whether one background refresh is already running.
static REFRESHING: AtomicBool = AtomicBool::new(false);

/// The last time a background refresh was started.
fn last_refresh_attempt() -> &'static Mutex<Option<Instant>> {
    static LAST_ATTEMPT: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
    LAST_ATTEMPT.get_or_init(|| Mutex::new(None))
}

/// Whether a refresh may start now, updating the last-attempt time.
fn claim_refresh_attempt(now: Instant) -> bool {
    let mut last = last_refresh_attempt()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    refresh_attempt_allowed(&mut last, now)
}

/// Pure retry-delay check, separated so it can be tested without waiting.
fn refresh_attempt_allowed(last_attempt: &mut Option<Instant>, now: Instant) -> bool {
    if last_attempt.is_some_and(|previous| now.duration_since(previous) < REFRESH_RETRY_DELAY) {
        return false;
    }
    *last_attempt = Some(now);
    true
}

/// Resets the refresh flag even if a background task exits early.
struct RefreshGuard;

impl Drop for RefreshGuard {
    fn drop(&mut self) {
        REFRESHING.store(false, Ordering::SeqCst);
    }
}

/// The `latest` block: the ids of the newest release and snapshot.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Latest {
    /// The newest stable release (e.g. "1.21.4"), if listed.
    #[serde(default)]
    pub release: Option<String>,
    /// The newest snapshot (e.g. "25w05a"), if listed.
    #[serde(default)]
    pub snapshot: Option<String>,
}

/// One entry in the manifest's `versions` array.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestVersion {
    /// The version id, used everywhere else (e.g. "1.21.4" or "25w05a").
    pub id: String,
    /// `release`, `snapshot`, `old_alpha`, or `old_beta`.
    #[serde(rename = "type")]
    pub version_type: String,
    /// URL of the detailed version JSON (libraries, assets, arguments, ...).
    pub url: String,
    /// When Mojang last touched this entry (ISO 8601 string).
    pub time: String,
    /// When Mojang released this version (ISO 8601 string).
    pub release_time: String,
    /// SHA-1 of the version JSON file, used to detect republished metadata.
    #[serde(default)]
    pub sha1: Option<String>,
}

/// The whole manifest document.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionManifest {
    /// Newest release and snapshot ids.
    pub latest: Latest,
    /// All versions, newest first.
    #[serde(default)]
    pub versions: Vec<ManifestVersion>,
}

/// Parses a manifest from JSON text. Pure function so it is easy to test.
pub fn parse_manifest(text: &str) -> Result<VersionManifest, AppError> {
    Ok(serde_json::from_str(text)?)
}

/// Returns the version manifest, preferring the cached copy.
///
/// A fresh cache is returned immediately. An old cache is also returned
/// immediately while one background task refreshes it. Only the very first
/// run (with no cache at all) waits for Mojang.
pub async fn fetch_version_manifest() -> Result<VersionManifest, AppError> {
    Ok(fetch_version_manifest_with_freshness().await?.0)
}

/// Returns the manifest and whether the returned copy is still fresh.
pub(crate) async fn fetch_version_manifest_with_freshness()
-> Result<(VersionManifest, bool), AppError> {
    if let Some((cached, fresh)) = read_memory_manifest() {
        if !fresh && !crate::http::is_offline() {
            spawn_manifest_refresh();
        }
        return Ok((cached, fresh));
    }

    if let Some((cached, fresh)) = read_cached_manifest().await {
        store_memory_manifest(cached.clone(), fresh);
        if !fresh && !crate::http::is_offline() {
            spawn_manifest_refresh();
        }
        return Ok((cached, fresh));
    }

    // There is no cache yet, so this first request has to use the network.
    // The lock prevents another caller from starting the same download.
    let _guard = fetch_lock().lock().await;
    if let Some((cached, fresh)) = read_memory_manifest() {
        return Ok((cached, fresh));
    }
    if let Some((cached, fresh)) = read_cached_manifest().await {
        store_memory_manifest(cached.clone(), fresh);
        if !fresh && !crate::http::is_offline() {
            spawn_manifest_refresh();
        }
        return Ok((cached, fresh));
    }

    let text = download_manifest_text()
        .await
        .ok_or_else(missing_manifest_error)?;
    let manifest = parse_manifest(&text)?;
    if let Err(err) = cache_manifest_text(&text).await {
        tracing::warn!("could not cache version manifest: {err}");
    }
    store_memory_manifest(manifest.clone(), true);
    tracing::debug!("downloaded version manifest from Mojang");
    Ok((manifest, true))
}

/// Refreshes the manifest now, falling back to the cached copy when Mojang
/// cannot be reached.
pub async fn refresh_version_manifest() -> Result<VersionManifest, AppError> {
    Ok(refresh_version_manifest_with_status().await?.0)
}

/// Refreshes the manifest and reports whether the returned copy came from
/// Mojang. A `false` value means the network was unavailable and this is
/// only an offline fallback.
pub(crate) async fn refresh_version_manifest_with_status()
-> Result<(VersionManifest, bool), AppError> {
    let _guard = fetch_lock().lock().await;

    // A background refresh may have completed while this caller waited.
    if let Some((cached, true)) = read_memory_manifest() {
        return Ok((cached, true));
    }

    if let Some(text) = download_manifest_text().await {
        let manifest = parse_manifest(&text)?;
        if let Err(err) = cache_manifest_text(&text).await {
            tracing::warn!("could not refresh the version manifest cache: {err}");
        }
        store_memory_manifest(manifest.clone(), true);
        tracing::debug!("refreshed the version manifest");
        return Ok((manifest, true));
    }

    if let Some((cached, _)) = read_memory_manifest() {
        tracing::info!("Mojang unreachable; using the cached version manifest");
        return Ok((cached, false));
    }
    if let Some((cached, fresh)) = read_cached_manifest().await {
        store_memory_manifest(cached.clone(), fresh);
        return Ok((cached, false));
    }

    Err(missing_manifest_error())
}

/// The error shown when there is no manifest cache and none can be fetched.
/// In offline mode it names the setting to change instead of blaming Mojang.
fn missing_manifest_error() -> AppError {
    if crate::http::is_offline() {
        AppError::message(
            "Offline mode is on: the Minecraft version list has not been downloaded yet \
             (turn off Work offline in Settings to fetch it)",
        )
    } else {
        AppError::message(
            "Could not reach Mojang and no cached version manifest exists yet \
             (connect to the internet once)",
        )
    }
}

/// Reads the manifest kept in memory and whether it is still fresh.
fn read_memory_manifest() -> Option<(VersionManifest, bool)> {
    let cache = memory_cache()
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    cache.as_ref().map(|cached| {
        let fresh = Instant::now() < cached.fresh_until;
        (cached.manifest.clone(), fresh)
    })
}

/// Stores the manifest in memory for the rest of this app session.
fn store_memory_manifest(manifest: VersionManifest, fresh: bool) {
    let now = Instant::now();
    let fresh_until = if fresh { now + CACHE_TTL } else { now };
    let mut cache = memory_cache()
        .write()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    *cache = Some(CachedManifest {
        manifest,
        fresh_until,
    });
}

/// Reads and parses the disk cache, also reporting whether it is fresh.
async fn read_cached_manifest() -> Option<(VersionManifest, bool)> {
    let file = cache_file().ok()?;
    let text = tokio::fs::read_to_string(&file).await.ok()?;
    let manifest = match parse_manifest(&text) {
        Ok(manifest) => manifest,
        Err(error) => {
            tracing::warn!("could not parse the cached version manifest: {error}");
            return None;
        }
    };
    let fresh = tokio::fs::metadata(&file)
        .await
        .ok()
        .and_then(|metadata| metadata.modified().ok())
        .map(|modified| manifest_cache_is_fresh(modified, SystemTime::now()))
        .unwrap_or(false);
    Some((manifest, fresh))
}

/// Whether a cache file is younger than the cache lifetime.
fn manifest_cache_is_fresh(modified: SystemTime, now: SystemTime) -> bool {
    now.duration_since(modified)
        .map(|age| age < CACHE_TTL)
        .unwrap_or(false)
}

/// Starts one background refresh without making the caller wait for it.
fn spawn_manifest_refresh() {
    if crate::http::is_offline() {
        return;
    }
    if REFRESHING.swap(true, Ordering::SeqCst) {
        return;
    }
    if !claim_refresh_attempt(Instant::now()) {
        REFRESHING.store(false, Ordering::SeqCst);
        return;
    }

    tokio::spawn(async move {
        let _refresh_guard = RefreshGuard;
        let _guard = fetch_lock().lock().await;
        if let Some(text) = download_manifest_text().await {
            match parse_manifest(&text) {
                Ok(manifest) => {
                    if let Err(err) = cache_manifest_text(&text).await {
                        tracing::warn!("could not refresh the version manifest cache: {err}");
                    }
                    store_memory_manifest(manifest, true);
                    tracing::debug!("refreshed the version manifest in the background");
                }
                Err(error) => {
                    tracing::warn!("Mojang sent an invalid version manifest: {error}");
                }
            }
        }
    });
}

/// Writes the given manifest text to the cache file in the meta folder.
async fn cache_manifest_text(text: &str) -> Result<(), AppError> {
    let file = cache_file()?;
    // The meta folder may have been removed since startup.
    if let Some(folder) = file.parent() {
        tokio::fs::create_dir_all(folder).await?;
    }
    Ok(tokio::fs::write(file, text).await?)
}

/// Returns the cache file's path inside the meta folder.
fn cache_file() -> Result<std::path::PathBuf, AppError> {
    Ok(paths::meta_dir()?.join(CACHE_FILE_NAME))
}

/// Downloads the version manifest text. Returns `None` when the network
/// fails (so the caller can fall back to the cached copy).
async fn download_manifest_text() -> Option<String> {
    // Offline mode never touches the network: callers fall back to the cache.
    if crate::http::is_offline() {
        return None;
    }
    http_get_text(VERSION_MANIFEST_URL).await
}

/// Plain HTTP GET helper shared by the meta modules: returns the response
/// body, or `None` when the request fails or the server says no.
pub(crate) async fn http_get_text(url: &str) -> Option<String> {
    // Offline mode never touches the network: callers fall back to whatever
    // they saved earlier, so a launch cannot hang waiting for a timeout.
    if crate::http::is_offline() {
        return None;
    }
    let client = match crate::http::builder().build() {
        Ok(client) => client,
        Err(error) => {
            tracing::warn!("could not create the HTTP client: {error}");
            return None;
        }
    };

    let response = match client.get(url).send().await {
        Ok(response) => response,
        Err(error) => {
            // Callers fall back to the cached copy, so this is not fatal.
            tracing::debug!("GET {url} failed: {error}");
            return None;
        }
    };
    if !response.status().is_success() {
        tracing::warn!("GET {url} failed with HTTP {}", response.status());
        return None;
    }
    match response.text().await {
        Ok(text) => Some(text),
        Err(error) => {
            tracing::warn!("could not read the answer of GET {url}: {error}");
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // A trimmed copy of the real manifest shape. The complianceLevel field
    // is intentionally not stored, proving that unknown fields are ignored.
    const SAMPLE_MANIFEST: &str = r#"{
        "latest": { "release": "1.21.4", "snapshot": "25w05a" },
        "versions": [
            {
                "id": "25w05a",
                "type": "snapshot",
                "url": "https://piston-meta.mojang.com/v1/packages/aaa/25w05a.json",
                "time": "2025-01-29T12:00:00+00:00",
                "releaseTime": "2025-01-29T12:00:00+00:00",
                "sha1": "6e0f7e8f",
                "complianceLevel": 1
            },
            {
                "id": "1.21.4",
                "type": "release",
                "url": "https://piston-meta.mojang.com/v1/packages/bbb/1.21.4.json",
                "time": "2024-12-03T13:44:22+00:00",
                "releaseTime": "2024-12-03T13:44:22+00:00",
                "someFutureField": true
            }
        ]
    }"#;

    #[test]
    fn parses_sample_manifest() {
        let manifest = parse_manifest(SAMPLE_MANIFEST).expect("sample should parse");

        assert_eq!(manifest.latest.release.as_deref(), Some("1.21.4"));
        assert_eq!(manifest.latest.snapshot.as_deref(), Some("25w05a"));

        assert_eq!(manifest.versions.len(), 2);
        let snapshot = &manifest.versions[0];
        assert_eq!(snapshot.id, "25w05a");
        assert_eq!(snapshot.version_type, "snapshot");
        assert_eq!(snapshot.release_time, "2025-01-29T12:00:00+00:00");
        assert_eq!(snapshot.sha1.as_deref(), Some("6e0f7e8f"));

        let release = &manifest.versions[1];
        assert_eq!(release.id, "1.21.4");
        assert_eq!(release.version_type, "release");
        assert_eq!(
            release.url,
            "https://piston-meta.mojang.com/v1/packages/bbb/1.21.4.json"
        );
    }

    #[test]
    fn failed_refreshes_wait_before_retrying() {
        let now = Instant::now();
        let mut last_attempt = None;

        assert!(refresh_attempt_allowed(&mut last_attempt, now));
        assert!(!refresh_attempt_allowed(
            &mut last_attempt,
            now + Duration::from_secs(10)
        ));
        assert!(refresh_attempt_allowed(
            &mut last_attempt,
            now + REFRESH_RETRY_DELAY + Duration::from_secs(1)
        ));
    }

    #[test]
    fn cache_freshness_uses_the_file_age() {
        let now = SystemTime::now();
        assert!(manifest_cache_is_fresh(now - Duration::from_secs(60), now));
        assert!(!manifest_cache_is_fresh(
            now - CACHE_TTL - Duration::from_secs(1),
            now
        ));
    }

    #[test]
    fn invalid_json_gives_readability_error() {
        let err = parse_manifest("{ not json").expect_err("should fail");
        assert!(err.to_string().starts_with("Invalid JSON: "));
    }

    #[test]
    fn missing_field_reports_which_one() {
        // `url` is required; its absence must fail instead of panicking.
        let json = r#"{ "latest": {}, "versions": [
            { "id": "1.0", "type": "release", "time": "t", "releaseTime": "t" } ] }"#;
        let err = parse_manifest(json).expect_err("missing url should fail");
        assert!(err.to_string().contains("url"));
    }

    #[tokio::test]
    async fn manifest_in_offline_mode_uses_the_cache_without_network() {
        let _settings = crate::http::lock_settings_for_test().await;
        let cached = parse_manifest(SAMPLE_MANIFEST).expect("sample parses");
        // Stale on purpose: normally this would start a background refresh.
        store_memory_manifest(cached.clone(), false);
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });

        let (manifest, fresh) = fetch_version_manifest_with_freshness()
            .await
            .expect("the cached manifest should be used offline");
        assert_eq!(manifest, cached);
        assert!(!fresh);

        // The single network entry point returns nothing without asking the
        // network, so offline mode never waits for a timeout.
        assert!(download_manifest_text().await.is_none());

        // Do not leave the fake manifest in the shared memory cache.
        *memory_cache()
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
    }
}
