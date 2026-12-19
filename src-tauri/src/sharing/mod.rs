//! Cross-instance sharing: one group of instances can share saves, resource
//! packs, shader packs, options and the server list.
//!
//! Folder items are shared through NTFS junctions placed in each member's
//! `minecraft/` folder (for example `minecraft/saves`) that point at
//! `<shared>/<group id>/saves`. The files therefore exist once. File items
//! (`options.txt` and `servers.dat`) are copied instead: before a launch the
//! newer copy wins, and after the game exits the instance's copy is written
//! back to the shared folder.
//!
//! Groups and their members live in `sync.json`. Like the rest of the
//! launcher's storage modules, every function takes its paths as arguments
//! so tests can use temporary folders.

use std::path::Path;

use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::error::AppError;

/// One thing a sharing group can share between its member instances.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SharedItem {
    /// The `minecraft/saves` folder (worlds).
    Saves,
    /// The `minecraft/resourcepacks` folder.
    ResourcePacks,
    /// The `minecraft/shaderpacks` folder.
    ShaderPacks,
    /// `minecraft/options.txt`.
    Options,
    /// `minecraft/servers.dat`.
    Servers,
}

impl SharedItem {
    /// The `minecraft/` sub folder for folder items, or `None` for file items.
    pub fn folder_name(self) -> Option<&'static str> {
        match self {
            SharedItem::Saves => Some("saves"),
            SharedItem::ResourcePacks => Some("resourcepacks"),
            SharedItem::ShaderPacks => Some("shaderpacks"),
            SharedItem::Options | SharedItem::Servers => None,
        }
    }

    /// The `minecraft/` file name for copied file items, or `None` for folders.
    pub fn file_name(self) -> Option<&'static str> {
        match self {
            SharedItem::Options => Some("options.txt"),
            SharedItem::Servers => Some("servers.dat"),
            SharedItem::Saves | SharedItem::ResourcePacks | SharedItem::ShaderPacks => None,
        }
    }
}

/// A named sharing group: which items it shares and which instances belong
/// to it. Member ids are instance UUIDs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncGroup {
    pub id: String,
    pub name: String,
    pub items: Vec<SharedItem>,
    pub members: Vec<String>,
}

/// Reads the groups from `sync.json`. A missing or empty file means no
/// groups yet; a broken file is reported so the caller can decide to warn.
async fn load_groups(file: &Path) -> Result<Vec<SyncGroup>, AppError> {
    let text = match fs::read_to_string(file).await {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.into()),
    };
    if text.trim().is_empty() {
        return Ok(Vec::new());
    }
    serde_json::from_str(&text)
        .map_err(|error| AppError::message(format!("sync.json is broken: {error}")))
}

/// Writes the groups back to `sync.json`.
async fn save_groups(file: &Path, groups: &[SyncGroup]) -> Result<(), AppError> {
    if let Some(parent) = file.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).await?;
    }
    let json = serde_json::to_string_pretty(groups)?;
    fs::write(file, json).await?;
    Ok(())
}

/// Returns every sharing group (empty when `sync.json` does not exist yet).
pub async fn list(file: &Path) -> Result<Vec<SyncGroup>, AppError> {
    load_groups(file).await
}

/// Creates a new sharing group with no members.
pub async fn create_group(
    file: &Path,
    name: &str,
    items: Vec<SharedItem>,
) -> Result<SyncGroup, AppError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(AppError::message("Group name cannot be empty"));
    }
    // Keep each item once, in the order the user chose them.
    let mut unique_items: Vec<SharedItem> = Vec::new();
    for item in items {
        if !unique_items.contains(&item) {
            unique_items.push(item);
        }
    }
    if unique_items.is_empty() {
        return Err(AppError::message("Choose at least one thing to share"));
    }

    let mut groups = load_groups(file).await?;
    let group = SyncGroup {
        id: uuid::Uuid::new_v4().to_string(),
        name: name.to_string(),
        items: unique_items,
        members: Vec::new(),
    };
    groups.push(group.clone());
    save_groups(file, &groups).await?;
    tracing::info!("Created sharing group '{}' ({})", group.name, group.id);
    Ok(group)
}

