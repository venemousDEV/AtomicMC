//! Mod loader support: Fabric and Quilt (Forge and NeoForge come later).
//!
//! Both loaders publish a "profile" JSON that looks like a small version
//! JSON: a different main class, extra libraries and extra launch
//! arguments. The launcher fetches that profile for the chosen Minecraft
//! version, merges it over the vanilla version JSON with
//! [`merge_versions`], and from then on treats the result like any vanilla
//! version — the installer and launch builder need no special cases.
//!
//! Meta APIs (both formats verified against the live services, see tests):
//! - Fabric: `https://meta.fabricmc.net/v2/versions/loader/<mc>`
//!   and `.../versions/loader/<mc>/<loader>/profile/json`
//! - Quilt:  `https://meta.quiltmc.org/v3/versions/loader/<mc>`
//!   and `.../versions/loader/<mc>/<loader>/profile/json`
//!
//! Integrity note: Fabric's profile lists a SHA-1 per library, so those are
//! verified by the download engine. Quilt's lists none — those jars are
//! stored on their maven paths and never re-downloaded once present (see
//! `install::install_libraries`), which is the same trust level as old
//! Mojang version metadata that shipped no hashes.

use std::sync::OnceLock;
use std::time::Duration;

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::instance::Loader;
use crate::meta::version::{Arguments, Library, Version};

/// Fabric's loader metadata server.
const FABRIC_META: &str = "https://meta.fabricmc.net/v2";
/// Quilt's loader metadata server.
const QUILT_META: &str = "https://meta.quiltmc.org/v3";

/// How long a loader version list stays fresh.
const LIST_CACHE_TTL: Duration = Duration::from_secs(10 * 60);
/// Loader profiles for released versions do not change, so they stay longer.
const PROFILE_CACHE_TTL: Duration = Duration::from_secs(24 * 60 * 60);

/// Cached loader version lists.
fn list_cache() -> &'static crate::cache::TtlCache<String, Vec<String>> {
    static CACHE: OnceLock<crate::cache::TtlCache<String, Vec<String>>> = OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(LIST_CACHE_TTL, 128))
}

/// Cached loader profiles.
fn profile_cache() -> &'static crate::cache::TtlCache<String, LoaderProfile> {
    static CACHE: OnceLock<crate::cache::TtlCache<String, LoaderProfile>> = OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(PROFILE_CACHE_TTL, 128))
}

/// One entry of a loader version list. Fabric (v2) and Quilt (v3) both nest
/// the version string inside a `loader` object, so one model serves both.
#[derive(Debug, Deserialize)]
struct LoaderListEntry {
    loader: LoaderListVersion,
}

/// The `loader` object inside a list entry; only the version is needed.
#[derive(Debug, Deserialize)]
struct LoaderListVersion {
    version: String,
}

/// The profile JSON of one loader version (both APIs share this shape).
/// Fields the launch flow never uses (id, releaseTime, ...) are ignored by
/// serde.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoaderProfile {
    /// The class the loader launches instead of vanilla's, e.g.
    /// `net.fabricmc.loader.impl.launch.knot.KnotClient`.
    pub main_class: String,
    /// Extra game/JVM arguments of the loader (may be absent).
    #[serde(default)]
    pub arguments: Option<Arguments>,
    /// Extra libraries the loader needs, in classpath order.
    #[serde(default)]
    pub libraries: Vec<Library>,
}

/// The loader versions available for `mc_version`, newest first.
pub async fn list_versions(loader: Loader, mc_version: &str) -> Result<Vec<String>, AppError> {
    if loader == Loader::None {
        return Err(AppError::message("Vanilla has no loader versions"));
    }
    let mc_version = safe_segment(mc_version)?;
    let cache_key = format!("{}:{mc_version}", loader.as_str());
    if let Some(cached) = list_cache().get(&cache_key) {
        return Ok(cached);
    }

    let url = match loader {
        Loader::None => return Err(AppError::message("Vanilla has no loader versions")),
        Loader::Fabric => format!("{FABRIC_META}/versions/loader/{mc_version}"),
        Loader::Quilt => format!("{QUILT_META}/versions/loader/{mc_version}"),
    };
    let text = http_get_text(&url).await?;
    let entries: Vec<LoaderListEntry> = serde_json::from_str(&text)?;
    let versions: Vec<String> = entries
        .into_iter()
        .map(|entry| entry.loader.version)
        .collect();
    list_cache().insert(cache_key, versions.clone());
    Ok(versions)
}

