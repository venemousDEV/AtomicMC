//! Which skin each offline account uses, and cleanup of the old skin pack.
//!
//! Offline accounts get their skin from the local skin server (see
//! `skin_server.rs`) that is started for each launch, so the skin is loaded
//! for the player's own profile only and never replaces the default skin
//! textures of other players in multiplayer.
//!
//! Earlier versions wrote an "AtomicMC Skin" resource pack that overrode the
//! game's default skin textures. That changed how every default-skinned player
//! looked in multiplayer, so the pack is no longer written; it is only removed
//! (and disabled in `options.txt`) in case an older version left one behind.
//!
//! `skin_assignments.json` in the launcher root maps an account UUID to a
//! skin id from the local library.

use std::collections::BTreeMap;
use std::path::Path;

use crate::error::AppError;
use crate::extras::packs;

/// File name of the old resource pack, kept so it can be removed.
pub(crate) const PACK_FILE: &str = "AtomicMC Skin.zip";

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

/// Removes the old AtomicMC Skin resource pack and disables it in
/// `options.txt`. Harmless when the pack is not there.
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    use tempfile::tempdir;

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
    async fn deleting_a_skin_forgets_every_account_using_it() {
        let temp = tempdir().unwrap();
        let file = temp.path().join("skin_assignments.json");
        assign(&file, "acc-1", Some("skin-a")).await.unwrap();
        assign(&file, "acc-2", Some("skin-b")).await.unwrap();

        forget_skin(&file, "skin-a").await.unwrap();
        assert_eq!(assigned(&file, "acc-1").await.unwrap(), None);
        assert_eq!(
            assigned(&file, "acc-2").await.unwrap(),
            Some("skin-b".to_string())
        );
    }

    #[tokio::test]
    async fn removing_the_old_pack_cleans_the_folder_and_options() {
        let temp = tempdir().unwrap();
        let game_dir = temp.path().join("minecraft");
        fs::create_dir_all(game_dir.join("resourcepacks")).unwrap();
        fs::write(game_dir.join("resourcepacks").join(PACK_FILE), b"old pack").unwrap();
        // Another pack and an unrelated option must survive untouched.
        fs::write(
            game_dir.join("options.txt"),
            "resourcePacks:[\"vanilla\",\"file/AtomicMC Skin.zip\",\"file/Cozy.zip\"]\nfov:0.0\n",
        )
        .unwrap();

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