/// Creates a junction at `link` that points at the existing folder `target`.
fn create_junction(target: &Path, link: &Path) -> Result<(), AppError> {
    #[cfg(windows)]
    {
        junction::create(target, link).map_err(|error| {
            AppError::message(format!(
                "Could not share '{}': {error}",
                link.display()
            ))
        })
    }
    #[cfg(not(windows))]
    {
        let _ = (target, link);
        Err(AppError::message(
            "Cross-instance sharing needs Windows junctions",
        ))
    }
}

/// Removes a junction or symbolic link itself, never its target.
fn remove_link(path: &Path) -> Result<(), AppError> {
    #[cfg(windows)]
    if junction::exists(path).unwrap_or(false) {
        junction::delete(path).map_err(|error| {
            AppError::message(format!(
                "Could not remove the junction '{}': {error}",
                path.display()
            ))
        })?;
        // Clearing the reparse point leaves the empty directory itself behind.
        // Remove that entry too so the parent folder is a real folder again.
        if let Err(error) = std::fs::remove_dir(path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            return Err(error.into());
        }
        return Ok(());
    }
    let link_is_dir = std::fs::metadata(path)
        .map(|metadata| metadata.is_dir())
        .unwrap_or(false);
    if link_is_dir {
        if std::fs::remove_dir(path).is_err() {
            std::fs::remove_file(path)?;
        }
    } else {
        std::fs::remove_file(path)?;
    }
    Ok(())
}

/// Copies one file, creating the destination's parent folders when needed.
async fn copy_file(from: &Path, to: &Path) -> Result<(), AppError> {
    if let Some(parent) = to.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent).await?;
    }
    fs::copy(from, to).await?;
    Ok(())
}

/// Moves a file or folder into the shared folder, falling back to a copy when
/// the two paths are on different drives (where rename does not work).
async fn move_entry(from: &Path, to: &Path) -> Result<(), AppError> {
    if fs::rename(from, to).await.is_ok() {
        return Ok(());
    }
    let metadata = fs::metadata(from).await?;
    if metadata.is_dir() {
        crate::instance::copy_dir(from, to).await?;
        crate::instance::remove_dir_all_safe(from).await?;
    } else {
        fs::copy(from, to).await?;
        fs::remove_file(from).await?;
    }
    Ok(())
}

/// Moves the contents of an instance's real folder into the shared folder.
/// When a same-named entry already exists in the shared folder, the shared
/// one is kept and the local one is renamed to `<name> (from <instance>)`.
async fn merge_local_into_shared(
    local: &Path,
    shared: &Path,
    instance_name: &str,
) -> Result<(), AppError> {
    let mut entries = fs::read_dir(local).await?;
    while let Some(entry) = entries.next_entry().await? {
        let name = entry.file_name();
        let mut target = shared.join(&name);
        if fs::symlink_metadata(&target).await.is_ok() {
            let original = name.to_string_lossy().into_owned();
            let base = format!("{original} (from {instance_name})");
            let mut candidate = base.clone();
            let mut counter = 2;
            while fs::symlink_metadata(shared.join(&candidate)).await.is_ok() {
                candidate = format!("{base} {counter}");
                counter += 1;
            }
            target = shared.join(&candidate);
        }
        move_entry(&entry.path(), &target).await?;
    }
    Ok(())
}

/// Links one instance to a group's shared folders and seeds file items.
async fn join_instance(
    shared_dir: &Path,
    instances_dir: &Path,
    group: &SyncGroup,
    instance: &crate::instance::Instance,
) -> Result<(), AppError> {
    let minecraft = crate::instance::minecraft_dir(instances_dir, &instance.id);
    fs::create_dir_all(&minecraft).await?;
    let group_dir = shared_dir.join(&group.id);
    fs::create_dir_all(&group_dir).await?;

    for item in &group.items {
        if let Some(folder) = item.folder_name() {
            let shared = group_dir.join(folder);
            fs::create_dir_all(&shared).await?;
            let local = minecraft.join(folder);
            if crate::instance::is_link_path(&local) {
                remove_link(&local)?;
            } else if let Ok(metadata) = fs::metadata(&local).await {
                if metadata.is_dir() {
                    merge_local_into_shared(&local, &shared, &instance.name).await?;
                    // Every entry moved out; the empty folder is replaced by the junction.
                    fs::remove_dir(&local).await?;
                } else {
                    // A stray file where the shared folder goes; move it aside by removing it.
                    fs::remove_file(&local).await?;
                }
            }
            create_junction(&shared, &local)?;
        } else if let Some(filename) = item.file_name() {
            let shared = group_dir.join(filename);
            let local = minecraft.join(filename);
            let shared_exists = fs::metadata(&shared).await.is_ok();
            let local_exists = fs::metadata(&local).await.is_ok();
            if local_exists && !shared_exists {
                copy_file(&local, &shared).await?;
            } else if shared_exists && !local_exists {
                copy_file(&shared, &local).await?;
            } else if shared_exists && local_exists {
                // Both sides have a file; the newest one wins on the next launch.
                sync_newest_file(&shared, &local).await?;
            }
        }
    }
    Ok(())
}

