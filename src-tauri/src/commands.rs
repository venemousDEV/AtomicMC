//! Thin Tauri commands. They only validate input, call the real modules and
//! return the result — no business logic here (AGENTS.md rule).

use serde::Serialize;

use crate::{error::AppError, meta::manifest, paths};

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
