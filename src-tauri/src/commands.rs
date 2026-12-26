//! Thin Tauri commands. They only validate input, call the real modules and
//! return the result — no business logic here (AGENTS.md rule).

use serde::Serialize;
use std::path::Path;
use std::sync::{Arc, Mutex};

use crate::{
    auth, config, crash_doctor,
    error::AppError,
    extras, install,
    instance::{self, Instance, Loader},
    java, launch, loaders,
    meta::manifest,
    mods, packs, paths, sharing, skin_apply, skins, snapshots, time_machine,
};

/// Basic info about the launcher, shown by the frontend.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    app_name: String,
    app_version: String,
    root_dir: String,
}
/// Returns the app name, app version and the launcher root folder path.
#[tauri::command]
pub fn get_app_info() -> Result<AppInfo, AppError> {
    Ok(AppInfo {
        app_name: paths::APP_NAME.to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        root_dir: paths::root_dir()?.to_string_lossy().into_owned(),
    })
}

/// One version shown in the version list.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionSummary {
    id: String,
    version_type: String,
    release_time: String,
}

/// Returns all versions from the Mojang manifest (cached copy when offline).
#[tauri::command]
pub async fn list_versions() -> Result<Vec<VersionSummary>, AppError> {
    let fetched = manifest::fetch_version_manifest().await?;
    Ok(fetched
        .versions
        .into_iter()
        .map(|version| VersionSummary {
            id: version.id,
            version_type: version.version_type,
            release_time: version.release_time,
        })
        .collect())
}

/// Returns the global default settings from `config.json`.
#[tauri::command]
pub async fn get_config() -> Result<config::LauncherConfig, AppError> {
    config::load(&paths::config_file()?).await
}

/// Saves the global default settings to `config.json`.
#[tauri::command]
pub async fn save_config(config: config::LauncherConfig) -> Result<(), AppError> {
    config::save(&paths::config_file()?, &config).await?;
    crate::http::configure(&config);
    Ok(())
}

// Instance commands: thin wrappers around `instance::`. Each one resolves the
// real `instances/` folder and passes it to the module function.

/// Creates a new instance for the given version and returns it. The global
/// defaults from `config.json` (memory, JVM arguments) are applied. A mod
/// loader ("fabric"/"quilt") and its version can be chosen right away.
#[tauri::command]
pub async fn create_instance(
    name: String,
    mc_version: String,
    group: Option<String>,
    icon: Option<String>,
    loader: Option<String>,
    loader_version: Option<String>,
) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    let mut instance =
        instance::create(&dir, &name, &mc_version, group.as_deref(), icon.as_deref()).await?;
    // Apply the global defaults (instance::create uses the built-in ones).
    let config = config::load(&paths::config_file()?).await?;
    instance.memory_min = config.memory_min;
    instance.memory_max = config.memory_max;
    instance.jvm_args = config.jvm_args;
    // The mod loader chosen in the create dialog, if any.
    let parsed = match &loader {
        Some(text) => Loader::parse(text)?,
        None => Loader::None,
    };
    instance.loader = parsed;
    instance.loader_version = match parsed {
        Loader::None => None,
        _ => loader_version
            .map(|version| version.trim().to_string())
            .filter(|version| !version.is_empty()),
    };
    instance::update(&dir, &instance).await
}

/// Returns the mod loader versions available for one Minecraft version
/// (newest first). Errors for the vanilla loader.
#[tauri::command]
pub async fn list_loader_versions(
    loader: String,
    mc_version: String,
) -> Result<Vec<String>, AppError> {
    loaders::list_versions(Loader::parse(&loader)?, &mc_version).await
}

/// Returns every instance (sorted by name).
#[tauri::command]
pub async fn list_instances() -> Result<Vec<Instance>, AppError> {
    let dir = paths::instances_dir()?;
    instance::list(&dir).await
}

/// Returns one instance by its id.
#[tauri::command]
pub async fn get_instance(id: String) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::get(&dir, &id).await
}

/// Saves edits to an instance and returns the stored result. Changing the
/// Minecraft version, loader or loader version takes a `BeforeChange` snapshot
/// first.
#[tauri::command]
pub async fn update_instance(
    instance: Instance,
    app: tauri::AppHandle,
) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    if let Ok(previous) = instance::get(&dir, &instance.id).await {
        let version_changed = previous.mc_version != instance.mc_version
            || previous.loader != instance.loader
            || previous.loader_version != instance.loader_version;
        if version_changed {
            snapshots::auto_snapshot(
                &app,
                &instance.id,
                time_machine::SnapshotReason::BeforeChange,
                "Before changing the version",
            )
            .await;
        }
    }
    instance::update(&dir, &instance).await
}

// Time Machine commands: thin wrappers around `snapshots::` and
// `time_machine::`.

