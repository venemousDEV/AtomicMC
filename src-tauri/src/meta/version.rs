//! Models for one Minecraft version JSON ("the `url` file from the
//! manifest"). This file describes everything needed to run a version:
//! where the game jar is, its main class, assets, required Java, libraries,
//! and the launch arguments.
//!
//! Two argument formats must both work (AGENTS.md):
//! - old versions (< 1.13): `minecraftArguments`, one space-joined string;
//! - new versions (>= 1.13): `arguments` = `{ game: [...], jvm: [...] }`,
//!   where entries can carry conditional `rules`.

use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};

use super::{manifest, rule};

/// One downloadable file: url, expected hash and size.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadInfo {
    /// Download URL.
    pub url: String,
    /// Expected SHA-1 (checked while downloading later).
    pub sha1: String,
    /// Expected size in bytes, if the server listed it.
    #[serde(default)]
    pub size: Option<i64>,
    /// Path relative to the save folder (libraries only).
    #[serde(default)]
    pub path: Option<String>,
}

/// The client jar download plus jar/mapping extras, under `downloads`.
/// We only model `client` — the pieces the client launcher needs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientDownloads {
    /// Where to download the runnable client jar.
    pub client: DownloadInfo,
}

/// Where the asset index lives (`assetIndex` block).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetIndexInfo {
    /// Asset index name ("legacy", "1.8", "5", ...).
    pub id: String,
    /// Download URL of the asset index JSON.
    pub url: String,
    /// Expected SHA-1 of the index, if listed.
    #[serde(default)]
    pub sha1: Option<String>,
    /// Bytes the index file itself takes, if listed.
    #[serde(default)]
    pub size: Option<i64>,
    /// Total download size of all assets, if listed.
    #[serde(default)]
    pub total_size: Option<i64>,
}

/// Which Java runtime the version needs (`javaVersion` block).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaVersion {
    /// Runtime component name, e.g. "jre-legacy" or "java-runtime-delta".
    pub component: String,
    /// Required major version (8, 17, 21, ...).
    pub major_version: i32,
}

/// `downloads.artifact` of a library.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactDownloads {
    /// The plain jar (the one that goes on the classpath).
    #[serde(default)]
    pub artifact: Option<DownloadInfo>,
    /// Native jars keyed by classifier, e.g. "natives-windows".
    #[serde(default)]
    pub classifiers: std::collections::BTreeMap<String, DownloadInfo>,
}

/// How a jar may be unpacked (`extract` block).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractInfo {
    /// Paths to skip while extracting, e.g. "META-INF/".
    #[serde(default)]
    pub exclude: Vec<String>,
}

/// One library entry in `libraries`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    /// Maven coordinate, e.g. "org.lwjgl.lwjgl:lwjgl:2.9.4".
    pub name: String,
    /// Download URLs (missing on very old versions that only had `name`).
    #[serde(default)]
    pub downloads: Option<ArtifactDownloads>,
    /// Maven repo base URL, if provided by Forge-style servers.
    #[serde(default)]
    pub url: Option<String>,
    /// SHA-1 of the plain jar when the metadata lists it at the top level
    /// (Fabric's meta profiles do; Mojang puts it inside `downloads`).
    #[serde(default)]
    pub sha1: Option<String>,
    /// Conditional rules; empty means "always applies".
    #[serde(default)]
    pub rules: Vec<rule::Rule>,
    /// Native classifier per OS to extract, e.g. windows -> "natives-windows".
    #[serde(default)]
    pub natives: Option<std::collections::BTreeMap<String, String>>,
    /// Extraction settings if this library must be unpacked.
    #[serde(default)]
    pub extract: Option<ExtractInfo>,
}

/// The value of a conditional argument entry: one string or a list of them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ArgValue {
    /// A single argument piece, e.g. "--demo".
    Single(String),
    /// Several pieces that belong together, e.g. `["--width", "..."]`.
    Many(Vec<String>),
}

impl ArgValue {
    /// Converts the value into its argument pieces, in order.
    fn pieces(&self) -> Vec<String> {
        match self {
            ArgValue::Single(text) => vec![text.clone()],
            ArgValue::Many(list) => list.clone(),
        }
    }
}

/// One entry in `arguments.game` or `arguments.jvm`. Elements are either a
/// plain string or an object `{ rules, value }` (Mojang mixes both; we use
/// an untagged serde enum to accept whatever shape appears).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ArgumentEntry {
    /// Plain unconditional piece.
    Simple(String),
    /// Piece with an `os`/features condition.
    Conditional(ConditionalArgument),
}