/// Fetches the profile JSON of one loader version.
///
/// A profile that was downloaded once is also saved in `meta/loaders/`, so
/// an installed Fabric or Quilt instance starts again without the internet
/// (and offline mode never waits for a timeout).
pub async fn fetch_profile(
    loader: Loader,
    mc_version: &str,
    loader_version: &str,
) -> Result<LoaderProfile, AppError> {
    if loader == Loader::None {
        return Err(AppError::message("Vanilla has no loader profile"));
    }
    let mc_version = safe_segment(mc_version)?;
    let loader_version = safe_segment(loader_version)?;
    let cache_key = format!("{}:{mc_version}:{loader_version}", loader.as_str());
    if let Some(cached) = profile_cache().get(&cache_key) {
        return Ok(cached);
    }

    let url = match loader {
        Loader::None => return Err(AppError::message("Vanilla has no loader profile")),
        Loader::Fabric => {
            format!("{FABRIC_META}/versions/loader/{mc_version}/{loader_version}/profile/json")
        }
        Loader::Quilt => {
            format!("{QUILT_META}/versions/loader/{mc_version}/{loader_version}/profile/json")
        }
    };
    let cache_file = profile_cache_file(loader, &mc_version, &loader_version)?;
    let profile =
        fetch_profile_from(loader, &mc_version, &loader_version, &url, &cache_file).await?;
    profile_cache().insert(cache_key, profile.clone());
    Ok(profile)
}

/// The file a loader profile is saved in inside `meta/loaders/`. The name
/// is made from already-checked ids, so it cannot leave that folder.
fn profile_cache_file(
    loader: Loader,
    mc_version: &str,
    loader_version: &str,
) -> Result<PathBuf, AppError> {
    Ok(crate::paths::meta_dir()?.join("loaders").join(format!(
        "{}-{mc_version}-{loader_version}.json",
        loader.as_str()
    )))
}

/// Does the work of [`fetch_profile`]: returns the saved copy when offline
/// or when the metadata server cannot be reached, and saves every freshly
/// downloaded profile to disk. Split out so tests can use a temporary file
/// and a fake URL instead of the real servers.
async fn fetch_profile_from(
    loader: Loader,
    mc_version: &str,
    loader_version: &str,
    url: &str,
    cache_file: &Path,
) -> Result<LoaderProfile, AppError> {
    // Offline mode never touches the network: only the saved copy counts.
    if crate::http::is_offline() {
        return read_cached_profile(cache_file).await.ok_or_else(|| {
            AppError::message(format!(
                "Offline mode is on: the {} profile {mc_version} ({loader_version}) \
                 has not been downloaded yet",
                loader.as_str()
            ))
        });
    }

    match http_get_text(url).await {
        Ok(text) => {
            let profile: LoaderProfile = serde_json::from_str(&text)?;
            write_cached_profile(cache_file, &text).await;
            Ok(profile)
        }
        // The server may be down while the rest of the internet works: a
        // profile saved by an earlier launch is still good to start with.
        Err(error) => match read_cached_profile(cache_file).await {
            Some(profile) => {
                tracing::warn!(
                    "could not refresh the {} profile ({error}); using the saved copy",
                    loader.as_str()
                );
                Ok(profile)
            }
            None => Err(error),
        },
    }
}

/// Reads a saved loader profile, or `None` when it is missing or damaged.
async fn read_cached_profile(cache_file: &Path) -> Option<LoaderProfile> {
    let text = tokio::fs::read_to_string(cache_file).await.ok()?;
    match serde_json::from_str(&text) {
        Ok(profile) => Some(profile),
        Err(error) => {
            tracing::warn!(
                "could not read the saved loader profile {}: {error}",
                cache_file.display()
            );
            None
        }
    }
}

