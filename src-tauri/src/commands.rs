//! Thin Tauri commands. They only validate input, call the real modules and
//! return the result — no business logic here (AGENTS.md rule).

use serde::Serialize;

use crate::{
    error::AppError,
    install,
    instance::{self, Instance},
    meta::manifest,
    paths,
};

// `Emitter` provides `app.emit(...)` on the Tauri app handle.
use tauri::Emitter;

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

// Instance commands: thin wrappers around `instance::`. Each one resolves the
// real `instances/` folder and passes it to the module function.

/// Creates a new instance for the given version and returns it.
#[tauri::command]
pub async fn create_instance(
    name: String,
    mc_version: String,
    group: Option<String>,
    icon: Option<String>,
) -> Result<Instance, AppError> {
    let dir = paths::instances_dir()?;
    instance::create(&dir, &name, &mc_version, group.as_deref(), icon.as_deref()).await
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
    // A stale app handle only errors on emit; that must not abort the install.
    let progress: install::InstallProgressCallback = {
        let app = app.clone();
        std::sync::Arc::new(move |install_progress: &install::InstallProgress| {
            let _ = app.emit("install-progress", install_progress);
        })
    };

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