/// A conditional `arguments` entry: `{ rules, value }`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConditionalArgument {
    /// Condition for when this entry applies.
    #[serde(default)]
    pub rules: Vec<rule::Rule>,
    /// The argument(s) it injects when the rules pass.
    pub value: ArgValue,
}

/// The modern `arguments` block: `{ game: [...], jvm: [...] }`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Arguments {
    /// Client program arguments.
    #[serde(default)]
    pub game: Vec<ArgumentEntry>,
    /// JVM arguments.
    #[serde(default)]
    pub jvm: Vec<ArgumentEntry>,
}

/// The whole per-version JSON document.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    /// Same id as in the manifest (e.g. "1.8.9").
    pub id: String,
    /// Version type as Mojang writes it: "release", "snapshot",
    /// "old_beta", ... Used for the `${version_type}` launch argument.
    #[serde(rename = "type", default)]
    pub r#type: Option<String>,
    /// The class to run, e.g. "net.minecraft.client.main.Main".
    pub main_class: String,
    /// Asset index details (which "assets" folder set to download).
    pub asset_index: AssetIndexInfo,
    /// Name of the assets version itself (e.g. "1.8", "19").
    pub assets: String,
    /// Where the client jar lives.
    pub downloads: ClientDownloads,
    /// Required Java runtime, absent on very old versions.
    #[serde(default)]
    pub java_version: Option<JavaVersion>,
    /// All libraries shipped with this version.
    #[serde(default)]
    pub libraries: Vec<Library>,
    /// OLD format: one flat string of game arguments.
    #[serde(rename = "minecraftArguments", default)]
    pub minecraft_arguments: Option<String>,
    /// NEW format: conditional game and jvm argument lists.
    #[serde(default)]
    pub arguments: Option<Arguments>,
}

/// Parses a version JSON document from text. Pure function, easy to test.
pub fn parse_version_json(text: &str) -> Result<Version, crate::error::AppError> {
    Ok(serde_json::from_str(text)?)
}

/// Fetches and parses the per-version JSON for one version id.
///
/// The manifest's SHA-1 tells us whether a cached JSON file is current.
/// Mojang has republished some version ids, so a changed hash invalidates
/// the cached file. The old file is kept only as an offline fallback.
pub async fn fetch_version_by_id(version_id: &str) -> Result<Version, crate::error::AppError> {
    if !is_safe_version_id(version_id) {
        return Err(crate::error::AppError::message(format!(
            "'{version_id}' is not a valid Minecraft version id"
        )));
    }

    let (mut fetched, manifest_is_fresh) =
        manifest::fetch_version_manifest_with_freshness().await?;
    let mut entry = fetched
        .versions
        .iter()
        .find(|version| version.id == version_id)
        .cloned();

    // A stale manifest may not contain a newly published version. Refresh
    // once before reporting that the id does not exist.
    if entry.is_none() && !manifest_is_fresh {
        let (refreshed, refresh_succeeded) =
            manifest::refresh_version_manifest_with_status().await?;
        if refresh_succeeded {
            fetched = refreshed;
            entry = fetched
                .versions
                .iter()
                .find(|version| version.id == version_id)
                .cloned();
        } else if crate::http::is_offline() {
            // Offline mode: the list on disk does not know this version and
            // nothing can be fetched, so say plainly what is wrong.
            return Err(crate::error::AppError::message(format!(
                "Offline mode is on: version '{version_id}' is not in the saved \
                 Minecraft version list"
            )));
        } else {
            return Err(crate::error::AppError::message(format!(
                "The cached Minecraft version list is stale and Mojang could not be reached, \
                 so version '{version_id}' cannot be checked (connect to the internet once)"
            )));
        }
    }

    let entry = entry.ok_or_else(|| {
        crate::error::AppError::message(format!(
            "Version '{version_id}' was not found in the Mojang version list"
        ))
    })?;
    let expected_sha1 = entry.sha1.as_deref();
    let cache_key = version_id.to_string();

    if let Some(cached) = memory_cache().get(&cache_key)
        && cached_version_is_current(&cached, expected_sha1)
    {
        return Ok(cached.version);
    }
    memory_cache().remove(&cache_key);

    let cache_file = version_cache_file(version_id)?;
    let cached_fallback = read_cached_version(&cache_file, version_id).await;
    if let Some(cached) = &cached_fallback
        && cached_version_is_current(cached, expected_sha1)
    {
        memory_cache().insert(cache_key, cached.clone());
        return Ok(cached.version.clone());
    }

    if let Some(text) = manifest::http_get_text(&entry.url).await {
        let downloaded_sha1 = sha1_hex(text.as_bytes());
        if let Some(expected) = expected_sha1
            && !downloaded_sha1.eq_ignore_ascii_case(expected)
        {
            return Err(crate::error::AppError::message(format!(
                "SHA-1 mismatch for version '{version_id}': expected {expected}, got {downloaded_sha1}"
            )));
        }

        let version = parse_version_json(&text)?;
        // The folder for this version may not exist yet (it is normally
        // created by the install), so it is created here.
        if let Some(folder) = cache_file.parent()
            && let Err(err) = tokio::fs::create_dir_all(folder).await
        {
            tracing::warn!("could not create the version cache folder: {err}");
        }
        if let Err(err) = tokio::fs::write(&cache_file, &text).await {
            tracing::warn!("could not cache version JSON: {err}");
        }
        memory_cache().insert(
            cache_key,
            CachedVersion {
                version: version.clone(),
                sha1: Some(downloaded_sha1),
            },
        );
        tracing::debug!("downloaded version JSON for {version_id}");
        return Ok(version);
    }

    if let Some(cached) = cached_fallback {
        tracing::warn!("Mojang could not be reached; using the older cached JSON for {version_id}");
        return Ok(cached.version);
    }

    if crate::http::is_offline() {
        return Err(crate::error::AppError::message(format!(
            "Offline mode is on: version '{version_id}' has not been downloaded yet"
        )));
    }
    Err(crate::error::AppError::message(format!(
        "Could not reach Mojang and no cached JSON exists yet \
         for version '{version_id}' (connect to the internet once)"
    )))
}