/// Copies the shared content back into an instance's own folder as real
/// files and removes the junctions. Used when leaving or deleting a group.
async fn restore_instance(
    shared_dir: &Path,
    instances_dir: &Path,
    group: &SyncGroup,
    instance_id: &str,
) -> Result<(), AppError> {
    let minecraft = crate::instance::minecraft_dir(instances_dir, instance_id);
    let group_dir = shared_dir.join(&group.id);

    for item in &group.items {
        if let Some(folder) = item.folder_name() {
            let local = minecraft.join(folder);
            let shared = group_dir.join(folder);
            if crate::instance::is_link_path(&local) {
                remove_link(&local)?;
            }
            let local_is_real_dir = match fs::metadata(&local).await {
                Ok(metadata) => metadata.is_dir(),
                Err(_) => false,
            };
            if fs::metadata(&shared).await.is_ok() && !local_is_real_dir {
                if fs::metadata(&local).await.is_ok() {
                    fs::remove_file(&local).await?;
                }
                crate::instance::copy_dir(&shared, &local).await?;
            }
        } else if let Some(filename) = item.file_name() {
            let shared = group_dir.join(filename);
            let local = minecraft.join(filename);
            sync_newest_file(&shared, &local).await?;
        }
    }
    Ok(())
}

/// Joins an instance to a sharing group, seeding or merging its folders into
/// the shared folder and linking them with junctions.
pub async fn join(
    file: &Path,
    shared_dir: &Path,
    instances_dir: &Path,
    group_id: &str,
    instance_id: &str,
) -> Result<(), AppError> {
    let instance = crate::instance::get(instances_dir, instance_id).await?;
    let mut groups = load_groups(file).await?;
    let target_index = groups
        .iter()
        .position(|group| group.id == group_id)
        .ok_or_else(|| AppError::message("This sharing group does not exist"))?;
    if groups[target_index]
        .members
        .iter()
        .any(|member| member == instance_id)
    {
        return Ok(());
    }

    // An instance belongs to one group at a time: leave any old group first.
    let previous: Vec<usize> = groups
        .iter()
        .enumerate()
        .filter(|(_, group)| group.members.iter().any(|member| member == instance_id))
        .map(|(index, _)| index)
        .collect();
    for index in previous {
        let old_group = groups[index].clone();
        restore_instance(shared_dir, instances_dir, &old_group, instance_id).await?;
        groups[index].members.retain(|member| member != instance_id);
    }

    let group = groups[target_index].clone();
    join_instance(shared_dir, instances_dir, &group, &instance).await?;
    groups[target_index].members.push(instance_id.to_string());
    save_groups(file, &groups).await?;
    tracing::info!(
        "Instance '{}' joined sharing group '{}'",
        instance.name,
        group.name
    );
    Ok(())
}

/// Removes an instance from its sharing group and copies the shared content
/// back into its own folder as real files.
pub async fn leave(
    file: &Path,
    shared_dir: &Path,
    instances_dir: &Path,
    instance_id: &str,
) -> Result<(), AppError> {
    let mut groups = load_groups(file).await?;
    let mut changed = false;
    for group in &mut groups {
        if group.members.iter().any(|member| member == instance_id) {
            restore_instance(shared_dir, instances_dir, group, instance_id).await?;
            group.members.retain(|member| member != instance_id);
            changed = true;
        }
    }
    if changed {
        save_groups(file, &groups).await?;
        tracing::info!("Instance {instance_id} left its sharing group");
    }
    Ok(())
}