/// Lists one instance's snapshots, newest first.
#[tauri::command]
pub async fn list_snapshots(
    instance_id: String,
) -> Result<Vec<time_machine::SnapshotInfo>, AppError> {
    let store_dir = paths::time_machine_dir()?;
    time_machine::list(&store_dir, &instance_id).await
}

/// Takes a named manual snapshot of one instance.
#[tauri::command]
pub async fn create_snapshot(
    instance_id: String,
    label: String,
) -> Result<time_machine::SnapshotInfo, AppError> {
    let store_dir = paths::time_machine_dir()?;
    let instances_dir = paths::instances_dir()?;
    let instance = instance::get(&instances_dir, &instance_id).await?;
    let config = config::load(&paths::config_file()?).await?;
    let scope = snapshots::resolve_scope(&instance, &config).await;
    let game_dir = instance::minecraft_dir(&instances_dir, &instance_id);
    let label = if label.trim().is_empty() {
        "Manual snapshot".to_string()
    } else {
        label.trim().to_string()
    };
    let created = time_machine::create(
        &store_dir,
        &game_dir,
        &instance_id,
        scope,
        time_machine::SnapshotReason::Manual,
        &label,
        snapshots::snapshot_meta(&instance),
    )
    .await?;
    if let Err(error) =
        time_machine::prune(&store_dir, &instance_id, &time_machine::Retention::default()).await
    {
        tracing::warn!("could not prune old snapshots: {error}");
    }
    Ok(created)
}

/// Restores one snapshot. Refused while the instance is running.
#[tauri::command]
pub async fn restore_snapshot(
    instance_id: String,
    snapshot_id: String,
) -> Result<time_machine::SnapshotInfo, AppError> {
    let store_dir = paths::time_machine_dir()?;
    let instances_dir = paths::instances_dir()?;
    let running = launch::running_instances();
    let restored = snapshots::restore_snapshot_at(
        &store_dir,
        &instances_dir,
        &instance_id,
        &snapshot_id,
        &running,
    )
    .await?;
    Ok(restored)
}

/// Deletes one snapshot and any files only it used.
#[tauri::command]
pub async fn delete_snapshot(instance_id: String, snapshot_id: String) -> Result<(), AppError> {
    let store_dir = paths::time_machine_dir()?;
    time_machine::delete(&store_dir, &instance_id, &snapshot_id).await
}

/// Disk space in bytes used by one instance's snapshots.
#[tauri::command]
pub async fn time_machine_usage(instance_id: String) -> Result<u64, AppError> {
    let store_dir = paths::time_machine_dir()?;
    time_machine::usage_bytes(&store_dir, &instance_id).await
}

/// Deletes an instance and its whole folder.
#[tauri::command]
pub async fn delete_instance(id: String) -> Result<(), AppError> {
    let dir = paths::instances_dir()?;
    instance::delete(&dir, &id).await?;
    // A deleted instance can no longer be part of a sharing group. Failing to
    // tidy sync.json must never make the delete itself look failed.
    match paths::sync_file() {
        Ok(file) => {
            if let Err(error) = sharing::forget(&file, &id).await {
                tracing::warn!("could not remove deleted instance {id} from sync.json: {error}");
            }
        }
        Err(error) => tracing::warn!("could not locate sync.json: {error}"),
    }
    Ok(())
}

/// Duplicates an instance (folder and all) under a new name.
#[tauri::command]
pub async fn duplicate_instance(id: String, new_name: String) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::duplicate(&dir, &id, &new_name).await
}

// Cross-instance sharing commands: thin wrappers around `sharing::`. The
// groups live in `sync.json`; shared folders live under the `shared/` folder.

/// Every sharing group (empty when no group exists yet).
#[tauri::command]
pub async fn list_sync_groups() -> Result<Vec<sharing::SyncGroup>, AppError> {
    let file = paths::sync_file()?;
    sharing::list(&file).await
}

/// Creates a new sharing group with no members yet.
#[tauri::command]
pub async fn create_sync_group(
    name: String,
    items: Vec<sharing::SharedItem>,
) -> Result<sharing::SyncGroup, AppError> {
    let file = paths::sync_file()?;
    sharing::create_group(&file, &name, items).await
}

/// Joins an instance to a sharing group, or leaves its group when `group_id`
/// is `None`. Moving to another group leaves the current one first, which
/// copies the shared content back into the instance as real files.
#[tauri::command]
pub async fn set_instance_sync(
    instance_id: String,
    group_id: Option<String>,
) -> Result<(), AppError> {
    let file = paths::sync_file()?;
    let shared = paths::shared_dir()?;
    let instances = paths::instances_dir()?;
    instance::get(&instances, &instance_id).await?;

    // Moving shared folders while the game is running could interrupt a save.
    if launch::running_instances().contains(&instance_id) {
        return Err(AppError::message(
            "Close the game before changing shared folders for this instance.",
        ));
    }

    let groups = sharing::list(&file).await?;
    let current = groups
        .iter()
        .find(|group| group.members.iter().any(|member| member == &instance_id));
    if let Some(current) = current {
        if group_id.as_deref() == Some(current.id.as_str()) {
            return Ok(());
        }
        sharing::leave(&file, &shared, &instances, &instance_id).await?;
    }
    if let Some(target_id) = group_id {
        if !groups.iter().any(|group| group.id == target_id) {
            return Err(AppError::message("This sharing group no longer exists"));
        }
        sharing::join(&file, &shared, &instances, &target_id, &instance_id).await?;
    }
    Ok(())
}

