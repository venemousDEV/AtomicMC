//! Applying a skin to an offline account.
//!
//! The vanilla game shows a default skin for offline accounts, so before an
//! offline account with a skin assigned launches, a small resource pack named
//! "AtomicMC Skin" is written into the instance's `resourcepacks/` folder. It
//! overrides every default skin texture found in that version's client jar
//! and is enabled through `options.txt`. With no skin assigned (or for
//! signed-in accounts, whose skin comes from their account server) the pack is
//! removed and disabled again.
//!
//! `skin_assignments.json` in the launcher root maps an account UUID to a
//! skin id from the local library.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{BufReader, Cursor, Read, Write};
use std::path::Path;

use crate::error::AppError;
use crate::extras::packs;

/// File name of the resource pack written into `resourcepacks/`.
pub(crate) const PACK_FILE: &str = "AtomicMC Skin.zip";

/// Folder inside the game jar that holds the entity textures.
const ENTITY_TEXTURES: &str = "assets/minecraft/textures/entity/";

/// File names (without `.png`) of the default skins the vanilla game uses for
/// players. Every one of these found in the jar is overridden by the skin.
const DEFAULT_SKIN_NAMES: [&str; 9] = [
    "steve", "alex", "ari", "efe", "kai", "makena", "noor", "sunny", "zuri",
];

/// Description written into `pack.mcmeta`.
const PACK_DESCRIPTION: &str = "Skin for offline accounts (AtomicMC)";

/// Same message the skin library uses for a file that is not a PNG.
const NOT_A_PNG: &str = "That file is not a PNG image";

/// `skin_assignments.json`: account UUID -> skin id.
pub type Assignments = BTreeMap<String, String>;

/// Stores (or, with `None`, clears) the skin one account uses.
pub async fn assign(
    file: &Path,
    account_uuid: &str,
    skin_id: Option<&str>,
) -> Result<(), AppError> {
    let account_uuid = account_uuid.trim();
    if account_uuid.is_empty() {
        return Err(AppError::message("An account is needed to assign a skin"));
    }
    let mut assignments = load_assignments(file).await?;
    match skin_id.map(str::trim).filter(|id| !id.is_empty()) {
        Some(id) => {
            assignments.insert(account_uuid.to_string(), id.to_string());
        }
        None => {
            assignments.remove(account_uuid);
        }
    }
    write_assignments(file, &assignments).await
}

/// The skin id assigned to one account, if any.
pub async fn assigned(file: &Path, account_uuid: &str) -> Result<Option<String>, AppError> {
    Ok(load_assignments(file)
        .await?
        .get(account_uuid.trim())
        .cloned())
}

/// Every assignment (account UUID -> skin id), for the Skins screen.
pub async fn assignments(file: &Path) -> Result<Assignments, AppError> {
    load_assignments(file).await
}

/// Clears every account that was using `skin_id`, after that skin is deleted.
pub async fn forget_skin(file: &Path, skin_id: &str) -> Result<(), AppError> {
    let mut assignments = load_assignments(file).await?;
    let before = assignments.len();
    assignments.retain(|_, assigned_id| assigned_id != skin_id);
    if assignments.len() == before {
        // Nothing pointed at this skin; leave the file (or its absence) alone.
        return Ok(());
    }
    write_assignments(file, &assignments).await
}

