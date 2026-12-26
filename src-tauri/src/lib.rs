//! App setup: module declarations, logging, and command registration.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use tauri::{Listener, Manager};

use crate::error::AppError;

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
pub mod shortcut;
pub mod sharing;
pub mod skin_apply;
pub mod skin_server;
pub mod snapshots;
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

/// Instance navigation requested before the frontend page finished loading.
#[derive(Default)]
struct PendingNavigation {
    /// Whether the main webview has reached its first finished page load.
    loaded: AtomicBool,
    /// Instance id to open once the page is ready.
    pending: Mutex<Option<String>>,
}

impl PendingNavigation {
    /// The script that switches the hash router to an instance's Overview tab.
    /// The id is always a validated UUID, so embedding it in the script is safe.
    fn script(id: &str) -> String {
        format!("window.location.hash = '#/instances/{id}/overview';")
    }

    /// Opens an instance page now when the page is loaded, or after the next
    /// finished page load otherwise.
    fn request_instance(&self, app: &tauri::AppHandle, id: &str) {
        let mut pending = self.pending.lock().unwrap_or_else(|p| p.into_inner());
        *pending = Some(id.to_string());
        if self.loaded.load(Ordering::Acquire) {
            if let Some(next) = pending.take() {
                Self::navigate(app, &next);
            }
        }
    }

    /// Runs the navigation script in the main window.
    fn navigate(app: &tauri::AppHandle, id: &str) {
        match app.get_webview_window("main") {
            Some(window) => {
                if let Err(error) = window.eval(Self::script(id)) {
                    tracing::warn!("could not open the instance page: {error}");
                }
            }
            None => tracing::warn!("could not find the main window to open an instance page"),
        }
    }
}

/// Shows and focuses the main window.
fn show_main_window(app: &tauri::AppHandle) {
    match app.get_webview_window("main") {
        Some(window) => {
            let _ = window.unminimize();
            let _ = window.show();
            if let Err(error) = window.set_focus() {
                tracing::warn!("could not focus the main window: {error}");
            }
        }
        None => tracing::warn!("could not find the main window"),
    }
}

/// Starts the game for a desktop shortcut with the default account. When
/// `exit_when_done` is set, the launcher process closes as soon as the game
/// exits, so a shortcut launch leaves no hidden launcher running.
async fn launch_shortcut_game(
    app: &tauri::AppHandle,
    instance_id: &str,
    exit_when_done: bool,
) -> Result<(), AppError> {
    let instances_dir = paths::instances_dir()?;
    let instance = instance::get(&instances_dir, instance_id).await?;
    let stored = auth::load(&paths::accounts_file()?).await?;
    let account = auth::select(&stored, None)?;

    let listener = if exit_when_done {
        let handle = app.clone();
        let wanted = instance_id.to_string();
        Some(app.listen("game-exited", move |event| {
            let matches = serde_json::from_str::<serde_json::Value>(event.payload())
                .ok()
                .and_then(|value| {
                    value
                        .get("instanceId")
                        .and_then(|id| id.as_str())
                        .map(|id| id == wanted)
                })
                .unwrap_or(false);
            if matches {
                tracing::info!("game {wanted} exited; closing the shortcut launcher");
                handle.exit(0);
            }
        }))
    } else {
        None
    };

    match launch::launch_instance(&instances_dir, &instance, &account, app).await {
        Ok(_pid) => Ok(()),
        Err(error) => {
            if let Some(listener_id) = listener {
                app.unlisten(listener_id);
            }
            Err(error)
        }
    }
}

/// Handles a `--launch <id>` request from a fresh process or the
/// single-instance callback. Failures show the main window on the instance's
/// page so the user can see what needs fixing.
fn launch_from_shortcut(
    app: tauri::AppHandle,
    instance_id: String,
    exit_when_done: bool,
    navigation: Arc<PendingNavigation>,
) {
    tauri::async_runtime::spawn(async move {
        if let Err(error) = launch_shortcut_game(&app, &instance_id, exit_when_done).await {
            tracing::error!(
                "could not launch instance {instance_id} for a desktop shortcut: {error}"
            );
            navigation.request_instance(&app, &instance_id);
            show_main_window(&app);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let startup_launch = shortcut::parse_launch_arg(&args);
    let navigation = Arc::new(PendingNavigation::default());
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
    let plugin_navigation = Arc::clone(&navigation);
    let page_navigation = Arc::clone(&navigation);
    let setup_navigation = Arc::clone(&navigation);
    if let Err(error) = tauri::Builder::default()
        // First, so a shortcut double-click reaches the running launcher
        // before any other startup work starts a second copy.
        .plugin(tauri_plugin_single_instance::init(
            move |app, args, _cwd| match shortcut::parse_launch_arg(&args) {
                Some(instance_id) => launch_from_shortcut(
                    app.clone(),
                    instance_id,
                    false,
                    Arc::clone(&plugin_navigation),
                ),
                None => show_main_window(app),
            },
        ))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_page_load(move |webview, payload| {
            if webview.label() != "main"
                || payload.event() != tauri::webview::PageLoadEvent::Finished
            {
                return;
            }
            page_navigation.loaded.store(true, Ordering::Release);
            let pending = page_navigation
                .pending
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .take();
            if let Some(id) = pending {
                if let Err(error) = webview.eval(PendingNavigation::script(&id)) {
                    tracing::warn!("could not open the instance page after loading: {error}");
                }
            }
        })
        .setup(move |app| {
            match startup_launch {
                Some(instance_id) => launch_from_shortcut(
                    app.handle().clone(),
                    instance_id,
                    true,
                    Arc::clone(&setup_navigation),
                ),
                None => show_main_window(app.handle()),
            }
            Ok(())
        })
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
            commands::list_snapshots,
            commands::create_snapshot,
            commands::restore_snapshot,
            commands::delete_snapshot,
            commands::time_machine_usage,
            commands::delete_instance,
            commands::duplicate_instance,
            commands::create_instance_shortcut,
            commands::set_instance_icon,
            commands::read_instance_icon,
            commands::clear_instance_icon,
            commands::list_groups,
            commands::create_group,
            commands::rename_group,
            commands::delete_group,
            commands::set_instance_group,
            commands::list_sync_groups,
            commands::create_sync_group,
            commands::set_instance_sync,
            commands::delete_sync_group,
            commands::install_version,
            commands::is_version_installed,
            commands::cancel_install,
            commands::list_accounts,
            commands::add_offline_account,
            commands::add_authlib_account,
            commands::preview_offline_uuid,
            commands::remove_account,
            commands::set_default_account,
            commands::list_skins,
            commands::import_skin,
            commands::rename_skin,
            commands::set_skin_model,
            commands::delete_skin,
            commands::read_skin_png,
            commands::list_skin_assignments,
            commands::set_account_skin,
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
