//! Pack file models and pure parsers.
//!
//! Two formats come in, one goes out:
//!
//! - **Modrinth `.mrpack`**: a zip with a `modrinth.index.json` describing
//!   the Minecraft version, the loader and every file to download (Modrinth
//!   pack format v1). Structs here keep Modrinth's own field names
//!   (`camelCase` in this format) so the JSON round-trips.
//! - **Prism/MultiMC instance zip**: `mmc-pack.json` lists "components"
//!   (the Minecraft version and the loader), `instance.cfg` has the display
//!   name, and the game files live in `minecraft/` (Prism) or `.minecraft/`
//!   (MultiMC).
//!
//! Everything in this module is pure (no network, no disk) so it can be
//! tested without any files.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::instance::Loader;

/// Trims a string into `None` when it is blank.
fn non_empty(text: &str) -> Option<String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

// ---------------------------------------------------------------------------
// Modrinth pack format (both import and export)
// ---------------------------------------------------------------------------

/// `modrinth.index.json` inside an imported `.mrpack`.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModrinthIndex {
    /// Pack format version; pack format v1 is what every current pack uses.
    #[serde(default)]
    pub format_version: i32,
    /// Which game the pack is for; "minecraft" is expected.
    #[serde(default)]
    pub game: String,
    /// The pack's own version string (not the Minecraft version).
    #[serde(default)]
    pub version_id: Option<String>,
    /// The pack's display name.
    #[serde(default)]
    pub project_name: Option<String>,
    /// Every file to download into the game directory.
    #[serde(default)]
    pub files: Vec<ModrinthPackFile>,
    /// Version pins: `"minecraft"`, `"fabric-loader"`, `"quilt-loader"`, ...
    #[serde(default)]
    pub dependencies: BTreeMap<String, String>,
}

/// One downloadable file of an imported Modrinth pack.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModrinthPackFile {
    /// Path relative to the game directory, e.g. "mods/fabric-api.jar".
    pub path: String,
    /// Hashes to verify the download against ("sha1", "sha512").
    #[serde(default)]
    pub hashes: BTreeMap<String, String>,
    /// Mirror URLs; the first one is used.
    #[serde(default)]
    pub downloads: Vec<String>,
    /// Expected file size in bytes, when the pack says it.
    #[serde(default)]
    pub file_size: Option<u64>,
}

/// Loader keys the Modrinth pack format uses in its `dependencies` map.
const FABRIC_LOADER_KEY: &str = "fabric-loader";
const QUILT_LOADER_KEY: &str = "quilt-loader";

/// Maps a Modrinth pack's `dependencies` to our loader (plus its version).
/// The `minecraft` entry is handled separately; any *other* loader key means
/// a loader we cannot install yet and is a readable error.
pub fn loader_from_dependencies(
    dependencies: &BTreeMap<String, String>,
) -> Result<(Loader, Option<String>), AppError> {
    let mut loader = Loader::None;
    let mut loader_version = None;
    for (key, version) in dependencies {
        match key.as_str() {
            // Handled by the caller (it becomes the instance's mc_version).
            "minecraft" => {}
            FABRIC_LOADER_KEY | QUILT_LOADER_KEY => {
                let parsed = if key == FABRIC_LOADER_KEY {
                    Loader::Fabric
                } else {
                    Loader::Quilt
                };
                if loader != Loader::None && loader != parsed {
                    return Err(AppError::message(
                        "This pack lists two mod loaders, but AtomicMC can only install one",
                    ));
                }
                loader = parsed;
                loader_version = non_empty(version);
            }
            other => {
                return Err(AppError::message(format!(
                    "This pack needs the '{other}' mod loader, which AtomicMC does not support yet (only Fabric and Quilt)"
                )));
            }
        }
    }
    Ok((loader, loader_version))
}

// ---------------------------------------------------------------------------
// Prism / MultiMC instance zips
// ---------------------------------------------------------------------------

/// `mmc-pack.json` inside a Prism/MultiMC instance zip.
#[derive(Debug, Clone, Deserialize)]
pub struct MmcPack {
    /// The "components" the instance is made of (game, loader, LWJGL, ...).
    #[serde(default)]
    pub components: Vec<MmcComponent>,
}

/// One component of a Prism/MultiMC instance.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MmcComponent {
    /// Component id, e.g. "net.minecraft" or "net.fabricmc.fabric-loader".
    pub uid: String,
    /// The pinned version; often an empty string when the launcher was
    /// supposed to resolve it.
    #[serde(default)]
    pub version: Option<String>,
    /// Prism writes the version it actually resolved here.
    #[serde(default)]
    pub cached_version: Option<String>,
}