/// Writes the AtomicMC Skin resource pack for `client_jar` into `game_dir`'s
/// `resourcepacks/` folder and enables it in `options.txt`.
pub async fn write_skin_pack(
    game_dir: &Path,
    client_jar: &Path,
    skin_png: &[u8],
) -> Result<(), AppError> {
    if skin_png.len() < 8 || skin_png[..8] != [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A] {
        return Err(AppError::message(NOT_A_PNG));
    }

    // The jar is read on this thread: it is already on disk and only the
    // texture entries are copied.
    let jar = File::open(client_jar).map_err(|error| {
        AppError::message(format!(
            "Could not open the game jar to find the default skin textures: {error}"
        ))
    })?;
    let mut archive = zip::ZipArchive::new(BufReader::new(jar)).map_err(|error| {
        AppError::message(format!(
            "Could not read the game jar to find the default skin textures: {error}"
        ))
    })?;

    let format = pack_format(&mut archive);
    let mut overrides: Vec<String> = Vec::new();
    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|error| AppError::message(format!("Could not read the game jar: {error}")))?;
        if !entry.is_file() {
            continue;
        }
        let name = entry.name().to_string();
        if is_default_skin_texture(&name) && !overrides.contains(&name) {
            overrides.push(name);
        }
    }
    if overrides.is_empty() {
        return Err(AppError::message(
            "This Minecraft version has no default skin textures to override",
        ));
    }

    // Build the pack in memory, then write it through a temporary file so a
    // failure never leaves a half-written pack behind.
    let mut cursor = Cursor::new(Vec::new());
    {
        let mut writer = zip::ZipWriter::new(&mut cursor);
        let options = zip::write::SimpleFileOptions::default();
        // `pack_format` is what versions before the minor number read.
        // 1.21.9+ and 26.x read `min_format` / `max_format` instead and drop
        // an enabled pack whose range does not include their own format; the
        // pack is rebuilt for every launch, so it targets exactly this game
        // version. Older versions ignore the two extra fields.
        let meta = serde_json::json!({
            "pack": {
                "pack_format": format.whole(),
                "min_format": format.ranged(),
                "max_format": format.ranged(),
                "description": PACK_DESCRIPTION,
            }
        });
        write_zip_entry(&mut writer, "pack.mcmeta", meta.to_string().as_bytes(), options)?;
        // Every default skin texture found in the jar is replaced by the skin.
        for name in &overrides {
            write_zip_entry(&mut writer, name, skin_png, options)?;
        }
        writer
            .finish()
            .map_err(|error| AppError::message(format!("Could not build the skin pack: {error}")))?;
    }

    let packs_dir = game_dir.join("resourcepacks");
    tokio::fs::create_dir_all(&packs_dir).await?;
    let dest = packs_dir.join(PACK_FILE);
    let temp = packs_dir.join(format!("{PACK_FILE}.tmp"));
    tokio::fs::write(&temp, cursor.into_inner()).await?;
    tokio::fs::rename(&temp, &dest).await?;

    packs::set_resource_pack_in_game_dir(game_dir, PACK_FILE, true).await?;
    tracing::info!(
        "wrote the offline skin pack with {} overridden texture(s)",
        overrides.len()
    );
    Ok(())
}

/// Removes the AtomicMC Skin resource pack and disables it in `options.txt`.
pub async fn remove_skin_pack(game_dir: &Path) -> Result<(), AppError> {
    let dest = game_dir.join("resourcepacks").join(PACK_FILE);
    match tokio::fs::remove_file(&dest).await {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(AppError::Io(error)),
    }
    packs::set_resource_pack_in_game_dir(game_dir, PACK_FILE, false).await
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async fn load_assignments(file: &Path) -> Result<Assignments, AppError> {
    match tokio::fs::read_to_string(file).await {
        Ok(text) => Ok(serde_json::from_str(&text)?),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Assignments::new()),
        Err(error) => Err(AppError::Io(error)),
    }
}

async fn write_assignments(file: &Path, assignments: &Assignments) -> Result<(), AppError> {
    if let Some(folder) = file.parent() {
        tokio::fs::create_dir_all(folder).await?;
    }
    let text = serde_json::to_string_pretty(assignments)?;
    tokio::fs::write(file, text).await?;
    Ok(())
}

fn write_zip_entry(
    writer: &mut zip::ZipWriter<&mut Cursor<Vec<u8>>>,
    name: &str,
    bytes: &[u8],
    options: zip::write::SimpleFileOptions,
) -> Result<(), AppError> {
    writer
        .start_file(name, options)
        .map_err(|error| AppError::message(format!("Could not build the skin pack: {error}")))?;
    writer
        .write_all(bytes)
        .map_err(|error| AppError::message(format!("Could not build the skin pack: {error}")))?;
    Ok(())
}

/// Whether a jar entry is a default player skin texture: a PNG anywhere
/// under `assets/minecraft/textures/entity/` whose file name is one of the
/// default skin names.
fn is_default_skin_texture(name: &str) -> bool {
    let Some(rest) = name.strip_prefix(ENTITY_TEXTURES) else {
        return false;
    };
    let Some(file) = rest.rsplit('/').next() else {
        return false;
    };
    let Some(stem) = file
        .strip_suffix(".png")
        .or_else(|| file.strip_suffix(".PNG"))
    else {
        return false;
    };
    DEFAULT_SKIN_NAMES
        .iter()
        .any(|default| stem.eq_ignore_ascii_case(default))
}

/// Resource pack format of one game version: a major number and, since the
/// 1.21.9/26.x format scheme, a minor number (for example 97.1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct PackFormat {
    major: u32,
    minor: u32,
}