/// Deletes a sharing group: every member gets its own copy of the shared
/// content back, the junctions are removed and the shared folder is deleted.
pub async fn delete_group(
    file: &Path,
    shared_dir: &Path,
    instances_dir: &Path,
    group_id: &str,
) -> Result<(), AppError> {
    let mut groups = load_groups(file).await?;
    let index = groups
        .iter()
        .position(|group| group.id == group_id)
        .ok_or_else(|| AppError::message("This sharing group does not exist"))?;
    let group = groups[index].clone();

    for member in &group.members {
        // A member may have been deleted before its group; do not recreate it.
        if fs::metadata(crate::instance::instance_dir(instances_dir, member))
            .await
            .is_ok()
        {
            restore_instance(shared_dir, instances_dir, &group, member).await?;
        }
    }

    // Only remove the shared copy after every member has its own.
    let group_dir = shared_dir.join(&group.id);
    if fs::metadata(&group_dir).await.is_ok() {
        crate::instance::remove_dir_all_safe(&group_dir).await?;
    }

    groups.remove(index);
    save_groups(file, &groups).await?;
    tracing::info!("Deleted sharing group '{}' ({group_id})", group.name);
    Ok(())
}

/// Removes a deleted instance's id from every group's member list (without
/// copying anything). Used by the delete-instance command.
pub async fn forget(file: &Path, instance_id: &str) -> Result<(), AppError> {
    let mut groups = load_groups(file).await?;
    let mut changed = false;
    for group in &mut groups {
        let before = group.members.len();
        group.members.retain(|member| member != instance_id);
        if group.members.len() != before {
            changed = true;
        }
    }
    if changed {
        save_groups(file, &groups).await?;
    }
    Ok(())
}

/// Returns the other running instance that shares a group folder with
/// `instance_id`, if there is one. Groups that only share copied files
/// (options / servers) allow several instances to run at the same time.
pub fn conflicting_running_instance(
    groups: &[SyncGroup],
    instance_id: &str,
    running: &[String],
) -> Option<String> {
    for group in groups {
        if !group.members.iter().any(|member| member == instance_id) {
            continue;
        }
        if !group.items.iter().any(|item| item.folder_name().is_some()) {
            continue;
        }
        for member in &group.members {
            if member != instance_id && running.iter().any(|running_id| running_id == member) {
                return Some(member.clone());
            }
        }
    }
    None
}

/// Returns the refusal error when launching `instance_id` would run next to
/// another group member that shares a folder item. `Ok(None)` means launch
/// may continue; `Err` means `sync.json` could not be read.
pub async fn launch_conflict(
    file: &Path,
    instances_dir: &Path,
    instance_id: &str,
    running: &[String],
) -> Result<Option<AppError>, AppError> {
    let groups = load_groups(file).await?;
    let Some(other_id) = conflicting_running_instance(&groups, instance_id, running) else {
        return Ok(None);
    };
    let other_name = crate::instance::get(instances_dir, &other_id)
        .await
        .map(|instance| instance.name)
        .unwrap_or_else(|_| other_id.clone());
    Ok(Some(AppError::message(format!(
        "Instance '{other_name}' is still running and shares folders with this instance; close it first."
    ))))
}

/// Copies the newer of a shared file and an instance's local file over the
/// older one (or fills in whichever side is missing).
async fn sync_newest_file(shared: &Path, local: &Path) -> Result<(), AppError> {
    let shared_meta = fs::metadata(shared).await.ok();
    let local_meta = fs::metadata(local).await.ok();
    match (shared_meta, local_meta) {
        (None, None) => Ok(()),
        (Some(_), None) => copy_file(shared, local).await,
        (None, Some(_)) => copy_file(local, shared).await,
        (Some(shared_meta), Some(local_meta)) => {
            let shared_time = shared_meta
                .modified()
                .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            let local_time = local_meta
                .modified()
                .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            if shared_time > local_time {
                copy_file(shared, local).await
            } else if local_time > shared_time {
                copy_file(local, shared).await
            } else {
                Ok(())
            }
        }
    }
}