/// Deletes a sharing group. Every member keeps its content: the shared files
/// are copied back into each member and the junction links are removed.
#[tauri::command]
pub async fn delete_sync_group(group_id: String) -> Result<(), AppError> {
    let file = paths::sync_file()?;
    let shared = paths::shared_dir()?;
    let instances = paths::instances_dir()?;
    sharing::delete_group(&file, &shared, &instances, &group_id).await
}

/// Creates a shortcut on the desktop that launches one instance directly.
#[tauri::command]
pub async fn create_instance_shortcut(instance_id: String) -> Result<String, AppError> {
    let dir = paths::instances_dir()?;
    let instance = instance::get(&dir, &instance_id).await?;
    let desktop = dirs::desktop_dir()
        .ok_or_else(|| AppError::message("Could not find the desktop folder"))?;
    let path = crate::shortcut::create(&instance, &desktop).await?;
    Ok(path.to_string_lossy().into_owned())
}

// Instance icon commands: thin wrappers around `instance::icons::`.

/// Copies a picked image file into the instance folder and uses it as the
/// instance's icon. The frontend gets the path from the file dialog plugin.
#[tauri::command]
pub async fn set_instance_icon(id: String, icon_path: String) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::icons::set_custom(&dir, &id, Path::new(&icon_path)).await
}

/// Returns the instance's custom icon as a `data:` URL for an `<img>`, or
/// `None` when it uses a built-in key or the default.
#[tauri::command]
pub async fn read_instance_icon(id: String) -> Result<Option<String>, AppError> {
    let dir = paths::instances_dir()?;
    instance::icons::read(&dir, &id).await
}

/// Removes a custom icon (if any) and resets the instance to the default.
#[tauri::command]
pub async fn clear_instance_icon(id: String) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::icons::clear(&dir, &id).await
}

// Group commands: thin wrappers around `instance::groups::`. The registry
// lives in `groups.json` in the launcher root.

/// Returns every group to show on the Instances page: registered ones first
/// (saved order), then groups that instances use but the registry does not
/// know yet.
#[tauri::command]
pub async fn list_groups() -> Result<Vec<String>, AppError> {
    let dir = paths::instances_dir()?;
    Ok(instance::groups::list(&dir, &paths::groups_file()?).await?)
}

/// Adds a new empty group to the registry.
#[tauri::command]
pub async fn create_group(name: String) -> Result<(), AppError> {
    instance::groups::create(&paths::groups_file()?, &name).await
}

/// Renames a group, updating every instance that carries the old name.
#[tauri::command]
pub async fn rename_group(old_name: String, new_name: String) -> Result<(), AppError> {
    let dir = paths::instances_dir()?;
    instance::groups::rename(&dir, &paths::groups_file()?, &old_name, &new_name).await
}

/// Deletes a group and moves its instances to "ungrouped" (files untouched).
#[tauri::command]
pub async fn delete_group(name: String) -> Result<(), AppError> {
    let dir = paths::instances_dir()?;
    instance::groups::delete(&dir, &paths::groups_file()?, &name).await
}

/// Moves one instance into a group (`null` = ungrouped); used by drag & drop.
#[tauri::command]
pub async fn set_instance_group(
    instance_id: String,
    group: Option<String>,
) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::groups::set_group(&dir, &instance_id, group.as_deref()).await?;
    instance::get(&dir, &instance_id).await
}

// Install commands: version installation shares the download engine and
// reports progress through "install-progress" events.

/// Installs a full Minecraft version: client jar, libraries, native
/// libraries (extracted) and assets. Progress is emitted to the frontend
/// as "install-progress" events. Files already present with a valid SHA-1
/// are skipped, so re-running finishes quickly.
#[tauri::command]
pub async fn install_version(version_id: String, app: tauri::AppHandle) -> Result<(), AppError> {
    let version = crate::meta::version::fetch_version_by_id(&version_id).await?;
    let root = paths::root_dir()?;

    // Forward every install progress snapshot to the frontend as an event.
    let progress = install::progress_events(app.clone());

    // Register the token so `cancel_install` can reach this exact run.
    let cancel = install::register_cancel_token(&version_id);
    let result = install::install_version(&version, &root, &cancel, Some(progress)).await;
    // Drop the token on every exit path (success, failure or cancel).
    install::unregister_cancel_token(&version_id);
    result
}