/// Saves the downloaded profile text for later offline launches. A cache
/// that cannot be written only logs a warning; the launch still goes on.
async fn write_cached_profile(cache_file: &Path, text: &str) {
    if let Some(folder) = cache_file.parent()
        && let Err(error) = tokio::fs::create_dir_all(folder).await
    {
        tracing::warn!("could not create the loader profile cache folder: {error}");
        return;
    }
    if let Err(error) = tokio::fs::write(cache_file, text).await {
        tracing::warn!("could not save the loader profile: {error}");
    }
}

/// Merges a loader profile over the vanilla version JSON: the loader's main
/// class, arguments and libraries are added; everything vanilla (client
/// jar, assets, required Java) stays. Pure function, so it is unit-testable.
pub fn merge_versions(vanilla: &Version, profile: &LoaderProfile) -> Version {
    let mut merged = vanilla.clone();
    merged.main_class = profile.main_class.clone();

    // The loader's extra arguments run *after* vanilla's (Fabric adds one
    // JVM flag, Quilt usually adds none).
    if let Some(profile_args) = &profile.arguments {
        let args = merged.arguments.get_or_insert_with(Arguments::default);
        args.game.extend(profile_args.game.iter().cloned());
        args.jvm.extend(profile_args.jvm.iter().cloned());
    }

    // Loader libraries come last: the classpath lists every library in
    // order and then the client jar, so the loader jars sit right before
    // the game jar — where Fabric's and Quilt's installers put them too.
    merged.libraries.extend(profile.libraries.iter().cloned());
    merged
}

/// A path segment for a meta API URL. These values come from the frontend
/// or `instance.json`, so make sure they cannot change the URL's shape.
fn safe_segment(text: &str) -> Result<&str, AppError> {
    let ok =
        !text.is_empty() && !text.contains("..") && !text.contains(['/', '\\', '?', '#', ' ', '%']);
    if ok {
        Ok(text)
    } else {
        Err(AppError::message(format!(
            "'{text}' is not a valid version name"
        )))
    }
}