/// One version JSON in the session cache, together with its file hash.
#[derive(Debug, Clone)]
struct CachedVersion {
    version: Version,
    sha1: Option<String>,
}

/// Whether a cached version still matches the hash in the current manifest.
fn cached_version_is_current(cached: &CachedVersion, expected_sha1: Option<&str>) -> bool {
    match expected_sha1 {
        None => true,
        Some(expected) => cached
            .sha1
            .as_deref()
            .is_some_and(|actual| actual.eq_ignore_ascii_case(expected)),
    }
}

/// Reads and parses the disk cache. The hash is kept even when the manifest
/// hash differs, so this copy can still be used if Mojang is offline.
async fn read_cached_version(
    cache_file: &std::path::Path,
    version_id: &str,
) -> Option<CachedVersion> {
    let bytes = match tokio::fs::read(cache_file).await {
        Ok(bytes) => bytes,
        Err(error) => {
            tracing::debug!("could not read the cached JSON for {version_id}: {error}");
            return None;
        }
    };
    let sha1 = sha1_hex(&bytes);
    let text = match String::from_utf8(bytes) {
        Ok(text) => text,
        Err(_) => {
            tracing::warn!("the cached JSON for {version_id} is not valid UTF-8");
            return None;
        }
    };
    match parse_version_json(&text) {
        Ok(version) => Some(CachedVersion {
            version,
            sha1: Some(sha1),
        }),
        Err(error) => {
            tracing::warn!("could not parse the cached JSON for {version_id}: {error}");
            None
        }
    }
}

/// Returns the lowercase SHA-1 of some bytes.
fn sha1_hex(bytes: &[u8]) -> String {
    Sha1::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// The version JSON cache used during this app session.
fn memory_cache() -> &'static crate::cache::TtlCache<String, CachedVersion> {
    static CACHE: OnceLock<crate::cache::TtlCache<String, CachedVersion>> = OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(Duration::from_secs(24 * 60 * 60), 32))
}

/// Whether a version id is a plain folder name and cannot escape the cache.
fn is_safe_version_id(version_id: &str) -> bool {
    !version_id.is_empty() && !version_id.contains("..") && !version_id.contains(['/', '\\', ':'])
}

/// Cache path: `versions/<id>/<id>.json`.
fn version_cache_file(version_id: &str) -> Result<std::path::PathBuf, crate::error::AppError> {
    if !is_safe_version_id(version_id) {
        return Err(crate::error::AppError::message(format!(
            "'{version_id}' is not a valid Minecraft version id"
        )));
    }
    Ok(crate::paths::versions_dir()?
        .join(version_id)
        .join(format!("{version_id}.json")))
}

impl Version {
    /// Libraries active on the current OS/arch, in manifest order.
    pub fn active_libraries(&self) -> Vec<&Library> {
        self.libraries
            .iter()
            .filter(|library| rule::evaluate_rules(&library.rules))
            .collect()
    }