impl PackFormat {
    /// Used when the jar has no usable `version.json`. The pack still loads
    /// when it is already enabled in `options.txt` (and is rewritten on the
    /// next launch once the version's format is known).
    const FALLBACK: PackFormat = PackFormat { major: 1, minor: 0 };

    /// `pack_format` in `pack.mcmeta`: a whole number, which is what versions
    /// before the minor number understand.
    fn whole(self) -> u32 {
        self.major
    }

    /// `min_format` and `max_format`: an integer when there is no minor part
    /// (`84`), a decimal otherwise (`97.1`).
    fn ranged(self) -> serde_json::Value {
        if self.minor == 0 {
            serde_json::Value::from(self.major)
        } else {
            let text = format!("{}.{}", self.major, self.minor);
            serde_json::Value::from(text.parse::<f64>().unwrap_or(self.major as f64))
        }
    }
}

/// Resource pack format for the jar's `version.json`. `pack_version` is:
///
/// - a number in old versions: `15`;
/// - an object with `resource` / `data` (1.21.x): `{"resource": 34, ...}`;
/// - an object with major/minor numbers (1.21.9+ and 26.x):
///   `{"resource_major": 97, "resource_minor": 1, ...}`.
fn pack_format(archive: &mut zip::ZipArchive<BufReader<File>>) -> PackFormat {
    let Ok(mut entry) = archive.by_name("version.json") else {
        return PackFormat::FALLBACK;
    };
    let mut text = String::new();
    if entry.read_to_string(&mut text).is_err() {
        return PackFormat::FALLBACK;
    }
    pack_format_from_version_json(&text)
}