/// Prepares an instance's shared items before its game starts: links folder
/// items when needed and copies the newer file item in both directions.
pub async fn before_launch(
    file: &Path,
    shared_dir: &Path,
    instances_dir: &Path,
    instance_id: &str,
) -> Result<(), AppError> {
    let groups = load_groups(file).await?;
    let Some(group) = groups
        .iter()
        .find(|group| group.members.iter().any(|member| member == instance_id))
    else {
        return Ok(());
    };
    let minecraft = crate::instance::minecraft_dir(instances_dir, instance_id);
    let group_dir = shared_dir.join(&group.id);

    for item in &group.items {
        if let Some(folder) = item.folder_name() {
            let shared = group_dir.join(folder);
            let local = minecraft.join(folder);
            fs::create_dir_all(&shared).await?;
            if crate::instance::is_link_path(&local) {
                // Already linked (the normal case).
                continue;
            }
            if fs::metadata(&local).await.is_ok() {
                // A real folder exists; leave the user's files where they are.
                continue;
            }
            if let Some(parent) = local.parent() {
                fs::create_dir_all(parent).await?;
            }
            create_junction(&shared, &local)?;
        } else if let Some(filename) = item.file_name() {
            let shared = group_dir.join(filename);
            let local = minecraft.join(filename);
            sync_newest_file(&shared, &local).await?;
        }
    }
    Ok(())
}

