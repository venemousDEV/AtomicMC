//! Instance groups: named sections the Instances page shows, stored in one
//! `groups.json` file in the launcher root.
//!
//! An instance carries its group as a plain string (`instance.group`); the
//! registry only stores which groups exist and in what order (so empty
//! groups stay visible). That means groups created by typing a name in the
//! instance settings also work: they show up in [`list`] even though the
//! registry never saw them.
//!
//! Like the rest of `instance::`, the storage functions take their paths as
//! arguments so tests can use temporary directories.

use std::path::Path;

use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::error::AppError;

use super::{get, list as instances, update};

/// Longest allowed group name (matches the UI input's `maxLength`).
const MAX_NAME_LEN: usize = 50;

/// What `groups.json` looks like on disk (camelCase, like every other file).
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredGroups {
    /// Group names in display order.
    groups: Vec<String>,
}

/// Trims a group name and refuses empty or too-long ones.
fn validate_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::message("Group name cannot be empty"));
    }
    if trimmed.chars().count() > MAX_NAME_LEN {
        return Err(AppError::message(format!(
            "Group name cannot be longer than {MAX_NAME_LEN} characters"
        )));
    }
    Ok(trimmed.to_string())
}

/// Reads the registry; a missing or broken file means "no groups" (logged,
/// not fatal — groups must never block the rest of the launcher).
async fn load_registry(groups_file: &Path) -> Vec<String> {
    match fs::read_to_string(groups_file).await {
        Ok(text) => match serde_json::from_str::<StoredGroups>(&text) {
            Ok(stored) => stored.groups,
            Err(error) => {
                tracing::warn!("groups.json is broken, using no groups: {error}");
                Vec::new()
            }
        },
        // Missing file = the normal first-run case.
        Err(_) => Vec::new(),
    }
}

/// Writes the registry (creating the folder if needed).
async fn save_registry(groups_file: &Path, groups: &[String]) -> Result<(), AppError> {
    if let Some(folder) = groups_file.parent() {
        fs::create_dir_all(folder).await?;
    }
    let json = serde_json::to_string_pretty(&StoredGroups {
        groups: groups.to_vec(),
    })?;
    fs::write(groups_file, json).await?;
    Ok(())
}

/// Every group that should be shown on the Instances page: the registered
/// ones in their saved order, followed by group names that instances use but
/// the registry does not know yet (e.g. typed into the settings dialog),
/// sorted case-insensitively.
pub async fn list(instances_dir: &Path, groups_file: &Path) -> Result<Vec<String>, AppError> {
    let mut groups = load_registry(groups_file).await;
    // Case-insensitive "already seen" set, because two groups differing only
    // in capitalization would be confusing in the UI.
    let mut seen: Vec<String> = groups.iter().map(|group| group.to_lowercase()).collect();

    for instance in instances(instances_dir).await? {
        if let Some(group) = instance.group {
            let key = group.to_lowercase();
            if !seen.contains(&key) {
                seen.push(key.clone());
                groups.push(group);
            }
        }
    }

    // Unregistered groups (typed by hand) go last, alphabetically.
    let registered = load_registry(groups_file).await.len();
    groups[registered..].sort_by_key(|group| group.to_lowercase());
    Ok(groups)
}

/// Adds an empty group to the registry.
pub async fn create(groups_file: &Path, name: &str) -> Result<(), AppError> {
    let name = validate_name(name)?;
    let mut groups = load_registry(groups_file).await;
    if groups.iter().any(|group| group.eq_ignore_ascii_case(&name)) {
        return Err(AppError::message(format!(
            "A group named '{name}' already exists"
        )));
    }
    groups.push(name.clone());
    save_registry(groups_file, &groups).await?;
    tracing::info!("Created group '{name}'");
    Ok(())
}