fn pack_format_from_version_json(text: &str) -> PackFormat {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(text) else {
        return PackFormat::FALLBACK;
    };
    let positive = |number: Option<&serde_json::Value>| {
        number
            .and_then(serde_json::Value::as_u64)
            .and_then(|n| u32::try_from(n).ok())
            .filter(|n| *n > 0)
    };
    let minor_of = |number: Option<&serde_json::Value>| {
        number
            .and_then(serde_json::Value::as_u64)
            .and_then(|n| u32::try_from(n).ok())
            .unwrap_or(0)
    };
    match value.get("pack_version") {
        Some(serde_json::Value::Number(number)) => u32::try_from(number.as_u64().unwrap_or(0))
            .ok()
            .filter(|n| *n > 0)
            .map(|major| PackFormat { major, minor: 0 })
            .unwrap_or(PackFormat::FALLBACK),
        Some(serde_json::Value::Object(map)) => {
            // 1.21.9 and 26.x separate the numbers of the resource format.
            if let Some(major) = positive(map.get("resource_major")) {
                return PackFormat {
                    major,
                    minor: minor_of(map.get("resource_minor")),
                };
            }
            // Earlier 1.21.x versions had one number per pack kind.
            positive(map.get("resource"))
                .or_else(|| positive(map.get("data")))
                .map(|major| PackFormat { major, minor: 0 })
                .unwrap_or(PackFormat::FALLBACK)
        }
        _ => PackFormat::FALLBACK,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::{Read, Write};
    use std::path::PathBuf;

    use tempfile::{TempDir, tempdir};
    use zip::write::SimpleFileOptions;

    /// Smallest PNG-looking bytes the tests need: signature, IHDR and the
    /// 64x64 size. `seed` makes every fake image distinct.
    fn fake_png(seed: u8) -> Vec<u8> {
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]);
        bytes.extend_from_slice(&13u32.to_be_bytes());
        bytes.extend_from_slice(b"IHDR");
        bytes.extend_from_slice(&64u32.to_be_bytes());
        bytes.extend_from_slice(&64u32.to_be_bytes());
        bytes.extend_from_slice(&[8, 6, 0, 0, 0]);
        bytes.extend_from_slice(&[seed; 8]);
        bytes
    }

    /// Builds a tiny client jar with the given entries.
    fn build_jar(dir: &Path, entries: &[(&str, &[u8])]) -> PathBuf {
        let path = dir.join("client.jar");
        let file = fs::File::create(&path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let options = SimpleFileOptions::default();
        for (name, bytes) in entries {
            zip.start_file(*name, options).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
        path
    }

    /// Reads one entry of the written AtomicMC Skin pack as text.
    fn read_pack_entry(game_dir: &Path, name: &str) -> String {
        let pack = game_dir.join("resourcepacks").join(PACK_FILE);
        let mut archive = zip::ZipArchive::new(fs::File::open(pack).unwrap()).unwrap();
        let mut text = String::new();
        archive
            .by_name(name)
            .unwrap()
            .read_to_string(&mut text)
            .unwrap();
        text
    }

    /// Writes a pack against a jar with the given `version.json`, and returns
    /// the `pack` object from the written `pack.mcmeta`.
    async fn pack_meta_of(version_json: Option<&str>) -> serde_json::Value {
        let temp = tempdir().unwrap();
        let skin_entry = fake_png(1);
        let mut entries: Vec<(&str, &[u8])> = vec![(
            "assets/minecraft/textures/entity/steve.png",
            skin_entry.as_slice(),
        )];
        if let Some(json) = version_json {
            entries.push(("version.json", json.as_bytes()));
        }
        let jar = build_jar(temp.path(), &entries);
        let game_dir = temp.path().join("minecraft");
        write_skin_pack(&game_dir, &jar, &fake_png(2))
            .await
            .unwrap();
        let meta = read_pack_entry(&game_dir, "pack.mcmeta");
        let value: serde_json::Value = serde_json::from_str(&meta).unwrap();
        value["pack"].clone()
    }

    /// Only the `pack_format` (whole number) of the written `pack.mcmeta`.
    async fn pack_format_of(version_json: Option<&str>) -> u64 {
        pack_meta_of(version_json).await["pack_format"]
            .as_u64()
            .unwrap()
    }

    #[tokio::test]
    async fn skin_pack_overrides_only_default_skin_textures_found_in_the_jar() {
        let temp: TempDir = tempdir().unwrap();
        let steve = fake_png(1);
        let alex = fake_png(2);
        let zuri = fake_png(3);
        let enderman = fake_png(4);
        let steve_extra = fake_png(5);
        let creeper = fake_png(6);
        let gui_steve = fake_png(7);
        let jar = build_jar(
            temp.path(),
            &[
                ("version.json", br#"{"pack_version": 15}"#),
                (
                    "assets/minecraft/textures/entity/player/wide/steve.png",
                    &steve,
                ),
                (
                    "assets/minecraft/textures/entity/player/slim/alex.png",
                    &alex,
                ),
                (
                    "assets/minecraft/textures/entity/player/wide/deep/zuri.png",
                    &zuri,
                ),
                (
                    "assets/minecraft/textures/entity/enderman/enderman.png",
                    &enderman,
                ),
                ("assets/minecraft/textures/entity/steve_extra.png", &steve_extra),
                (
                    "assets/minecraft/textures/entity/creeper/creeper.png",
                    &creeper,
                ),
                ("assets/minecraft/textures/gui/steve.png", &gui_steve),
            ],
        );
        let game_dir = temp.path().join("minecraft");
        let skin = fake_png(9);
        write_skin_pack(&game_dir, &jar, &skin).await.unwrap();

        let pack = game_dir.join("resourcepacks").join(PACK_FILE);
        let mut archive = zip::ZipArchive::new(fs::File::open(&pack).unwrap()).unwrap();
        let names: Vec<String> = archive.file_names().map(str::to_string).collect();
        assert!(names.contains(&"pack.mcmeta".to_string()), "{names:?}");
        for kept in [
            "assets/minecraft/textures/entity/player/wide/steve.png",
            "assets/minecraft/textures/entity/player/slim/alex.png",
            "assets/minecraft/textures/entity/player/wide/deep/zuri.png",
        ] {
            assert!(names.contains(&kept.to_string()), "{kept} missing: {names:?}");
            let mut bytes = Vec::new();
            archive
                .by_name(kept)
                .unwrap()
                .read_to_end(&mut bytes)
                .unwrap();
            assert_eq!(bytes, skin, "{kept} should hold the skin");
        }
        for ignored in [
            "assets/minecraft/textures/entity/enderman/enderman.png",
            "assets/minecraft/textures/entity/steve_extra.png",
            "assets/minecraft/textures/entity/creeper/creeper.png",
            "assets/minecraft/textures/gui/steve.png",
        ] {
            assert!(
                !names.contains(&ignored.to_string()),
                "{ignored} must not be overridden: {names:?}"
            );
        }

        let options = fs::read_to_string(game_dir.join("options.txt")).unwrap();
        assert!(options.contains("\"file/AtomicMC Skin.zip\""), "{options}");
    }

    #[tokio::test]
    async fn pack_format_is_read_from_a_numeric_pack_version() {
        let pack = pack_meta_of(Some(r#"{"pack_version": 15}"#)).await;
        assert_eq!(pack["pack_format"].as_u64(), Some(15));
        assert_eq!(pack["min_format"].as_u64(), Some(15));
        assert_eq!(pack["max_format"].as_u64(), Some(15));
    }

    #[tokio::test]
    async fn pack_format_is_read_from_the_resource_major_shape() {
        // The 26.3 shape: a major and a minor number for the resource format.
        let pack = pack_meta_of(Some(
            r#"{"pack_version": {"resource_major": 97, "resource_minor": 1, "data_major": 121, "data_minor": 0}}"#,
        ))
        .await;
        assert_eq!(pack["pack_format"].as_u64(), Some(97));
        assert_eq!(pack["min_format"].as_f64(), Some(97.1));
        assert_eq!(pack["max_format"].as_f64(), Some(97.1));
    }

    #[tokio::test]
    async fn pack_format_is_read_from_an_object_pack_version() {
        assert_eq!(
            pack_format_of(Some(
                r#"{"pack_version": {"resource": 34, "data": 45}}"#
            ))
            .await,
            34
        );
    }

    #[tokio::test]
    async fn pack_format_falls_back_to_one() {
        assert_eq!(pack_format_of(None).await, 1);
        assert_eq!(pack_format_of(Some("not json")).await, 1);
        assert_eq!(pack_format_of(Some(r#"{"pack_version": "x"}"#)).await, 1);
        let pack = pack_meta_of(None).await;
        assert_eq!(pack["min_format"].as_u64(), Some(1));
        assert_eq!(pack["max_format"].as_u64(), Some(1));
    }

    #[tokio::test]
    async fn assign_and_unassign_round_trip() {
        let temp = tempdir().unwrap();
        let file = temp.path().join("skin_assignments.json");
        assert_eq!(assigned(&file, "acc-1").await.unwrap(), None);

        assign(&file, "acc-1", Some("skin-a")).await.unwrap();
        assign(&file, "acc-2", Some("skin-b")).await.unwrap();
        assert_eq!(
            assigned(&file, "acc-1").await.unwrap(),
            Some("skin-a".to_string())
        );
        assert_eq!(
            assigned(&file, "acc-2").await.unwrap(),
            Some("skin-b".to_string())
        );

        assign(&file, "acc-1", None).await.unwrap();
        assert_eq!(assigned(&file, "acc-1").await.unwrap(), None);
        assert_eq!(
            assigned(&file, "acc-2").await.unwrap(),
            Some("skin-b".to_string())
        );
    }

    #[tokio::test]
    async fn removing_the_assignment_removes_the_pack() {
        let temp = tempdir().unwrap();
        let skin = fake_png(1);
        let jar = build_jar(
            temp.path(),
            &[("assets/minecraft/textures/entity/steve.png", &skin)],
        );
        let game_dir = temp.path().join("minecraft");
        fs::create_dir_all(game_dir.join("resourcepacks")).unwrap();
        // Another pack and an unrelated option must survive untouched.
        fs::write(
            game_dir.join("options.txt"),
            "resourcePacks:[\"vanilla\",\"file/Cozy.zip\"]\nfov:0.0\n",
        )
        .unwrap();

        write_skin_pack(&game_dir, &jar, &fake_png(2))
            .await
            .unwrap();
        let options = fs::read_to_string(game_dir.join("options.txt")).unwrap();
        assert!(
            options.contains("file/AtomicMC Skin.zip")
                && options.contains("file/Cozy.zip")
                && options.contains("fov:0.0"),
            "{options}"
        );

        remove_skin_pack(&game_dir).await.unwrap();
        assert!(!game_dir.join("resourcepacks").join(PACK_FILE).exists());
        let options = fs::read_to_string(game_dir.join("options.txt")).unwrap();
        assert!(!options.contains("file/AtomicMC Skin.zip"), "{options}");
        assert!(options.contains("file/Cozy.zip"), "{options}");
        assert!(options.contains("fov:0.0"), "{options}");

        // Removing again is harmless and does not rewrite options.txt.
        remove_skin_pack(&game_dir).await.unwrap();
        let options = fs::read_to_string(game_dir.join("options.txt")).unwrap();
        assert!(!options.contains("AtomicMC Skin"), "{options}");

        // A folder without options.txt or a pack is left alone (no file made).
        let fresh = temp.path().join("fresh");
        remove_skin_pack(&fresh).await.unwrap();
        assert!(!fresh.join("options.txt").exists());
    }
}
