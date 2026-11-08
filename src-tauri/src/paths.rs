//! All launcher data folders live in one place: this module.
//!
//! The root folder is `<OS app data dir>/AtomicMC` (on Windows that is
//! `%APPDATA%\AtomicMC`). Every other path (config file, caches,
//! instances) is derived from it. Accessors create their folders on first
//! use, so the launcher works on a fresh computer without a setup step.

use std::path::PathBuf;

use crate::error::AppError;

/// Launcher display name and data folder name, defined in one place.
pub const APP_NAME: &str = "AtomicMC";

/// Returns the launcher root folder, creating it on first call.
pub fn root_dir() -> Result<PathBuf, AppError> {
    // `%APPDATA%` on Windows; dirs also supports macOS/Linux for later.
    let base = dirs::data_dir()
        .ok_or_else(|| AppError::message("Could not find the OS app data folder (%APPDATA%)"))?;
    let root = base.join(APP_NAME);
    std::fs::create_dir_all(&root)?;
    Ok(root)
}

/// Returns a sub folder of the root, creating it on first call.
fn sub_dir(name: &str) -> Result<PathBuf, AppError> {
    let dir = root_dir()?.join(name);
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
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

/// Returns the path of `accounts.json` (the file itself; root is created).
pub fn accounts_file() -> Result<PathBuf, AppError> {
    Ok(root_dir()?.join("accounts.json"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn root_is_the_app_data_folder_plus_app_name() {
        let root = root_dir().expect("root dir should resolve in tests");
        assert!(root.ends_with(APP_NAME));
    }
}
