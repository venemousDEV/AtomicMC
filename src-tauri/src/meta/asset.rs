//! The Mojang asset index: the JSON that maps every resource file name
//! ("music/menu/menu1.ogg", ...) to its SHA-1 hash and size. Every version
//! JSON names one through its `assetIndex` block; the launcher downloads it
//! into `assets/indexes/<id>.json` and then fetches each object into the
//! shared `assets/objects/` folder.
//!
//! Very old versions (back to alpha) list extra flags on the index:
//! `virtual: true` means older launchers kept the files unpacked in a real
//! folder, `map_to_resources: true` means the game expects them in a
//! `<gamedir>/resources` folder. The install phase materializes those in
//! `assets/virtual/<id>/`; the launch phase copies from there.

use serde::{Deserialize, Serialize};

use crate::error::AppError;

/// One object inside an asset index: hash and size of one resource file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetObject {
    /// SHA-1 of the content, lowercase hex.
    pub hash: String,
    /// Size in bytes; some very old indexes omit it.
    #[serde(default)]
    pub size: u64,
}

/// The whole asset index document.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetIndex {
    /// Resource name ("music/menu/menu1.ogg") → content info.
    #[serde(default)]
    pub objects: std::collections::BTreeMap<String, AssetObject>,
    /// `true` = old launchers kept these files unpacked in a normal folder.
    #[serde(default, rename = "virtual")]
    pub r#virtual: bool,
    /// `true` = the game reads these files from `<gamedir>/resources`,
    /// so a copy must be placed there at launch.
    #[serde(default, rename = "map_to_resources", alias = "mapToResources")]
    pub map_to_resources: bool,
}

/// Parses an asset index from JSON text. Pure function, easy to test.
pub fn parse_asset_index(text: &str) -> Result<AssetIndex, AppError> {
    Ok(serde_json::from_str(text)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_objects_and_modern_spellings() {
        let index = parse_asset_index(
            r#"{
                "objects": {
                    "music/menu/menu1.ogg": {
                        "hash": "85e5da9d20b8237310e79f04e4fc8f9f1a2e2ef4",
                        "size": 326040
                    },
                    "sounds/dig/sand1.ogg": {
                        "hash": "a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1"
                    }
                },
                "virtual": false,
                "mapToResources": false
            }"#,
        )
        .expect("modern index should parse");

        assert_eq!(index.objects.len(), 2);
        let menu = &index.objects["music/menu/menu1.ogg"];
        assert_eq!(menu.size, 326040);
        // A missing size means 0, not a parse error.
        assert_eq!(index.objects["sounds/dig/sand1.ogg"].size, 0);
        assert!(!index.r#virtual);
        assert!(!index.map_to_resources);
    }

    #[test]
    fn parses_legacy_flags_and_both_kebab_cases() {
        // Real legacy indexes use "map_to_resources"; some use
        // "mapToResources". Both spellings must work.
        for spelling in ["map_to_resources", "mapToResources"] {
            let index = parse_asset_index(&format!(
                r#"{{ "objects": {{}}, "virtual": true, "{spelling}": true }}"#
            ))
            .expect("legacy index should parse");
            assert!(index.r#virtual, "virtual flag should parse");
            assert!(index.map_to_resources, "{spelling} flag should parse");
        }

        // Flags are optional: absent means false.
        let index = parse_asset_index(r#"{ "objects": {} }"#).expect("minimal index should parse");
        assert!(!index.r#virtual);
        assert!(!index.map_to_resources);
    }

    #[test]
    fn invalid_json_fails_cleanly() {
        let error = parse_asset_index("{ not json").expect_err("should fail");
        assert!(error.to_string().starts_with("Invalid JSON: "));
    }
}