    /// Game arguments for the current environment, flattened: conditional
    /// entries whose rules pass contribute their pieces. Old versions fall
    /// back to splitting `minecraftArguments`.
    pub fn game_arguments(&self) -> Vec<String> {
        if let Some(arguments) = &self.arguments {
            return flatten(&arguments.game);
        }
        // Old format: split the single string on spaces.
        self.minecraft_arguments
            .as_deref()
            .unwrap_or("")
            .split_whitespace()
            .map(str::to_owned)
            .collect()
    }

    /// JVM arguments for the current environment, flattened the same way
    /// (empty for old versions; their JVM args live in the launcher, not
    /// the version JSON).
    pub fn jvm_arguments(&self) -> Vec<String> {
        match &self.arguments {
            Some(arguments) => flatten(&arguments.jvm),
            None => Vec::new(),
        }
    }
}

/// Applies rule evaluation to every conditional entry and flattens to strings.
fn flatten(entries: &[ArgumentEntry]) -> Vec<String> {
    let mut flat = Vec::new();
    for entry in entries {
        match entry {
            ArgumentEntry::Simple(piece) => flat.push(piece.clone()),
            ArgumentEntry::Conditional(conditional) => {
                if rule::evaluate_rules(&conditional.rules) {
                    flat.extend(conditional.value.pieces());
                }
            }
        }
    }
    flat
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Reads a fixture file saved from Mojang for real, exact JSON.
    fn fixture(name: &str) -> String {
        std::fs::read_to_string(format!(
            concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/{}.json"),
            name
        ))
        .expect("fixture file should also exist")
    }

    #[test]
    fn parses_1_8_9_old_format() {
        let version = parse_version_json(&fixture("1.8.9")).expect("1.8.9 should parse");

        assert_eq!(version.id, "1.8.9");
        assert_eq!(version.main_class, "net.minecraft.client.main.Main");
        assert_eq!(version.assets, "1.8");
        assert_eq!(version.asset_index.id, "1.8");

        // downloads.client
        let client = &version.downloads.client;
        assert_eq!(client.sha1, "3870888a6c3d349d3771a3e9d16c9bf5e076b908");

        // Old format present, new format absent.
        let old = version
            .minecraft_arguments
            .as_deref()
            .expect("1.8.9 uses the old format");
        assert!(old.contains("--username ${auth_player_name}"));
        assert!(version.arguments.is_none());
        assert_eq!(version.game_arguments()[0], "--username");

        // javaVersion (present since Mojang backfilled it).
        let java = version
            .java_version
            .as_ref()
            .expect("1.8.9 has a javaVersion");
        assert_eq!(java.major_version, 8);

        // 37 libraries; on Windows only the 3 osx-only lwjgl 2.9.2 libs
        // drop out, so 34 stay active.
        assert_eq!(version.libraries.len(), 37);
        let active = version.active_libraries();
        assert_eq!(active.len(), 34);
        let names: Vec<&str> = active.iter().map(|l| l.name.as_str()).collect();
        assert!(names.iter().any(|n| n.contains("lwjgl:2.9.4-nightly")));
        assert!(names.iter().all(|n| !n.contains("2.9.2-nightly-20140822")));
    }

    #[test]
    fn parses_1_21_4_new_format() {
        let version = parse_version_json(&fixture("1.21.4")).expect("1.21.4 should parse");

        assert_eq!(version.id, "1.21.4");
        assert_eq!(version.main_class, "net.minecraft.client.main.Main");
        assert_eq!(version.assets, "19");
        assert_eq!(version.asset_index.id, "19");
        assert_eq!(
            version.downloads.client.sha1,
            "a7e5a6024bfd3cd614625aa05629adf760020304"
        );

        // New format only: no old string.
        assert!(version.minecraft_arguments.is_none());
        let arguments = version.arguments.as_ref().expect("1.21.4 has arguments");
        assert!(!arguments.game.is_empty());
        assert!(!arguments.jvm.is_empty());

        let java = version.java_version.as_ref().expect("1.21.4 needs Java 21");
        assert_eq!(java.major_version, 21);

        // The windows-only JVM switch applies, the osx-only one doesn't.
        let jvm = version.jvm_arguments();
        assert!(
            jvm.iter()
                .any(|piece| piece.starts_with("-XX:HeapDumpPath"))
        );
        assert!(!jvm.iter().any(|piece| piece == "-XstartOnFirstThread"));

        // Feature-gated game arguments (demo, custom resolution) never apply
        // while we don't implement features, but every plain piece stays.
        let game = version.game_arguments();
        assert!(game.contains(&"--username".to_string()));
        assert!(game.contains(&"${auth_player_name}".to_string()));
        assert!(!game.iter().any(|piece| piece == "--demo"));
        assert!(!game.iter().any(|piece| piece == "--width"));

        // Libraries native to other OSes are filtered out on Windows.
        let active = version.active_libraries();
        let names: Vec<&str> = active.iter().map(|l| l.name.as_str()).collect();
        assert!(names.iter().any(|n| n.contains("natives-windows")));
        assert!(
            names
                .iter()
                .all(|n| !n.contains("natives-linux") && !n.contains("natives-macos"))
        );
    }

    #[test]
    fn parses_extract_and_natives_details() {
        let version = parse_version_json(&fixture("1.8.9")).expect("1.8.9 should parse");

        // lwjgl-platform carries natives + an extraction exclusion list.
        let lwjgl_platform = version
            .libraries
            .iter()
            .find(|library| library.name.contains("lwjgl-platform"))
            .expect("lwjgl-platform should be listed");

        let natives = lwjgl_platform
            .natives
            .as_ref()
            .expect("lwjgl-platform has natives");
        assert_eq!(
            natives.get("windows").map(String::as_str),
            Some("natives-windows")
        );

        let extract = lwjgl_platform
            .extract
            .as_ref()
            .expect("lwjgl-platform has extract settings");
        assert_eq!(extract.exclude, vec!["META-INF/"]);

        let classifiers = &lwjgl_platform
            .downloads
            .as_ref()
            .expect("lwjgl-platform has downloads")
            .classifiers;
        let natives_windows = classifiers
            .get("natives-windows")
            .expect("windows natives classifier exists");
        assert_eq!(
            natives_windows.sha1,
            "b84d5102b9dbfabfeb5e43c7e2828d98a7fc80e0"
        );
    }

    #[test]
    fn a_republished_version_invalidates_the_old_cached_hash() {
        let cached = CachedVersion {
            version: parse_version_json(&fixture("1.21.4")).expect("fixture should parse"),
            sha1: Some("old-hash".to_string()),
        };

        assert!(!cached_version_is_current(&cached, Some("new-hash")));
        assert!(cached_version_is_current(&cached, Some("old-hash")));
        assert!(cached_version_is_current(&cached, None));
    }

    #[test]
    fn computes_the_sha1_used_by_the_version_manifest() {
        assert_eq!(sha1_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
    }

    #[test]
    fn version_ids_cannot_escape_the_cache_folder() {
        assert!(is_safe_version_id("1.21.4"));
        assert!(is_safe_version_id("25w05a"));
        for bad in ["", "..", "../escape", "a/b", "a\\b", "C:version"] {
            assert!(!is_safe_version_id(bad), "'{bad}' must be refused");
        }
    }

    #[test]
    fn missing_required_field_fails_cleanly() {
        // No mainClass -> must error, not panic. (assetIndex gets valid
        // contents so it is not the one that fails.)
        let bad = r#"{ "id": "x.y",
            "assetIndex": { "id": "a", "url": "u" },
            "assets": "1",
            "downloads": { "client": { "url": "u", "sha1": "s" } },
            "libraries": [] }"#;
        let error = parse_version_json(bad).expect_err("should fail");
        assert!(error.to_string().contains("mainClass"));
    }

    #[test]
    fn conditional_arguments_flatten_in_order() {
        // Hand-written mini document mixing simple and conditional entries.
        let json = r#"{
            "id": "t", "mainClass": "Main",
            "assetIndex": { "id": "a", "url": "u" }, "assets": "a",
            "downloads": { "client": { "url": "u", "sha1": "s" } },
            "libraries": [],
            "arguments": {
                "game": [
                    "--base",
                    { "rules": [{ "action": "allow", "os": { "name": "windows" } }],
                      "value": "--win" },
                    { "rules": [{ "action": "allow", "os": { "name": "osx" } }],
                      "value": "--mac" },
                    { "rules": [{ "action": "allow", "features": { "x": true } }],
                      "value": ["--skipped", "flag"] }
                ]
            }
        }"#;
        let version = parse_version_json(json).expect("mini document should parse");
        let game = version.game_arguments();
        assert_eq!(game, vec!["--base", "--win"]);
        // The JVM block may be absent inside an existing arguments object.
        assert!(version.jvm_arguments().is_empty());
    }
}
