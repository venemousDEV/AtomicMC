//! The Mojang version manifest (`version_manifest_v2.json`).
//!
//! The manifest is the entry point for installing Minecraft: it lists every
//! release and snapshot along with the URL of each version's detailed JSON.
//! It is downloaded at most once per call and cached in the `meta` folder so
//! the launcher still works offline.

use serde::{Deserialize, Serialize};

use crate::{error::AppError, paths};

/// Mojang's published URL of the version manifest (see AGENTS.md).
const VERSION_MANIFEST_URL: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

/// File name the manifest is cached as inside the `meta` folder.
const CACHE_FILE_NAME: &str = "version_manifest_v2.json";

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

/// Returns the version manifest: fresh from Mojang when online, otherwise
/// the copy cached in the meta folder.
pub async fn fetch_version_manifest() -> Result<VersionManifest, AppError> {
    // Try the network first; errors are logged and swallowed so the cached
    // copy can still be used.
    if let Some(text) = download_manifest_text().await {
        if let Err(err) = cache_manifest_text(&text).await {
            tracing::warn!("could not cache version manifest: {err}");
        }
        tracing::debug!("downloaded version manifest from Mojang");
        return Ok(parse_manifest(&text)?);
    }

    // Network failed — fall back to the cached copy.
    tracing::info!("Mojang unreachable; using cached version manifest");
    let cached = tokio::fs::read_to_string(cache_file()?)
        .await
        .map_err(|_| {
            AppError::message(
                "Could not reach Mojang and no cached version manifest \
                 exists yet (connect to the internet once)",
            )
        })?;
    Ok(parse_manifest(&cached)?)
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
    http_get_text(VERSION_MANIFEST_URL).await
}

/// Plain HTTP GET helper shared by the meta modules: returns the response
/// body, or `None` when the request fails or the server says no.
pub(crate) async fn http_get_text(url: &str) -> Option<String> {
    let client = match reqwest::Client::builder()
        .user_agent(concat!("AtomicMC/", env!("CARGO_PKG_VERSION")))
        .build()
    {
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

    // A trimmed copy of the real manifest shape, including two fields Mojang
    // sends that we do not store (sha1, complianceLevel) to prove that
    // unknown fields are ignored.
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

        let release = &manifest.versions[1];
        assert_eq!(release.id, "1.21.4");
        assert_eq!(release.version_type, "release");
        assert_eq!(
            release.url,
            "https://piston-meta.mojang.com/v1/packages/bbb/1.21.4.json"
        );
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
}