/// Whether a version's client jar is already installed. False for version
/// ids that are not plain folder names.
#[tauri::command]
pub fn is_version_installed(version_id: String) -> Result<bool, AppError> {
    let root = paths::root_dir()?;
    Ok(install::is_installed(&root, &version_id))
}

/// Asks a running install of this version to stop. Doing nothing when no
/// install is running is not an error.
#[tauri::command]
pub fn cancel_install(version_id: String) -> Result<(), AppError> {
    install::cancel_install(&version_id)
}

// Account commands: thin wrappers around `auth::`. Accounts live in
// `accounts.json` in the launcher root.

/// Everything the accounts page needs: all accounts plus the default one.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountsView {
    accounts: Vec<auth::Account>,
    /// UUID of the default account, if one is set.
    default_uuid: Option<String>,
}

/// Returns every account and which one is the default.
#[tauri::command]
pub async fn list_accounts() -> Result<AccountsView, AppError> {
    let file = paths::accounts_file()?;
    let stored = auth::load(&file).await?;
    Ok(AccountsView {
        accounts: stored.accounts,
        default_uuid: stored.default,
    })
}

/// Adds an offline account with the given username and returns it.
#[tauri::command]
pub async fn add_offline_account(username: String) -> Result<auth::Account, AppError> {
    let file = paths::accounts_file()?;
    auth::add_offline(&file, &username).await
}

/// Returns the offline UUID a username would get. The add-account form shows
/// it before saving, using the same rules the real account would use.
#[tauri::command]
pub fn preview_offline_uuid(username: String) -> String {
    auth::offline_uuid(&username)
}

/// Signs in to an authlib-injector account server (Ely.by by default), saves
/// the account in `accounts.json` and the tokens in Credential Manager.
#[tauri::command]
pub async fn add_authlib_account(
    api_root: String,
    username: String,
    password: String,
) -> Result<auth::Account, AppError> {
    let file = paths::accounts_file()?;
    let client = crate::http::builder().build()?;
    let store = auth::tokens::CredentialManagerStore::new();
    auth::add_authlib(&file, &store, &client, &api_root, &username, &password).await
}

/// Removes an account by its UUID.
#[tauri::command]
pub async fn remove_account(uuid: String) -> Result<(), AppError> {
    let file = paths::accounts_file()?;
    auth::remove(&file, &uuid).await?;
    // Forget any saved login tokens too. Failing to clear them must not make
    // removing the account look failed.
    let store = auth::tokens::CredentialManagerStore::new();
    if let Err(error) = auth::forget_authlib(&store, &uuid) {
        tracing::warn!("could not delete stored tokens for account {uuid}: {error}");
    }
    Ok(())
}

/// Makes the account with this UUID the default one.
#[tauri::command]
pub async fn set_default_account(uuid: String) -> Result<(), AppError> {
    let file = paths::accounts_file()?;
    auth::set_default(&file, &uuid).await
}

// Skin library and applying skins to accounts. The library lives in `skins::`;
// the account assignments live in `skin_apply::` and the local skin server
// that serves an offline account's skin lives in `skin_server::`.

/// Every skin in the local library, newest first.
#[tauri::command]
pub async fn list_skins() -> Result<Vec<skins::SkinEntry>, AppError> {
    let dir = paths::skins_dir()?;
    skins::list(&dir).await
}

/// Imports a PNG skin file (64x64 or 64x32) into the library.
#[tauri::command]
pub async fn import_skin(
    path: String,
    name: String,
    model: skins::SkinModel,
) -> Result<skins::SkinEntry, AppError> {
    let dir = paths::skins_dir()?;
    skins::import(&dir, Path::new(&path), &name, model).await
}

/// Renames one skin in the library.
#[tauri::command]
pub async fn rename_skin(id: String, name: String) -> Result<skins::SkinEntry, AppError> {
    let dir = paths::skins_dir()?;
    skins::rename(&dir, &id, &name).await
}

/// Switches one skin between the Classic and Slim models.
#[tauri::command]
pub async fn set_skin_model(
    id: String,
    model: skins::SkinModel,
) -> Result<skins::SkinEntry, AppError> {
    let dir = paths::skins_dir()?;
    skins::set_model(&dir, &id, model).await
}

/// Deletes one skin and forgets every account that was using it.
#[tauri::command]
pub async fn delete_skin(id: String) -> Result<(), AppError> {
    let dir = paths::skins_dir()?;
    skins::delete(&dir, &id).await?;
    // The skin is gone, so clearing its assignments must not make the delete
    // look failed; a leftover entry is ignored at launch anyway.
    let file = paths::skin_assignments_file()?;
    if let Err(error) = skin_apply::forget_skin(&file, &id).await {
        tracing::warn!("could not clear the assignments of the deleted skin {id}: {error}");
    }
    Ok(())
}