impl MmcComponent {
    /// The component's version, preferring the explicit pin over the
    /// resolved one, ignoring blank values.
    fn resolved_version(&self) -> Option<String> {
        self.version
            .as_deref()
            .and_then(non_empty)
            .or_else(|| self.cached_version.as_deref().and_then(non_empty))
    }
}

/// Finds the Minecraft version a Prism/MultiMC instance uses.
pub fn minecraft_version_from_components(components: &[MmcComponent]) -> Result<String, AppError> {
    components
        .iter()
        .find(|component| component.uid == "net.minecraft")
        .and_then(MmcComponent::resolved_version)
        .ok_or_else(|| {
            AppError::message("The instance zip does not say which Minecraft version it uses")
        })
}

/// Maps a Prism/MultiMC component list to our loader (plus its version).
/// Components we do not know (LWJGL, Java, ...) are ignored; a loader we
/// cannot install is a readable error.
pub fn loader_from_components(
    components: &[MmcComponent],
) -> Result<(Loader, Option<String>), AppError> {
    let mut loader = Loader::None;
    let mut loader_version = None;
    for component in components {
        match component.uid.as_str() {
            // Handled by the caller (it becomes the instance's mc_version).
            "net.minecraft" => {}
            "net.fabricmc.fabric-loader" | "org.quiltmc.quilt-loader" => {
                let parsed = if component.uid == "net.fabricmc.fabric-loader" {
                    Loader::Fabric
                } else {
                    Loader::Quilt
                };
                if loader != Loader::None && loader != parsed {
                    return Err(AppError::message(
                        "This instance lists two mod loaders, but AtomicMC can only install one",
                    ));
                }
                loader = parsed;
                loader_version = component.resolved_version();
            }
            "net.minecraftforge" | "net.neoforged" | "net.neoforged.neoforge" => {
                return Err(AppError::message(
                    "This instance uses Forge/NeoForge, which AtomicMC does not support yet (only Fabric and Quilt)",
                ));
            }
            // LWJGL, Java, etc.: managed by the launcher itself.
            _ => {}
        }
    }
    Ok((loader, loader_version))
}

/// Reads the instance display name from Prism's `instance.cfg`
/// (`key=value` lines; we only need `name=`). `None` when absent.
pub fn name_from_instance_cfg(text: &str) -> Option<String> {
    text.lines().find_map(|line| {
        let line = line.trim();
        let value = line.strip_prefix("name=")?;
        non_empty(value)
    })
}

// ---------------------------------------------------------------------------
// Export side (a `.mrpack` this launcher writes)
// ---------------------------------------------------------------------------

/// The index written into exported `.mrpack` files (Modrinth pack format v1).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModrinthPackIndex {
    /// Always 1: the only pack format version that exists today.
    pub format_version: u32,
    /// Which game the pack is for.
    pub game: String,
    /// The pack's own version string.
    pub version_id: String,
    /// The pack's display name.
    pub project_name: String,
    /// Files Modrinth knows: the pack downloads them from Modrinth's CDN.
    pub files: Vec<ModrinthPackEntry>,
    /// Version pins (`minecraft` plus the loader when one is used).
    pub dependencies: BTreeMap<String, String>,
}

/// One downloadable file entry of an exported index.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModrinthPackEntry {
    /// Path relative to the game directory, using forward slashes.
    pub path: String,
    /// The file's hashes, verified by every importing launcher.
    pub hashes: ModrinthPackHashes,
    /// Which side of the game needs the file; omitted when "both sides"
    /// (the format's default) is right.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub env: Option<BTreeMap<String, String>>,
    /// Download URLs; every importer takes the first one.
    pub downloads: Vec<String>,
    /// File size in bytes.
    pub file_size: u64,
}

/// The hashes an exported index entry carries.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ModrinthPackHashes {
    pub sha1: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sha512: Option<String>,
}

