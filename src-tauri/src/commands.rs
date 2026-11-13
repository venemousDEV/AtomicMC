//! Thin Tauri commands. They only validate input, call the real modules and
//! return the result — no business logic here (AGENTS.md rule).

use serde::Serialize;
use std::path::Path;

use crate::{
    auth, config,
    error::AppError,
    install,
    instance::{self, Instance, Loader},
    java, launch, loaders,
    meta::manifest,
    mods, packs, paths,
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
    config::save(&paths::config_file()?, &config).await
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

/// Saves edits to an instance and returns the stored result.
#[tauri::command]
pub async fn update_instance(instance: Instance) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::update(&dir, &instance).await
}

/// Deletes an instance and its whole folder.
#[tauri::command]
pub async fn delete_instance(id: String) -> Result<(), AppError> {
    let dir = paths::instances_dir()?;
    instance::delete(&dir, &id).await
}

/// Duplicates an instance (folder and all) under a new name.
#[tauri::command]
pub async fn duplicate_instance(id: String, new_name: String) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::duplicate(&dir, &id, &new_name).await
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

/// Removes an account by its UUID.
#[tauri::command]
pub async fn remove_account(uuid: String) -> Result<(), AppError> {
    let file = paths::accounts_file()?;
    auth::remove(&file, &uuid).await
}

/// Makes the account with this UUID the default one.
#[tauri::command]
pub async fn set_default_account(uuid: String) -> Result<(), AppError> {
    let file = paths::accounts_file()?;
    auth::set_default(&file, &uuid).await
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
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    let minecraft_dir = instance::minecraft_dir(&instances_dir, &instance_id);
    mods::set_enabled(&minecraft_dir, &kind, &filename, enabled).await
}

/// Deletes one installed file for good.
#[tauri::command]
pub async fn remove_mod(
    instance_id: String,
    kind: String,
    filename: String,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    let minecraft_dir = instance::minecraft_dir(&instances_dir, &instance_id);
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