/// The PNG bytes of one skin, for the preview images on the Skins screen.
#[tauri::command]
pub async fn read_skin_png(id: String) -> Result<Vec<u8>, AppError> {
    let dir = paths::skins_dir()?;
    skins::read_png(&dir, &id).await
}

/// Which skin each account uses (account UUID -> skin id).
#[tauri::command]
pub async fn list_skin_assignments() -> Result<skin_apply::Assignments, AppError> {
    let file = paths::skin_assignments_file()?;
    skin_apply::assignments(&file).await
}

/// Assigns a skin from the library to an account, or clears it (`null`).
#[tauri::command]
pub async fn set_account_skin(
    account_uuid: String,
    skin_id: Option<String>,
) -> Result<(), AppError> {
    let file = paths::skin_assignments_file()?;
    skin_apply::assign(&file, &account_uuid, skin_id.as_deref()).await
}

// Mods commands: Modrinth browsing, installing and instance mod management.
// The business logic lives in `mods::`; these resolve the inputs only.

/// Searches Modrinth projects. Every filter is optional; loader/game-version
/// filters use the same values the instance carries ("fabric", "1.21.4").
#[tauri::command]
pub async fn search_mods(
    query: Option<String>,
    project_type: Option<String>,
    loader: Option<String>,
    game_version: Option<String>,
    category: Option<String>,
) -> Result<mods::SearchResponse, AppError> {
    let client = mods::client()?;
    mods::search(
        &client,
        query.as_deref(),
        project_type.as_deref(),
        loader.as_deref(),
        game_version.as_deref(),
        category.as_deref(),
    )
    .await
}

/// Returns one Modrinth project (title, description, project type, ...).
#[tauri::command]
pub async fn get_project(project_id: String) -> Result<mods::Project, AppError> {
    let client = mods::client()?;
    mods::get_project(&client, &project_id).await
}

/// Lists a project's versions, newest first, filtered by loader and/or game
/// version (each optional). The frontend shows them in the browse dialog.
#[tauri::command]
pub async fn list_project_versions(
    project_id: String,
    loader: Option<String>,
    game_version: Option<String>,
) -> Result<Vec<mods::ModVersion>, AppError> {
    let client = mods::client()?;
    mods::get_project_versions(
        &client,
        &project_id,
        loader.as_deref(),
        game_version.as_deref(),
    )
    .await
}

/// Installs a Modrinth project into an instance: its file plus every
/// required dependency. Without `version_id` the newest version matching
/// the instance's loader and Minecraft version is used. Progress flows as
/// "install-progress" events (stage "mods"); returns the installed file names.
#[tauri::command]
pub async fn install_mod(
    instance_id: String,
    project_id: String,
    version_id: Option<String>,
    app: tauri::AppHandle,
) -> Result<Vec<String>, AppError> {
    let instances_dir = paths::instances_dir()?;
    let instance = instance::get(&instances_dir, &instance_id).await?;
    let minecraft_dir = instance::minecraft_dir(&instances_dir, &instance_id);
    snapshots::auto_snapshot(
        &app,
        &instance_id,
        time_machine::SnapshotReason::BeforeChange,
        "Before installing a mod",
    )
    .await;
    let client = mods::client()?;
    let progress = install::progress_events(app);
    let cancel = install::CancelToken::new();
    mods::install(
        &client,
        &minecraft_dir,
        &project_id,
        version_id.as_deref(),
        instance.loader.as_str(),
        &instance.mc_version,
        &cancel,
        Some(progress),
    )
    .await
}

/// Lists the mods / resource packs / shaders installed in an instance.
#[tauri::command]
pub async fn list_installed_mods(instance_id: String) -> Result<Vec<mods::InstalledMod>, AppError> {
    let instances_dir = paths::instances_dir()?;
    let minecraft_dir = instance::minecraft_dir(&instances_dir, &instance_id);
    mods::list_installed(&minecraft_dir).await
}

/// Enables or disables one installed file (rename to/from `.disabled`).
/// `filename` is the file's current name on disk, `kind` its folder key.
#[tauri::command]
pub async fn set_mod_enabled(
    instance_id: String,
    kind: String,
    filename: String,
    enabled: bool,
    app: tauri::AppHandle,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    let minecraft_dir = instance::minecraft_dir(&instances_dir, &instance_id);
    snapshots::auto_snapshot(
        &app,
        &instance_id,
        time_machine::SnapshotReason::BeforeChange,
        if enabled {
            "Before enabling a mod"
        } else {
            "Before disabling a mod"
        },
    )
    .await;
    mods::set_enabled(&minecraft_dir, &kind, &filename, enabled).await
}