/// GETs a URL and returns its body as text, with a readable error when the
/// server fails or answers with an error status.
async fn http_get_text(url: &str) -> Result<String, AppError> {
    let client = crate::http::builder().build()?;
    let response = client.get(url).send().await.map_err(|error| {
        AppError::message(format!(
            "could not reach the loader metadata server: {error}"
        ))
    })?;
    if !response.status().is_success() {
        return Err(AppError::message(format!(
            "the loader metadata server answered {} for {url}",
            response.status()
        )));
    }
    Ok(response.text().await?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::meta::version::{ArgumentEntry, AssetIndexInfo, ClientDownloads, DownloadInfo};

    /// A minimal vanilla version to merge profiles onto.
    fn vanilla() -> Version {
        Version {
            id: "1.21.4".to_string(),
            r#type: Some("release".to_string()),
            main_class: "net.minecraft.client.main.Main".to_string(),
            asset_index: AssetIndexInfo {
                id: "19".to_string(),
                url: "https://piston-meta.mojang.com/19.json".to_string(),
                sha1: None,
                size: None,
                total_size: None,
            },
            assets: "19".to_string(),
            downloads: ClientDownloads {
                client: DownloadInfo {
                    url: "https://piston-data.mojang.com/client.jar".to_string(),
                    sha1: "abc".to_string(),
                    size: None,
                    path: None,
                },
            },
            java_version: None,
            libraries: vec![Library {
                name: "com.mojang:vanilla-lib:1.0".to_string(),
                downloads: None,
                url: Some("https://libraries.minecraft.net/".to_string()),
                sha1: None,
                rules: vec![],
                natives: None,
                extract: None,
            }],
            minecraft_arguments: None,
            arguments: None,
        }
    }

    /// A Fabric profile copied from the real API (trimmed to the fields the
    /// launcher uses — serde ignores the rest).
    fn fabric_profile() -> LoaderProfile {
        let json = r#"{
            "id": "fabric-loader-0.16.14-1.21.4",
            "inheritsFrom": "1.21.4",
            "mainClass": "net.fabricmc.loader.impl.launch.knot.KnotClient",
            "arguments": {
                "game": [],
                "jvm": ["-DFabricMcEmu= net.minecraft.client.main.Main "]
            },
            "libraries": [
                { "name": "net.fabricmc:fabric-loader:0.16.14",
                  "url": "https://maven.fabricmc.net/" },
                { "name": "net.fabricmc:intermediary:1.21.4",
                  "url": "https://maven.fabricmc.net/" }
            ]
        }"#;
        serde_json::from_str(json).expect("the real profile shape should parse")
    }

    /// A Quilt profile copied from the real API (no jvm arguments).
    fn quilt_profile() -> LoaderProfile {
        let json = r#"{
            "id": "quilt-loader-0.26.0-beta.4-1.21.4",
            "inheritsFrom": "1.21.4",
            "mainClass": "org.quiltmc.loader.impl.launch.knot.KnotClient",
            "arguments": { "game": [] },
            "libraries": [
                { "name": "org.quiltmc:quilt-loader:0.26.0-beta.4",
                  "url": "https://maven.quiltmc.org/repository/release/" },
                { "name": "net.fabricmc:intermediary:1.21.4",
                  "url": "https://maven.fabricmc.net/" }
            ]
        }"#;
        serde_json::from_str(json).expect("the real profile shape should parse")
    }

    #[test]
    fn fabric_profile_merges_over_vanilla() {
        let merged = merge_versions(&vanilla(), &fabric_profile());

        // Main class replaced, everything vanilla kept.
        assert_eq!(
            merged.main_class,
            "net.fabricmc.loader.impl.launch.knot.KnotClient"
        );
        assert_eq!(merged.id, "1.21.4");
        assert_eq!(merged.assets, "19");
        assert_eq!(merged.libraries.len(), 3);
        // Vanilla libraries first, loader libraries after (classpath order).
        assert_eq!(merged.libraries[0].name, "com.mojang:vanilla-lib:1.0");
        assert_eq!(merged.libraries[2].name, "net.fabricmc:intermediary:1.21.4");

        // Vanilla had no arguments block; the profile's creates it, and the
        // JVM list carries Fabric's emulation flag.
        let arguments = merged.arguments.as_ref().expect("arguments created");
        assert!(arguments.game.is_empty());
        assert_eq!(arguments.jvm.len(), 1);
        assert_eq!(
            merged.jvm_arguments(),
            vec!["-DFabricMcEmu= net.minecraft.client.main.Main ".to_string()]
        );
        assert!(merged.game_arguments().is_empty());
    }

    #[test]
    fn quilt_profile_appends_to_existing_vanilla_arguments() {
        // Give vanilla an arguments block and check the merge *appends*
        // instead of replacing it.
        let mut base = vanilla();
        base.arguments = Some(Arguments {
            game: vec!["--vanilla-flag".to_string()]
                .into_iter()
                .map(ArgumentEntry::Simple)
                .collect(),
            jvm: vec!["-Dvanilla=1".to_string()]
                .into_iter()
                .map(ArgumentEntry::Simple)
                .collect(),
        });

        let merged = merge_versions(&base, &quilt_profile());
        assert_eq!(
            merged.main_class,
            "org.quiltmc.loader.impl.launch.knot.KnotClient"
        );
        assert_eq!(merged.game_arguments(), vec!["--vanilla-flag"]);
        assert_eq!(merged.jvm_arguments(), vec!["-Dvanilla=1"]);
        assert_eq!(merged.libraries.len(), 3);
    }

    #[test]
    fn loader_version_lists_parse_from_both_apis() {
        // Fabric v2 shape (verified live).
        let fabric = r#"[{"loader":{"separator":".","build":1,
            "maven":"net.fabricmc:fabric-loader:0.20.1","version":"0.20.1",
            "stable":true}}]"#;
        let entries: Vec<LoaderListEntry> =
            serde_json::from_str(fabric).expect("fabric list shape should parse");
        assert_eq!(entries[0].loader.version, "0.20.1");

        // Quilt v3 shape (verified live).
        let quilt = r#"[{"loader":{"maven":"org.quiltmc:quilt-loader:0.20.0-beta.9",
            "version":"0.20.0-beta.9","build":9,"separator":".",
            "file_size":1550096,"hashes":{"sha1":"x"}}}]"#;
        let entries: Vec<LoaderListEntry> =
            serde_json::from_str(quilt).expect("quilt list shape should parse");
        assert_eq!(entries[0].loader.version, "0.20.0-beta.9");
    }

    #[test]
    fn unsafe_url_segments_are_refused() {
        assert!(safe_segment("1.21.4").is_ok());
        assert!(safe_segment("0.20.0-beta.9").is_ok());
        for bad in ["", "..", "a/b", "a\\b", "a b", "a%b", "a?b"] {
            assert!(safe_segment(bad).is_err(), "'{bad}' must be refused");
        }
    }

    /// A minimal profile in the shape Fabric and Quilt both return.
    const SAMPLE_PROFILE: &str = r#"{
        "id": "fabric-loader-0.16.0-1.21.4",
        "mainClass": "net.fabricmc.loader.impl.launch.knot.KnotClient",
        "libraries": []
    }"#;

    #[tokio::test]
    async fn offline_mode_uses_the_saved_loader_profile_without_the_network() {
        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });
        let dir = tempfile::tempdir().expect("temp dir");
        let cache_file = dir.path().join("loaders").join("fabric-1.21.4-0.16.0.json");
        write_cached_profile(&cache_file, SAMPLE_PROFILE).await;

        // The URL is nonsense on purpose: any request would fail loudly.
        let profile = fetch_profile_from(
            Loader::Fabric,
            "1.21.4",
            "0.16.0",
            "not a web address",
            &cache_file,
        )
        .await
        .expect("the saved profile should be used offline");
        assert!(profile.main_class.contains("fabricmc"));
        assert!(profile.libraries.is_empty());
    }

    #[tokio::test]
    async fn offline_mode_without_a_saved_loader_profile_says_so() {
        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });
        let dir = tempfile::tempdir().expect("temp dir");
        let cache_file = dir.path().join("loaders").join("fabric-1.21.4-0.16.0.json");

        let error = fetch_profile_from(
            Loader::Fabric,
            "1.21.4",
            "0.16.0",
            "not a web address",
            &cache_file,
        )
        .await
        .expect_err("nothing is saved yet, so offline mode must fail");
        let message = error.to_string();
        assert!(message.contains("Offline mode"), "{message}");
        assert!(message.contains("not been downloaded yet"), "{message}");
    }

    #[tokio::test]
    async fn unreachable_loader_server_falls_back_to_the_saved_profile() {
        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig::default());
        let dir = tempfile::tempdir().expect("temp dir");
        let cache_file = dir.path().join("loaders").join("fabric-1.21.4-0.16.0.json");
        write_cached_profile(&cache_file, SAMPLE_PROFILE).await;

        // An invalid URL fails at once, like an unreachable server would.
        let profile = fetch_profile_from(
            Loader::Fabric,
            "1.21.4",
            "0.16.0",
            "not a web address",
            &cache_file,
        )
        .await
        .expect("the saved profile should cover a failed refresh");
        assert!(profile.main_class.contains("fabricmc"));
    }

    /// Fetches the real Fabric profile for 1.21.4 from meta.fabricmc.net and
    /// checks the merge produces a Fabric launch. Marked `#[ignore]` because
    /// it needs the network; run manually with
    /// `cargo test fabric_real_profile -- --ignored`.
    #[tokio::test]
    #[ignore = "needs the network; run manually with -- --ignored"]
    async fn fabric_real_profile_merges() {
        let versions = list_versions(Loader::Fabric, "1.21.4")
            .await
            .expect("the fabric version list should load");
        assert!(!versions.is_empty(), "fabric lists loader versions");

        let newest = &versions[0];
        let profile = fetch_profile(Loader::Fabric, "1.21.4", newest)
            .await
            .expect("the fabric profile should load");
        assert!(profile.main_class.contains("fabricmc"));
        assert!(!profile.libraries.is_empty());

        let merged = merge_versions(&vanilla(), &profile);
        assert!(merged.main_class.contains("fabricmc"));
        // Intermediary mappings must be on the classpath for Fabric.
        assert!(
            merged
                .libraries
                .iter()
                .any(|library| library.name.starts_with("net.fabricmc:intermediary:"))
        );
    }
}
