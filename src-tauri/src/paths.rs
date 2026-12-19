//! All launcher data folders live in one place: this module.
//!
//! The root folder is `<OS app data dir>/AtomicMC` (on Windows that is
//! `%APPDATA%\AtomicMC`). Every other path (config file, caches,
//! instances) is derived from it.
//!
//! The path helpers are *pure*: they only work out where a file lives and
//! never touch the disk. That way calling them from async code cannot block
//! the UI. The folders themselves are created by [`create_folders`] once at
//! startup, and by the modules that write into them (with `tokio::fs`).

use std::path::PathBuf;

use crate::error::AppError;

/// Launcher display name and data folder name, defined in one place.
pub const APP_NAME: &str = "AtomicMC";

/// The folders inside the root that the launcher uses.
const FOLDER_NAMES: &[&str] = &[
    "meta",
    "libraries",
    "assets",
    "versions",
    "runtimes",
    "instances",
    "timemachine",
    "skins",
    "shared",
    "tools",
];

/// Returns the launcher root folder (`%APPDATA%/AtomicMC` on Windows).
///
/// This only calculates the path; it does not create anything.
pub fn root_dir() -> Result<PathBuf, AppError> {
    // `%APPDATA%` on Windows; dirs also supports macOS/Linux for later.
    let base = dirs::data_dir()
        .ok_or_else(|| AppError::message("Could not find the OS app data folder (%APPDATA%)"))?;
    Ok(base.join(APP_NAME))
}

/// Creates the launcher root folder and the standard sub folders.
///
/// This is the only function in this module that touches the disk. It runs
/// once at startup, before the window opens, where blocking is fine. Later
/// writes create the folders they need with the async file system, so no
/// async code ever waits for the disk here.
pub fn create_folders() -> Result<(), AppError> {
    let root = root_dir()?;
    std::fs::create_dir_all(&root)?;
    for name in FOLDER_NAMES {
        std::fs::create_dir_all(root.join(name))?;
    }
    Ok(())
}

/// Returns a sub folder of the root (the folder itself is not created here).
fn sub_dir(name: &str) -> Result<PathBuf, AppError> {
    Ok(root_dir()?.join(name))
}

/// Returns the path of `config.json` (the file itself; parent is created).
pub fn config_file() -> Result<PathBuf, AppError> {
    Ok(root_dir()?.join("config.json"))
}

/// Returns the `meta/` folder (cached Mojang manifests and version JSONs).
pub fn meta_dir() -> Result<PathBuf, AppError> {
    sub_dir("meta")
}

/// Returns the `libraries/` folder (Minecraft library jars).
pub fn libraries_dir() -> Result<PathBuf, AppError> {
    sub_dir("libraries")
}

/// Returns the `assets/` folder (Minecraft asset index and sounds, ...).
pub fn assets_dir() -> Result<PathBuf, AppError> {
    sub_dir("assets")
}

/// Returns the `versions/` folder (per-version jars and downloaded JSONs).
pub fn versions_dir() -> Result<PathBuf, AppError> {
    sub_dir("versions")
}

/// Returns the `runtimes/` folder (downloaded Java runtimes).
pub fn runtimes_dir() -> Result<PathBuf, AppError> {
    sub_dir("runtimes")
}

/// Returns the `instances/` folder (one sub folder per game instance).
pub fn instances_dir() -> Result<PathBuf, AppError> {
    sub_dir("instances")
}

/// Returns the `logs/` folder (the launcher's log files).
///
/// The folder is created by `setup_logging` at startup; this only works out
/// where it lives.
pub fn logs_dir() -> Result<PathBuf, AppError> {
    sub_dir("logs")
}

/// Returns the `timemachine/` folder (snapshots of every instance).
pub fn time_machine_dir() -> Result<PathBuf, AppError> {
    sub_dir("timemachine")
}

/// Returns the `skins/` folder (the local skin library).
pub fn skins_dir() -> Result<PathBuf, AppError> {
    sub_dir("skins")
}

/// Returns the `shared/` folder (folders shared between instances).
pub fn shared_dir() -> Result<PathBuf, AppError> {
    sub_dir("shared")
}

/// Returns the `tools/` folder (small helper programs like authlib-injector).
pub fn tools_dir() -> Result<PathBuf, AppError> {
    sub_dir("tools")
}

/// Returns the path of `sync.json` (the cross-instance sharing groups).
pub fn sync_file() -> Result<PathBuf, AppError> {
    Ok(root_dir()?.join("sync.json"))
}

/// Returns the path of `skin_assignments.json` (which skin each account uses).
pub fn skin_assignments_file() -> Result<PathBuf, AppError> {
    Ok(root_dir()?.join("skin_assignments.json"))
}

/// Returns the path of `accounts.json` (the file itself; root is created).
pub fn accounts_file() -> Result<PathBuf, AppError> {
    Ok(root_dir()?.join("accounts.json"))
}

/// Returns the path of `groups.json` (the ordered list of instance groups).
pub fn groups_file() -> Result<PathBuf, AppError> {
    Ok(root_dir()?.join("groups.json"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn root_is_the_app_data_folder_plus_app_name() {
        let root = root_dir().expect("root dir should resolve in tests");
        assert!(root.ends_with(APP_NAME));
    }

    #[test]
    fn sub_folders_live_inside_the_root() {
        let root = root_dir().expect("root dir should resolve in tests");
        for name in FOLDER_NAMES {
            let folder = sub_dir(name).expect("sub folder should resolve in tests");
            assert_eq!(folder.parent(), Some(root.as_path()));
            assert_eq!(
                folder.file_name().and_then(|name| name.to_str()),
                Some(*name)
            );
        }
    }

    #[test]
    fn new_folders_live_inside_the_root() {
        // The features added later keep their data in the same root folder,
        // so a backup of the launcher folder still contains everything.
        let root = root_dir().expect("root dir should resolve in tests");
        let folders: [(&str, Result<PathBuf, AppError>); 4] = [
            ("timemachine", time_machine_dir()),
            ("skins", skins_dir()),
            ("shared", shared_dir()),
            ("tools", tools_dir()),
        ];
        for (name, path) in folders {
            let path = path.expect("folder should resolve in tests");
            assert_eq!(path.parent(), Some(root.as_path()));
            assert_eq!(path.file_name().and_then(|part| part.to_str()), Some(name));
        }

        // The two files sit directly in the root folder as well.
        let files: [(&str, Result<PathBuf, AppError>); 2] = [
            ("sync.json", sync_file()),
            ("skin_assignments.json", skin_assignments_file()),
        ];
        for (name, path) in files {
            let path = path.expect("file should resolve in tests");
            assert_eq!(path.parent(), Some(root.as_path()));
            assert_eq!(path.file_name().and_then(|part| part.to_str()), Some(name));
        }
    }
}