/// Deletes one installed file for good.
#[tauri::command]
pub async fn remove_mod(
    instance_id: String,
    kind: String,
    filename: String,
    app: tauri::AppHandle,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    let minecraft_dir = instance::minecraft_dir(&instances_dir, &instance_id);
    snapshots::auto_snapshot(
        &app,
        &instance_id,
        time_machine::SnapshotReason::BeforeChange,
        "Before removing a mod",
    )
    .await;
    mods::remove(&minecraft_dir, &kind, &filename).await
}

// Pack commands: importing .mrpack / Prism instance zips and exporting
// instances. The real work lives in `packs::`.

/// Imports a modpack (`.mrpack`) or a Prism/MultiMC instance zip as a new
/// instance: creates it, installs the Minecraft version, downloads the
/// pack's files and unpacks its overrides. Progress flows as
/// "install-progress" events (stages "pack-files" and the install stages);
/// `cancel_import` stops a running import.
#[tauri::command]
pub async fn import_pack(path: String, app: tauri::AppHandle) -> Result<Instance, AppError> {
    let instances_dir = paths::instances_dir()?;
    let root = paths::root_dir()?;
    let defaults = config::load(&paths::config_file()?).await?;

    // Forward every progress snapshot to the frontend and let the cancel
    // command reach this run through the registry (keyed "import").
    let progress = install::progress_events(app.clone());
    let cancel = install::register_cancel_token("import");
    let result = packs::import(
        &instances_dir,
        &root,
        Path::new(&path),
        &defaults,
        Some(progress),
        &cancel,
    )
    .await;
    install::unregister_cancel_token("import");
    result
}

/// Asks a running pack import to stop. Not an error when nothing imports.
#[tauri::command]
pub fn cancel_import() -> Result<(), AppError> {
    // Imports register their cancel token under the fixed "import" key.
    install::cancel_install("import")
}

/// Writes an instance as a plain zip archive (`instance.json` + the game
/// directory), e.g. for backups. `path` comes from the save dialog.
#[tauri::command]
pub async fn export_instance_zip(instance_id: String, path: String) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    packs::export_zip(&instances_dir, &instance_id, Path::new(&path)).await
}

/// Writes an instance as a Modrinth `.mrpack`: installed files are matched
/// against Modrinth by their SHA-1 (progress stage "export"); unknown files
/// are embedded as overrides.
#[tauri::command]
pub async fn export_instance_mrpack(
    instance_id: String,
    path: String,
    app: tauri::AppHandle,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    let client = mods::client()?;
    let progress = install::progress_events(app);
    packs::export_mrpack(
        &instances_dir,
        &instance_id,
        Path::new(&path),
        &client,
        Some(progress),
    )
    .await
}

// Java commands: detecting installed runtimes. The search itself lives in
// `java::`.

/// Every Java runtime found on the computer, newest major version first.
/// Detection can take a few seconds (each candidate is asked `java -version`),
/// so the frontend should show a loading state.
#[tauri::command]
pub async fn list_java() -> Result<Vec<java::JavaRuntime>, AppError> {
    let runtimes_dir = paths::runtimes_dir()?;
    Ok(java::detect(&runtimes_dir).await)
}

// Launch commands: starting, stopping and listing running games. The actual
// work lives in `launch::`; these only resolve the inputs.

/// Starts an instance, installing its version first when needed. Returns the
/// Java process id; output arrives as "game-log", the end as "game-exited".
#[tauri::command]
pub async fn launch_instance(
    instance_id: String,
    account_id: Option<String>,
    app: tauri::AppHandle,
) -> Result<u32, AppError> {
    let instances_dir = paths::instances_dir()?;
    let instance = instance::get(&instances_dir, &instance_id).await?;

    // The frontend may name an account; otherwise the default one is used.
    let stored = auth::load(&paths::accounts_file()?).await?;
    let account = auth::select(&stored, account_id.as_deref())?;

    launch::launch_instance(&instances_dir, &instance, &account, &app).await
}

/// Stops a running instance's game process.
#[tauri::command]
pub fn kill_instance(instance_id: String) -> Result<(), AppError> {
    launch::kill(&instance_id)
}

/// Ids of every instance whose game is currently running.
#[tauri::command]
pub fn list_running_instances() -> Vec<String> {
    launch::running_instances()
}

/// Explains the last run of one instance from its log and newest crash report.
#[tauri::command]
pub async fn diagnose_last_run(
    instance_id: String,
) -> Result<Vec<crash_doctor::Finding>, AppError> {
    let instances_dir = paths::instances_dir()?;
    let instance = instance::get(&instances_dir, &instance_id).await?;
    let game_dir = instance::minecraft_dir(&instances_dir, &instance_id);
    let (log, crash_report) = crash_doctor::read_run_files(&game_dir).await;
    // Installed mods only refine the fixes, so a failed listing must not stop
    // the diagnosis of the log itself.
    let installed_mods: Vec<String> = mods::list_installed(&game_dir)
        .await
        .unwrap_or_default()
        .into_iter()
        .map(|entry| entry.filename)
        .collect();
    Ok(crash_doctor::diagnose(&crash_doctor::DiagnoseInput {
        log: &log,
        crash_report: crash_report.as_deref(),
        memory_max_mb: instance.memory_max,
        installed_mods: &installed_mods,
    }))
}