/// Copies the instance's file items into the shared folder after its game
/// exits, so the next launch (or another member) sees them.
pub async fn after_exit(
    file: &Path,
    shared_dir: &Path,
    instances_dir: &Path,
    instance_id: &str,
) -> Result<(), AppError> {
    let groups = load_groups(file).await?;
    let Some(group) = groups
        .iter()
        .find(|group| group.members.iter().any(|member| member == instance_id))
    else {
        return Ok(());
    };
    let minecraft = crate::instance::minecraft_dir(instances_dir, instance_id);
    let group_dir = shared_dir.join(&group.id);

    for item in &group.items {
        if let Some(filename) = item.file_name() {
            let local = minecraft.join(filename);
            if fs::metadata(&local).await.is_ok() {
                let shared = group_dir.join(filename);
                copy_file(&local, &shared).await?;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::instance;
    use std::path::{Path, PathBuf};

    struct Fixture {
        _temp: tempfile::TempDir,
        instances_dir: PathBuf,
        shared_dir: PathBuf,
        sync_file: PathBuf,
    }

    async fn fixture() -> Fixture {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances_dir = temp.path().join("instances");
        let shared_dir = temp.path().join("shared");
        fs::create_dir_all(&instances_dir).await.unwrap();
        fs::create_dir_all(&shared_dir).await.unwrap();
        let sync_file = temp.path().join("sync.json");
        Fixture {
            _temp: temp,
            instances_dir,
            shared_dir,
            sync_file,
        }
    }

    async fn new_instance(fx: &Fixture, name: &str) -> instance::Instance {
        instance::create(&fx.instances_dir, name, "1.21.4", None, None)
            .await
            .expect("instance should be created")
    }

    fn minecraft(fx: &Fixture, instance_id: &str) -> PathBuf {
        instance::minecraft_dir(&fx.instances_dir, instance_id)
    }

    async fn write_file(path: &Path, content: &str) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).await.unwrap();
        }
        fs::write(path, content).await.unwrap();
    }

    #[cfg(windows)]
    fn set_modified(path: &Path, seconds: u64) {
        let file = std::fs::File::options()
            .write(true)
            .open(path)
            .expect("file should open for setting its time");
        file.set_modified(std::time::UNIX_EPOCH + std::time::Duration::from_secs(seconds))
            .expect("modified time should be set");
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn first_member_seeds_the_shared_folder() {
        let fx = fixture().await;
        let first = new_instance(&fx, "First").await;
        let saves = minecraft(&fx, &first.id).join("saves");
        write_file(&saves.join("World").join("level.dat"), "world-one").await;

        let group = create_group(&fx.sync_file, "Friends", vec![SharedItem::Saves])
            .await
            .expect("group should be created");
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &first.id,
        )
        .await
        .expect("join should succeed");

        let shared_saves = fx.shared_dir.join(&group.id).join("saves");
        assert_eq!(
            fs::read_to_string(shared_saves.join("World").join("level.dat"))
                .await
                .unwrap(),
            "world-one"
        );
        let local_saves = minecraft(&fx, &first.id).join("saves");
        assert!(
            junction::exists(&local_saves).expect("junction check should work"),
            "the instance's saves folder should be a junction"
        );
        assert_eq!(
            fs::read_to_string(local_saves.join("World").join("level.dat"))
                .await
                .unwrap(),
            "world-one"
        );
        let listed = list(&fx.sync_file).await.expect("list should work");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].members, vec![first.id.clone()]);
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn second_member_with_same_named_world_keeps_shared_and_renames_its_own() {
        let fx = fixture().await;
        let first = new_instance(&fx, "Alpha").await;
        let second = new_instance(&fx, "Beta").await;
        write_file(
            &minecraft(&fx, &first.id)
                .join("saves")
                .join("World")
                .join("level.dat"),
            "shared-original",
        )
        .await;
        let second_saves = minecraft(&fx, &second.id).join("saves");
        write_file(
            &second_saves.join("World").join("level.dat"),
            "beta-local",
        )
        .await;
        write_file(&second_saves.join("Other").join("level.dat"), "other-world").await;

        let group = create_group(&fx.sync_file, "Friends", vec![SharedItem::Saves])
            .await
            .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &first.id,
        )
        .await
        .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &second.id,
        )
        .await
        .unwrap();

        let shared_saves = fx.shared_dir.join(&group.id).join("saves");
        assert_eq!(
            fs::read_to_string(shared_saves.join("World").join("level.dat"))
                .await
                .unwrap(),
            "shared-original",
            "the shared world must not be overwritten by the second member"
        );
        let renamed = format!("World (from {})", second.name);
        assert_eq!(
            fs::read_to_string(shared_saves.join(&renamed).join("level.dat"))
                .await
                .unwrap(),
            "beta-local"
        );
        assert_eq!(
            fs::read_to_string(shared_saves.join("Other").join("level.dat"))
                .await
                .unwrap(),
            "other-world"
        );
        let local_saves = minecraft(&fx, &second.id).join("saves");
        assert!(junction::exists(&local_saves).unwrap());
        assert_eq!(
            fs::read_to_string(local_saves.join("World").join("level.dat"))
                .await
                .unwrap(),
            "shared-original"
        );
        let listed = list(&fx.sync_file).await.unwrap();
        assert_eq!(
            listed[0].members,
            vec![first.id.clone(), second.id.clone()]
        );
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn leaving_copies_shared_content_back_as_a_real_folder() {
        let fx = fixture().await;
        let first = new_instance(&fx, "Alpha").await;
        let second = new_instance(&fx, "Beta").await;
        let group = create_group(&fx.sync_file, "Friends", vec![SharedItem::Saves])
            .await
            .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &first.id,
        )
        .await
        .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &second.id,
        )
        .await
        .unwrap();

        // A world written through one member's junction lives in the shared folder.
        write_file(
            &minecraft(&fx, &first.id)
                .join("saves")
                .join("SharedWorld")
                .join("level.dat"),
            "keep-me",
        )
        .await;

        leave(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &second.id,
        )
        .await
        .expect("leave should succeed");

        let second_saves = minecraft(&fx, &second.id).join("saves");
        assert!(
            !junction::exists(&second_saves).unwrap_or(false),
            "the leaving instance should get a real folder, not a junction"
        );
        assert!(second_saves.is_dir());
        assert_eq!(
            fs::read_to_string(second_saves.join("SharedWorld").join("level.dat"))
                .await
                .unwrap(),
            "keep-me"
        );
        let first_saves = minecraft(&fx, &first.id).join("saves");
        assert!(junction::exists(&first_saves).unwrap());
        assert_eq!(
            fs::read_to_string(first_saves.join("SharedWorld").join("level.dat"))
                .await
                .unwrap(),
            "keep-me"
        );
        let listed = list(&fx.sync_file).await.unwrap();
        assert_eq!(listed[0].members, vec![first.id.clone()]);
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn deleting_a_group_unlinks_every_member_without_losing_content() {
        let fx = fixture().await;
        let first = new_instance(&fx, "Alpha").await;
        let second = new_instance(&fx, "Beta").await;
        let group = create_group(&fx.sync_file, "Friends", vec![SharedItem::Saves])
            .await
            .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &first.id,
        )
        .await
        .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &second.id,
        )
        .await
        .unwrap();
        write_file(
            &minecraft(&fx, &first.id)
                .join("saves")
                .join("SharedWorld")
                .join("level.dat"),
            "keep-me",
        )
        .await;

        delete_group(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
        )
        .await
        .expect("deleting the group should succeed");

        for member in [&first, &second] {
            let saves = minecraft(&fx, &member.id).join("saves");
            assert!(
                !junction::exists(&saves).unwrap_or(false),
                "member saves should be a real folder again"
            );
            assert_eq!(
                fs::read_to_string(saves.join("SharedWorld").join("level.dat"))
                    .await
                    .unwrap(),
                "keep-me"
            );
        }
        assert!(list(&fx.sync_file).await.unwrap().is_empty());
        assert!(
            !fx.shared_dir.join(&group.id).exists(),
            "the group's shared folder should be removed"
        );
    }

    #[test]
    fn conflicting_running_instance_finds_a_member_sharing_a_folder_item() {
        let groups = vec![SyncGroup {
            id: "g1".to_string(),
            name: "Friends".to_string(),
            items: vec![SharedItem::Saves],
            members: vec!["a".to_string(), "b".to_string()],
        }];
        let running = vec!["a".to_string()];
        assert_eq!(
            conflicting_running_instance(&groups, "b", &running),
            Some("a".to_string())
        );
        assert_eq!(
            conflicting_running_instance(&groups, "b", &["b".to_string()]),
            None
        );
        assert_eq!(
            conflicting_running_instance(&groups, "b", &["c".to_string()]),
            None
        );
        assert_eq!(
            conflicting_running_instance(&groups, "c", &running),
            None
        );
    }

    #[test]
    fn conflicting_running_instance_ignores_groups_that_only_share_file_items() {
        let groups = vec![SyncGroup {
            id: "g1".to_string(),
            name: "Settings".to_string(),
            items: vec![SharedItem::Options, SharedItem::Servers],
            members: vec!["a".to_string(), "b".to_string()],
        }];
        assert_eq!(
            conflicting_running_instance(&groups, "b", &["a".to_string()]),
            None
        );
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn launch_is_refused_while_another_member_runs() {
        let fx = fixture().await;
        let first = new_instance(&fx, "Alpha").await;
        let second = new_instance(&fx, "Beta").await;
        let group = create_group(&fx.sync_file, "Friends", vec![SharedItem::Saves])
            .await
            .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &first.id,
        )
        .await
        .unwrap();
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &second.id,
        )
        .await
        .unwrap();

        let refusal = launch_conflict(
            &fx.sync_file,
            &fx.instances_dir,
            &second.id,
            &[first.id.clone()],
        )
        .await
        .expect("reading the groups should work")
        .expect("launching while a member runs must be refused");
        let message = refusal.to_string();
        assert!(
            message.contains(&first.name),
            "the message should name the running instance: {message}"
        );
        assert!(
            message.contains("close it first"),
            "the message should say to close it first: {message}"
        );

        let allowed = launch_conflict(&fx.sync_file, &fx.instances_dir, &second.id, &[])
            .await
            .expect("reading the groups should work");
        assert!(allowed.is_none());
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn file_items_sync_newest_wins() {
        let fx = fixture().await;
        let first = new_instance(&fx, "Alpha").await;
        let group = create_group(&fx.sync_file, "Settings", vec![SharedItem::Options])
            .await
            .unwrap();
        // Joining seeds the shared copy from the instance's existing options.txt.
        let local_options = minecraft(&fx, &first.id).join("options.txt");
        write_file(&local_options, "seed").await;
        join(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &group.id,
            &first.id,
        )
        .await
        .unwrap();
        let shared_options = fx.shared_dir.join(&group.id).join("options.txt");
        assert_eq!(
            fs::read_to_string(&shared_options).await.unwrap(),
            "seed"
        );

        // The shared copy is newer before launch: it replaces the instance's copy.
        write_file(&shared_options, "shared-newer").await;
        write_file(&local_options, "instance-older").await;
        set_modified(&shared_options, 200);
        set_modified(&local_options, 100);
        before_launch(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &first.id,
        )
        .await
        .expect("before_launch should work");
        assert_eq!(
            fs::read_to_string(&local_options).await.unwrap(),
            "shared-newer"
        );

        // The instance's copy is newer before launch: it becomes the shared copy.
        write_file(&local_options, "instance-newer").await;
        write_file(&shared_options, "shared-older").await;
        set_modified(&local_options, 400);
        set_modified(&shared_options, 100);
        before_launch(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &first.id,
        )
        .await
        .expect("before_launch should work");
        assert_eq!(
            fs::read_to_string(&shared_options).await.unwrap(),
            "instance-newer"
        );

        // After the game exits the instance's file is copied back to the shared one.
        write_file(&local_options, "played").await;
        after_exit(
            &fx.sync_file,
            &fx.shared_dir,
            &fx.instances_dir,
            &first.id,
        )
        .await
        .expect("after_exit should work");
        assert_eq!(fs::read_to_string(&shared_options).await.unwrap(), "played");
    }
}
