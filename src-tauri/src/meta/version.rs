//! Models for one Minecraft version JSON ("the `url` file from the
//! manifest"). This file describes everything needed to run a version:
//! where the game jar is, its main class, assets, required Java, libraries,
//! and the launch arguments.
//!
//! Two argument formats must both work (AGENTS.md):
//! - old versions (< 1.13): `minecraftArguments`, one space-joined string;
//! - new versions (>= 1.13): `arguments` = `{ game: [...], jvm: [...] }`,
//!   where entries can carry conditional `rules`.

use serde::{Deserialize, Serialize};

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

/// Fetches and parses the per-version JSON for one version id:
/// manifest -> entry URL -> download -> parse, with a cached copy in the
/// `versions` folder as offline fallback.
pub async fn fetch_version_by_id(version_id: &str) -> Result<Version, crate::error::AppError> {
    let fetched = manifest::fetch_version_manifest().await?;
    let entry = fetched
        .versions
        .iter()
        .find(|version| version.id == version_id)
        .ok_or_else(|| {
            crate::error::AppError::message(format!(
                "Version '{version_id}' was not found in the Mojang version list"
            ))
        })?;

    let cache_file = version_cache_file(version_id)?;

    if let Some(text) = manifest::http_get_text(&entry.url).await {
        // Newest data always wins; refresh the cache and return it.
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
        tracing::debug!("downloaded version JSON for {version_id}");
        return Ok(parse_version_json(&text)?);
    }

    // Network failed - serve the cached copy from the last successful run.
    tracing::info!("network unreachable; using cached version JSON for {version_id}");
    let cached = tokio::fs::read_to_string(&cache_file).await.map_err(|_| {
        crate::error::AppError::message(format!(
            "Could not reach Mojang and no cached JSON exists yet \
                 for version '{version_id}' (connect to the internet once)"
        ))
    })?;
    Ok(parse_version_json(&cached)?)
}

/// Cache path: `versions/<id>/<id>.json`, freshly created per call.
fn version_cache_file(version_id: &str) -> Result<std::path::PathBuf, crate::error::AppError> {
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