// Instance content commands ("extras" tabs): worlds, screenshots, the server
// list and resource/shader packs. The logic lives in `extras::`; these only
// resolve the inputs.

/// The worlds of one instance (folders with a `level.dat` in `saves/`).
#[tauri::command]
pub async fn list_worlds(instance_id: String) -> Result<Vec<extras::worlds::World>, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::worlds::list(&instances_dir, &instance_id).await
}

/// Backs up a world into the instance's `backups/` folder (zip) and returns
/// the backup's file name.
#[tauri::command]
pub async fn backup_world(instance_id: String, world_folder: String) -> Result<String, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::worlds::backup(&instances_dir, &instance_id, &world_folder).await
}

/// Deletes a world folder for good.
#[tauri::command]
pub async fn delete_world(instance_id: String, world_folder: String) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::worlds::delete(&instances_dir, &instance_id, &world_folder).await
}

/// The world's `icon.png` as a `data:` URL (empty when the world has none).
#[tauri::command]
pub async fn read_world_icon(
    instance_id: String,
    world_folder: String,
) -> Result<String, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::worlds::read_icon(&instances_dir, &instance_id, &world_folder).await
}

/// The screenshots of one instance (`minecraft/screenshots`), newest first.
#[tauri::command]
pub async fn list_screenshots(
    instance_id: String,
) -> Result<Vec<extras::screenshots::Screenshot>, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::screenshots::list(&instances_dir, &instance_id).await
}

/// Returns one screenshot as a `data:` URL for the gallery.
#[tauri::command]
pub async fn read_screenshot(instance_id: String, name: String) -> Result<String, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::screenshots::read(&instances_dir, &instance_id, &name).await
}

/// Deletes one screenshot for good.
#[tauri::command]
pub async fn delete_screenshot(instance_id: String, name: String) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::screenshots::delete(&instances_dir, &instance_id, &name).await
}

/// The multiplayer servers of one instance (from `servers.dat`).
#[tauri::command]
pub async fn list_servers(
    instance_id: String,
) -> Result<Vec<extras::servers::GameServer>, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::servers::list(&instances_dir, &instance_id).await
}

/// Saves the edited server list back to `servers.dat`.
#[tauri::command]
pub async fn save_servers(
    instance_id: String,
    servers: Vec<extras::servers::GameServer>,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::servers::save(&instances_dir, &instance_id, &servers).await
}

/// The resource packs of one instance with their options.txt enabled state.
#[tauri::command]
pub async fn list_resource_packs(
    instance_id: String,
) -> Result<Vec<extras::packs::GamePack>, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::packs::resource_packs(&instances_dir, &instance_id).await
}

/// Enables or disables a resource pack (via the options.txt list).
#[tauri::command]
pub async fn set_resource_pack_enabled(
    instance_id: String,
    filename: String,
    enabled: bool,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::packs::set_resource_pack_enabled(&instances_dir, &instance_id, &filename, enabled).await
}

/// The shader packs of one instance (the `shaderPack` option selects one).
#[tauri::command]
pub async fn list_shader_packs(
    instance_id: String,
) -> Result<Vec<extras::packs::GamePack>, AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::packs::shader_packs(&instances_dir, &instance_id).await
}

/// Enables or disables a shader pack (via the options.txt `shaderPack` key).
#[tauri::command]
pub async fn set_shader_pack_enabled(
    instance_id: String,
    filename: String,
    enabled: bool,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::packs::set_shader_pack_enabled(&instances_dir, &instance_id, &filename, enabled).await
}

/// Deletes a resource pack or shader pack (file or folder) for good.
#[tauri::command]
pub async fn remove_pack(
    instance_id: String,
    kind: String,
    filename: String,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    extras::packs::remove_pack(&instances_dir, &instance_id, &kind, &filename).await
}

/// Opens a folder or file inside an instance's folder with the OS file
/// manager / default viewer, e.g. "minecraft/saves" or "minecraft/screenshots".
/// The path is validated (must exist and stay inside the instance).
#[tauri::command]
pub fn open_instance_path(instance_id: String, sub_path: String) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    let path = extras::resolve_instance_path(&instances_dir, &instance_id, &sub_path)?;
    tauri_plugin_opener::open_path(&path, None::<&str>)
        .map_err(|error| AppError::message(format!("Could not open '{}': {error}", path.display())))
}