/// The `env` block for one project type: which side of the game needs it.
/// Mods are needed on both sides (the format's default, so no block);
/// resource packs and shaders only matter to the client; plugins and
/// datapacks only matter to the server.
pub fn env_for_project_type(kind: &str) -> Option<BTreeMap<String, String>> {
    let mut env = BTreeMap::new();
    match kind {
        "resourcepack" | "shader" => {
            env.insert("client", "required");
            env.insert("server", "unsupported");
        }
        "plugin" | "datapack" => {
            env.insert("client", "unsupported");
            env.insert("server", "required");
        }
        // Mods (and anything unknown): needed on both sides = the default.
        _ => return None,
    }
    Some(
        env.into_iter()
            .map(|(key, value)| (key.to_string(), value.to_string()))
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_INDEX: &str = r#"{
        "formatVersion": 1,
        "game": "minecraft",
        "versionId": "1.0.0",
        "projectName": "Cool Pack",
        "files": [
            {
                "path": "mods/fabric-api.jar",
                "hashes": { "sha1": "abc123", "sha512": "def456" },
                "env": { "client": "required", "server": "required" },
                "downloads": ["https://cdn.modrinth.com/fabric-api.jar"],
                "fileSize": 12345
            }
        ],
        "dependencies": { "minecraft": "1.21.4", "fabric-loader": "0.16.14" }
    }"#;

    #[test]
    fn modrinth_index_parses() {
        let index: ModrinthIndex =
            serde_json::from_str(SAMPLE_INDEX).expect("the sample index should parse");
        assert_eq!(index.format_version, 1);
        assert_eq!(index.project_name.as_deref(), Some("Cool Pack"));
        assert_eq!(index.files.len(), 1);
        assert_eq!(index.files[0].path, "mods/fabric-api.jar");
        assert_eq!(
            index.files[0].hashes.get("sha1").map(String::as_str),
            Some("abc123")
        );
        assert_eq!(
            index.dependencies.get("minecraft").map(String::as_str),
            Some("1.21.4")
        );
    }

    #[test]
    fn modrinth_index_with_only_required_fields_parses() {
        // Older packs may leave projectName/versionId out entirely.
        let index: ModrinthIndex = serde_json::from_str(
            r#"{"formatVersion": 1, "files": [], "dependencies": {"minecraft": "1.20.1"}}"#,
        )
        .expect("a minimal index should parse");
        assert_eq!(index.project_name, None);
        assert_eq!(index.version_id, None);
        assert!(index.files.is_empty());
    }

    #[test]
    fn dependencies_map_to_loaders() {
        let mut dependencies = BTreeMap::new();
        dependencies.insert("minecraft".to_string(), "1.21.4".to_string());
        dependencies.insert("fabric-loader".to_string(), "0.16.14".to_string());
        let (loader, version) =
            loader_from_dependencies(&dependencies).expect("fabric pack should map");
        assert_eq!(loader, Loader::Fabric);
        assert_eq!(version.as_deref(), Some("0.16.14"));
    }

    #[test]
    fn quilt_and_loaderless_dependencies_map() {
        let mut quilt = BTreeMap::new();
        quilt.insert("minecraft".to_string(), "1.21.4".to_string());
        quilt.insert("quilt-loader".to_string(), "0.26.0".to_string());
        let (loader, version) = loader_from_dependencies(&quilt).expect("quilt pack should map");
        assert_eq!(loader, Loader::Quilt);
        assert_eq!(version.as_deref(), Some("0.26.0"));

        // A vanilla-only pack has no loader entry at all.
        let mut vanilla = BTreeMap::new();
        vanilla.insert("minecraft".to_string(), "1.21.4".to_string());
        let (loader, version) =
            loader_from_dependencies(&vanilla).expect("vanilla pack should map");
        assert_eq!(loader, Loader::None);
        assert_eq!(version, None);
    }

    #[test]
    fn unsupported_loaders_are_readable_errors() {
        let mut forge = BTreeMap::new();
        forge.insert("minecraft".to_string(), "1.20.1".to_string());
        forge.insert("forge".to_string(), "47.2.0".to_string());
        let error = loader_from_dependencies(&forge).expect_err("forge must be refused");
        assert!(error.to_string().contains("does not support yet"));
    }

    #[test]
    fn two_loaders_in_one_pack_are_refused() {
        let mut both = BTreeMap::new();
        both.insert("minecraft".to_string(), "1.21.4".to_string());
        both.insert("fabric-loader".to_string(), "0.16.14".to_string());
        both.insert("quilt-loader".to_string(), "0.26.0".to_string());
        assert!(loader_from_dependencies(&both).is_err());
    }

    #[test]
    fn mmc_components_map_to_loader_and_game_version() {
        let components = vec![
            MmcComponent {
                uid: "org.lwjgl3".to_string(),
                version: Some("3.2.2".to_string()),
                cached_version: None,
            },
            MmcComponent {
                uid: "net.minecraft".to_string(),
                version: Some("1.20.1".to_string()),
                cached_version: None,
            },
            MmcComponent {
                uid: "net.fabricmc.fabric-loader".to_string(),
                version: Some("0.16.9".to_string()),
                cached_version: None,
            },
        ];
        let mc_version =
            minecraft_version_from_components(&components).expect("minecraft component");
        assert_eq!(mc_version, "1.20.1");
        let (loader, version) = loader_from_components(&components).expect("fabric component");
        assert_eq!(loader, Loader::Fabric);
        assert_eq!(version.as_deref(), Some("0.16.9"));
    }

    #[test]
    fn mmc_falls_back_to_cached_version_and_ignores_other_components() {
        let components = vec![
            MmcComponent {
                uid: "net.minecraft".to_string(),
                version: Some(String::new()),
                cached_version: Some("1.21.4".to_string()),
            },
            MmcComponent {
                uid: "org.quiltmc.quilt-loader".to_string(),
                version: None,
                cached_version: Some("0.26.4".to_string()),
            },
        ];
        assert_eq!(
            minecraft_version_from_components(&components)
                .expect("cached minecraft version is used"),
            "1.21.4"
        );
        let (loader, version) = loader_from_components(&components).expect("quilt component");
        assert_eq!(loader, Loader::Quilt);
        assert_eq!(version.as_deref(), Some("0.26.4"));
    }

    #[test]
    fn mmc_forge_is_a_readable_error() {
        let components = vec![MmcComponent {
            uid: "net.minecraftforge".to_string(),
            version: Some("47.2.0".to_string()),
            cached_version: None,
        }];
        let error = loader_from_components(&components).expect_err("forge must be refused");
        assert!(error.to_string().contains("does not support yet"));
    }

    #[test]
    fn mmc_without_minecraft_version_is_an_error() {
        let components = vec![MmcComponent {
            uid: "org.lwjgl3".to_string(),
            version: Some("3.2.2".to_string()),
            cached_version: None,
        }];
        assert!(minecraft_version_from_components(&components).is_err());
    }

    #[test]
    fn instance_cfg_gives_the_name() {
        let cfg = "InstanceType=OneSix\nname=Fabulously Optimized\niconKey=defaulticon\n";
        assert_eq!(
            name_from_instance_cfg(cfg).as_deref(),
            Some("Fabulously Optimized")
        );
        // Blank values and missing lines both mean "no name".
        assert_eq!(name_from_instance_cfg("name=  \n"), None);
        assert_eq!(name_from_instance_cfg("InstanceType=OneSix\n"), None);
    }

    #[test]
    fn export_index_round_trips_through_modrinth_names() {
        let index = ModrinthPackIndex {
            format_version: 1,
            game: "minecraft".to_string(),
            version_id: "1.0.0".to_string(),
            project_name: "Cool Pack".to_string(),
            files: vec![ModrinthPackEntry {
                path: "mods/fabric-api.jar".to_string(),
                hashes: ModrinthPackHashes {
                    sha1: "abc123".to_string(),
                    sha512: None,
                },
                env: env_for_project_type("mod"),
                downloads: vec!["https://cdn.modrinth.com/fabric-api.jar".to_string()],
                file_size: 12345,
            }],
            dependencies: BTreeMap::from([
                ("minecraft".to_string(), "1.21.4".to_string()),
                ("fabric-loader".to_string(), "0.16.14".to_string()),
            ]),
        };
        let json = serde_json::to_string(&index).expect("index should serialize");
        assert!(
            json.contains("\"formatVersion\":1"),
            "camelCase keys: {json}"
        );
        assert!(
            json.contains("\"fileSize\":12345"),
            "camelCase keys: {json}"
        );
        // Mods carry no env block (both sides need them = the default).
        assert!(!json.contains("\"env\""), "mods should omit env: {json}");
        // It parses back as a Modrinth pack index (same format).
        let parsed: ModrinthIndex = serde_json::from_str(&json).expect("round trip");
        assert_eq!(parsed.project_name.as_deref(), Some("Cool Pack"));
    }

    #[test]
    fn env_blocks_per_project_type() {
        // Resource packs and shaders are client-only; plugins/datapacks
        // server-only; mods omit the block entirely.
        let client = env_for_project_type("resourcepack").expect("client env");
        assert_eq!(client.get("client").map(String::as_str), Some("required"));
        assert_eq!(
            client.get("server").map(String::as_str),
            Some("unsupported")
        );
        let server = env_for_project_type("plugin").expect("server env");
        assert_eq!(
            server.get("client").map(String::as_str),
            Some("unsupported")
        );
        assert_eq!(env_for_project_type("mod"), None);
    }
}
