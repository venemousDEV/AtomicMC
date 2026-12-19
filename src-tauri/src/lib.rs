//! App setup: module declarations, logging, and command registration.

use std::sync::OnceLock;

pub mod auth;
pub mod cache;
mod commands;
pub mod config;
pub mod crash_doctor;
pub mod download;
pub mod error;
mod extras;
pub mod http;
pub mod install;
mod instance;
pub mod java;
pub mod launch;
mod loaders;
pub mod meta;
mod mods;
pub mod packs;
pub mod paths;
pub mod progress;
pub mod skins;
pub mod time_machine;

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
            // The logger is set up before `tracing` itself, so failures are
            // printed to stderr instead of being logged.
            if let Err(error) = std::fs::create_dir_all(&log_dir) {
                eprintln!(
                    "could not create the log folder {}: {error}",
                    log_dir.display()
                );
            }
            let appender = tracing_appender::rolling::daily(&log_dir, "atomicmc.log");
            let (writer, guard) = tracing_appender::non_blocking(appender);
            if LOG_GUARD.set(guard).is_err() {
                eprintln!("the log file guard was already set; the log file may stop early");
            }
            Some(
                tracing_subscriber::fmt::layer()
                    .with_ansi(false)
                    .with_writer(writer),
            )
        }
        Err(error) => {
            eprintln!("could not resolve the launcher folder: {error}");
            None
        }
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
    // Create the launcher folders before anything else needs them. This runs
    // before the window opens, so the (blocking) disk work is harmless here.
    if let Err(error) = paths::create_folders() {
        eprintln!("could not create the launcher folders: {error}");
    }
    setup_logging();
    tracing::info!("{} starting up", paths::APP_NAME);

    // Load the saved settings before any request can run so the proxy,
    // mirrors and offline mode apply from the very first download.
    match paths::config_file() {
        Ok(file) => {
            let startup_config =
                tauri::async_runtime::block_on(config::load(&file)).unwrap_or_default();
            http::configure(&startup_config);
        }
        Err(error) => {
            tracing::warn!("could not locate config.json at startup: {error}");
        }
    }

    // The app is over when `run` returns an error (for example when the
    // webview cannot start). Report it instead of panicking.
    if let Err(error) = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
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
            commands::set_instance_icon,
            commands::read_instance_icon,
            commands::clear_instance_icon,
            commands::list_groups,
            commands::create_group,
            commands::rename_group,
            commands::delete_group,
            commands::set_instance_group,
            commands::install_version,
            commands::is_version_installed,
            commands::cancel_install,
            commands::list_accounts,
            commands::add_offline_account,
            commands::preview_offline_uuid,
            commands::remove_account,
            commands::set_default_account,
            commands::launch_instance,
            commands::kill_instance,
            commands::list_running_instances,
            commands::diagnose_last_run,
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
            commands::export_instance_mrpack,
            commands::list_worlds,
            commands::backup_world,
            commands::delete_world,
            commands::read_world_icon,
            commands::list_screenshots,
            commands::read_screenshot,
            commands::delete_screenshot,
            commands::list_servers,
            commands::save_servers,
            commands::list_resource_packs,
            commands::set_resource_pack_enabled,
            commands::list_shader_packs,
            commands::set_shader_pack_enabled,
            commands::remove_pack,
            commands::open_instance_path,
            commands::open_launcher_folder,
            commands::open_logs_folder,
            commands::check_for_update,
            commands::download_and_install_update,
            commands::restart_app
        ])
        .run(tauri::generate_context!())
    {
        // `tracing` may already be running, so log the failure as well.
        tracing::error!("the launcher stopped with an error: {error}");
        eprintln!("the launcher stopped with an error: {error}");
    }
}
