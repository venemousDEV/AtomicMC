//! App setup: module declarations, logging, and command registration.

use std::sync::OnceLock;

pub mod auth;
mod commands;
pub mod config;
pub mod download;
pub mod error;
pub mod install;
mod instance;
pub mod java;
pub mod launch;
mod loaders;
pub mod meta;
mod mods;
pub mod packs;
pub mod paths;

// The file logger runs on its own background thread. Rust shuts that thread
// down when this guard is dropped, so we keep it alive for the whole app runs.
static LOG_GUARD: OnceLock<tracing_appender::non_blocking::WorkerGuard> = OnceLock::new();

/// Sets up `tracing` logging to the console and to `<root>/logs/atomicmc.log`.
fn setup_logging() {
    // Log level comes from the RUST_LOG env var, defaulting to "info".
    use tracing_subscriber::EnvFilter;
    use tracing_subscriber::prelude::*;
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));

    // Layer that prints to the console (built-in terminal style).
    let console_layer = tracing_subscriber::fmt::layer();

    // Layer that writes to a daily-rolling log file in the root folder.
    // If the root folder cannot be resolved yet, run console-only.
    let file_layer = match paths::root_dir() {
        Ok(root) => {
            let log_dir = root.join("logs");
            let _ = std::fs::create_dir_all(&log_dir);
            let appender = tracing_appender::rolling::daily(&log_dir, "atomicmc.log");
            let (writer, guard) = tracing_appender::non_blocking(appender);
            let _ = LOG_GUARD.set(guard);
            Some(
                tracing_subscriber::fmt::layer()
                    .with_ansi(false)
                    .with_writer(writer),
            )
        }
        Err(_) => None,
    };

    tracing_subscriber::registry()
        .with(filter)
        .with(console_layer)
        .with(file_layer)
        .init();
}

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    setup_logging();
    tracing::info!("{} starting up", paths::APP_NAME);

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            commands::get_app_info,
            commands::get_config,
            commands::save_config,
            commands::list_versions,
            commands::list_loader_versions,
            commands::create_instance,
            commands::list_instances,
            commands::get_instance,
            commands::update_instance,
            commands::delete_instance,
            commands::duplicate_instance,
            commands::install_version,
            commands::is_version_installed,
            commands::cancel_install,
            commands::list_accounts,
            commands::add_offline_account,
            commands::remove_account,
            commands::set_default_account,
            commands::launch_instance,
            commands::kill_instance,
            commands::list_running_instances,
            commands::list_java,
            commands::search_mods,
            commands::get_project,
            commands::list_project_versions,
            commands::install_mod,
            commands::list_installed_mods,
            commands::set_mod_enabled,
            commands::remove_mod,
            commands::import_pack,
            commands::cancel_import,
            commands::export_instance_zip,
            commands::export_instance_mrpack
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