/// Opens the launcher's own data folder (the root from `get_app_info`) in the
/// OS file manager. The path is fixed by the backend, not chosen by the page.
#[tauri::command]
pub fn open_launcher_folder() -> Result<(), AppError> {
    let path = paths::root_dir()?;
    tauri_plugin_opener::open_path(&path, None::<&str>)
        .map_err(|error| AppError::message(format!("Could not open '{}': {error}", path.display())))
}

/// Opens the launcher's log folder (`<root>/logs`) in the OS file manager.
/// The path is fixed by the backend, not chosen by the page.
#[tauri::command]
pub fn open_logs_folder() -> Result<(), AppError> {
    let path = paths::logs_dir()?;
    tauri_plugin_opener::open_path(&path, None::<&str>)
        .map_err(|error| AppError::message(format!("Could not open '{}': {error}", path.display())))
}

// Auto-update commands: thin wrappers around the updater plugin. The update
// feed (a JSON file on GitHub releases) and the signing public key are
// configured in tauri.conf.json; see README.md for how to publish a release.

/// One available update, as reported by the feed.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    /// The new version (e.g. "0.2.0").
    version: String,
    /// Release notes from the feed (empty when there are none).
    notes: String,
    /// The version this launcher is running now.
    current_version: String,
}

/// Download progress, emitted as "update-progress" events.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    /// Bytes received in the last chunk.
    chunk: usize,
    /// Total bytes, when the feed/server reports one.
    total: Option<u64>,
}

/// Checks the update feed; returns the available update, or `None` when the
/// launcher is already on the latest version.
#[tauri::command]
pub async fn check_for_update(app: tauri::AppHandle) -> Result<Option<UpdateInfo>, AppError> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app
        .updater()
        .map_err(|error| AppError::message(format!("The updater is not configured: {error}")))?;
    match updater.check().await {
        Ok(Some(update)) => Ok(Some(UpdateInfo {
            version: update.version.clone(),
            notes: update.body.clone().unwrap_or_default(),
            current_version: env!("CARGO_PKG_VERSION").to_string(),
        })),
        Ok(None) => Ok(None),
        Err(error) => Err(AppError::message(format!(
            "Could not check for updates: {error}"
        ))),
    }
}

/// Downloads the update the feed offers, verifies its signature and installs
/// it, then restarts the launcher (the restart never returns, so this
/// command's caller simply sees the app exit). Download progress is emitted
/// as "update-progress" events.
#[tauri::command]
pub async fn download_and_install_update(app: tauri::AppHandle) -> Result<(), AppError> {
    use tauri::Emitter;
    use tauri_plugin_updater::UpdaterExt;
    let updater = app
        .updater()
        .map_err(|error| AppError::message(format!("The updater is not configured: {error}")))?;
    // The update handle cannot be carried between commands, so this checks
    // the feed again; users only reach this after "an update is available".
    let update = match updater.check().await {
        Ok(Some(update)) => update,
        Ok(None) => return Err(AppError::message("You are already on the latest version")),
        Err(error) => {
            return Err(AppError::message(format!(
                "Could not check for updates: {error}"
            )));
        }
    };

    let progress_app = app.clone();
    let final_progress_app = app.clone();
    let progress_state = Arc::new(Mutex::new(crate::progress::ThrottledBytes::new(
        std::time::Duration::from_millis(100),
    )));
    let callback_state = progress_state.clone();
    let finished_state = progress_state.clone();
    let result = update
        .download_and_install(
            move |chunk, total| {
                let batch = {
                    let mut state = callback_state
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner());
                    state.add(chunk, total, std::time::Instant::now())
                };
                if let Some(batch) = batch {
                    // A closed window only makes `emit` fail; the download
                    // itself must continue, but the reason goes into the log.
                    if let Err(error) = progress_app.emit(
                        "update-progress",
                        UpdateProgress {
                            chunk: batch.chunk,
                            total: batch.total,
                        },
                    ) {
                        tracing::warn!(
                            "could not send the update progress to the frontend: {error}"
                        );
                    }
                }
            },
            move || {
                // Send the last bytes before the installer takes over.
                let batch = {
                    let mut state = finished_state
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner());
                    state.flush(std::time::Instant::now())
                };
                if let Some(batch) = batch
                    && let Err(error) = final_progress_app.emit(
                        "update-progress",
                        UpdateProgress {
                            chunk: batch.chunk,
                            total: batch.total,
                        },
                    )
                {
                    tracing::warn!("could not send the final update progress: {error}");
                }
            },
        )
        .await;
    if let Err(error) = result {
        return Err(AppError::message(format!(
            "Could not install the update: {error}"
        )));
    }

    tracing::info!("update installed; restarting the launcher");
    app.restart();
}

/// Restarts the launcher. The ready-to-restart dialog uses this after an
/// update has been installed but the process did not exit on its own.
#[tauri::command]
pub fn restart_app(app: tauri::AppHandle) {
    app.restart();
}