/// Renames a group: the registry entry and every instance that carries the
/// old name are updated. Fails when the group is unknown or the new name is
/// already taken (by another group).
pub async fn rename(
    instances_dir: &Path,
    groups_file: &Path,
    old_name: &str,
    new_name: &str,
) -> Result<(), AppError> {
    let new_name = validate_name(new_name)?;
    let old_name = old_name.trim();
    if old_name.is_empty() {
        return Err(AppError::message("Group name cannot be empty"));
    }

    let mut groups = load_registry(groups_file).await;
    let position = groups.iter().position(|group| group == old_name);
    // The same name (or just a capitalization change) is allowed; a clash
    // with a *different* group is not.
    if groups
        .iter()
        .enumerate()
        .any(|(index, group)| Some(index) != position && group.eq_ignore_ascii_case(&new_name))
    {
        return Err(AppError::message(format!(
            "A group named '{new_name}' already exists"
        )));
    }

    match position {
        // Normal case: replace the registry entry (keeps its display order).
        Some(index) => groups[index] = new_name.clone(),
        // The group was only used by instances (typed in the settings
        // dialog); renaming registers it so it becomes a real group.
        None => groups.push(new_name.clone()),
    }
    save_registry(groups_file, &groups).await?;

    for mut instance in instances(instances_dir).await? {
        if instance.group.as_deref() == Some(old_name) {
            instance.group = Some(new_name.clone());
            update(instances_dir, &instance).await?;
        }
    }
    tracing::info!("Renamed group '{old_name}' to '{new_name}'");
    Ok(())
}

/// Deletes a group from the registry and moves its instances to "ungrouped"
/// (their files are never touched). Deleting an unknown name is not an error,
/// so it also cleans up groups that only existed on instances.
pub async fn delete(instances_dir: &Path, groups_file: &Path, name: &str) -> Result<(), AppError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(AppError::message("Group name cannot be empty"));
    }
    let groups = load_registry(groups_file).await;
    let remaining: Vec<String> = groups.into_iter().filter(|group| group != name).collect();
    save_registry(groups_file, &remaining).await?;

    for mut instance in instances(instances_dir).await? {
        if instance.group.as_deref() == Some(name) {
            instance.group = None;
            update(instances_dir, &instance).await?;
        }
    }
    tracing::info!("Deleted group '{name}'");
    Ok(())
}

/// Moves one instance into a group (`None` or empty = ungrouped). This is
/// what dropping a card on a section calls.
pub async fn set_group(
    instances_dir: &Path,
    id: &str,
    group: Option<&str>,
) -> Result<(), AppError> {
    let mut instance = get(instances_dir, id).await?;
    instance.group = group
        .map(|group| group.trim().to_string())
        .filter(|group| !group.is_empty());
    update(instances_dir, &instance).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::create as create_instance;
    use super::*;

    /// Creates an empty temporary root folder for one test. The `TempDir`
    /// value must stay alive: dropping it deletes the folder.
    async fn temp_root() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let groups_file = temp.path().join("groups.json");
        fs::create_dir_all(&instances)
            .await
            .expect("instances dir should be created");
        (temp, instances, groups_file)
    }

    #[tokio::test]
    async fn missing_groups_file_means_no_groups() {
        let (_temp, instances, groups_file) = temp_root().await;
        let groups = list(&instances, &groups_file)
            .await
            .expect("list should work");
        assert!(groups.is_empty());
    }

    #[tokio::test]
    async fn registry_round_trips_through_the_file() {
        let (_temp, instances, groups_file) = temp_root().await;

        create(&groups_file, "Survival").await.expect("create");
        create(&groups_file, "Modded").await.expect("create");

        let groups = list(&instances, &groups_file).await.unwrap();
        assert_eq!(groups, ["Survival", "Modded"]);
        // The file is JSON with camelCase keys, like the rest of the app.
        let text = std::fs::read_to_string(&groups_file).expect("file exists");
        assert!(text.contains("\"groups\""));
    }

    #[tokio::test]
    async fn create_rejects_duplicates_and_bad_names() {
        let (_temp, _instances, groups_file) = temp_root().await;

        create(&groups_file, "Survival")
            .await
            .expect("first create");
        let error = create(&groups_file, "  SURVIVAL ")
            .await
            .expect_err("case-insensitive duplicate must be refused");
        assert!(error.to_string().contains("already exists"));
        assert!(create(&groups_file, "   ").await.is_err(), "empty name");
        assert!(
            create(&groups_file, &"x".repeat(51)).await.is_err(),
            "too long name"
        );
    }

    #[tokio::test]
    async fn list_unions_registry_and_groups_used_by_instances() {
        let (_temp, instances, groups_file) = temp_root().await;

        create(&groups_file, "Survival").await.expect("create");
        // An instance with a group the registry never saw (typed in settings).
        create_instance(&instances, "Modded game", "1.21.4", Some("Modded"), None)
            .await
            .expect("create instance");
        // One ungrouped instance that must not appear in the list.
        create_instance(&instances, "Loose", "1.8.9", None, None)
            .await
            .expect("create instance");

        let groups = list(&instances, &groups_file).await.expect("list");
        assert_eq!(groups, ["Survival", "Modded"]);
    }

    #[tokio::test]
    async fn rename_updates_the_registry_and_all_instances() {
        let (_temp, instances, groups_file) = temp_root().await;

        create(&groups_file, "Survival").await.expect("create");
        let in_group = create_instance(&instances, "One", "1.21.4", Some("Survival"), None)
            .await
            .expect("create");
        // An instance of a *different* group, which must stay untouched.
        let other = create_instance(&instances, "Two", "1.21.4", Some("Other"), None)
            .await
            .expect("create");

        rename(&instances, &groups_file, "Survival", "Vanilla Survival")
            .await
            .expect("rename");

        assert_eq!(
            get(&instances, &in_group.id).await.unwrap().group,
            Some("Vanilla Survival".to_string())
        );
        assert_eq!(
            get(&instances, &other.id).await.unwrap().group,
            Some("Other".to_string())
        );
        assert_eq!(
            list(&instances, &groups_file).await.unwrap(),
            // Registered groups keep their saved order ("Vanilla Survival"
            // replaced "Survival"); "Other" was never registered, so it is
            // appended after.
            ["Vanilla Survival", "Other"]
        );
    }

    #[tokio::test]
    async fn rename_rejects_name_clash_and_renames_unregistered_groups() {
        let (_temp, instances, groups_file) = temp_root().await;
        create(&groups_file, "One").await.expect("create");
        create(&groups_file, "Two").await.expect("create");

        let error = rename(&instances, &groups_file, "One", "two")
            .await
            .expect_err("clash with another group must be refused");
        assert!(error.to_string().contains("already exists"));

        // A group that only exists on instances (typed in the settings
        // dialog) can be renamed too; the new name becomes registered.
        let loose = create_instance(&instances, "Loose", "1.21.4", Some("Handmade"), None)
            .await
            .expect("create");
        rename(&instances, &groups_file, "Handmade", "Made by hand")
            .await
            .expect("rename unregistered");
        assert_eq!(
            get(&instances, &loose.id).await.unwrap().group,
            Some("Made by hand".to_string())
        );
        let groups = list(&instances, &groups_file).await.unwrap();
        assert!(groups.contains(&"Made by hand".to_string()));
    }

    #[tokio::test]
    async fn delete_ungroups_instances_but_keeps_their_files() {
        let (_temp, instances, groups_file) = temp_root().await;

        create(&groups_file, "Doomed").await.expect("create");
        let instance = create_instance(&instances, "One", "1.21.4", Some("Doomed"), None)
            .await
            .expect("create");

        delete(&instances, &groups_file, "Doomed")
            .await
            .expect("delete");

        let stored = get(&instances, &instance.id).await.expect("still there");
        assert_eq!(stored.group, None, "instance should be ungrouped");
        assert_eq!(super::instances(&instances).await.unwrap().len(), 1);
        assert!(list(&instances, &groups_file).await.unwrap().is_empty());
        // Deleting an unknown group is fine (no error) and does nothing.
        delete(&instances, &groups_file, "Never existed")
            .await
            .expect("unknown group deletes cleanly");
    }

    #[tokio::test]
    async fn set_group_moves_instances_between_groups() {
        let (_temp, instances, groups_file) = temp_root().await;
        let instance = create_instance(&instances, "One", "1.21.4", None, None)
            .await
            .expect("create");

        set_group(&instances, &instance.id, Some("  New group  "))
            .await
            .expect("set group");
        assert_eq!(
            get(&instances, &instance.id).await.unwrap().group,
            Some("New group".to_string())
        );

        // Empty string means ungrouped, like the settings dialog treats it.
        set_group(&instances, &instance.id, Some("   "))
            .await
            .expect("clear group");
        assert_eq!(get(&instances, &instance.id).await.unwrap().group, None);

        // Unknown ids are refused with a readable error.
        assert!(
            set_group(&instances, "not-a-uuid", Some("X"))
                .await
                .is_err()
        );
        // groups.json was never needed here, but the list stays empty.
        assert!(list(&instances, &groups_file).await.unwrap().is_empty());
    }
}
