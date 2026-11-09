//! Launcher-wide default settings, stored in `config.json` in the root folder.
//!
//! These are the *defaults for newly created instances* (memory, extra JVM
//! arguments). Every instance can override them in its own settings dialog.
//! A missing `config.json` simply means "use the built-in defaults", and a
//! broken one falls back to the defaults too — settings must never block
//! launching the game.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::instance::{DEFAULT_MEMORY_MAX_MB, DEFAULT_MEMORY_MIN_MB};

/// The global default settings (see the module docs).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherConfig {
    /// Default minimum RAM for new instances, in megabytes.
    pub memory_min: u32,
    /// Default maximum RAM for new instances, in megabytes.
    pub memory_max: u32,
    /// Default extra JVM arguments for new instances (split by spaces).
    pub jvm_args: String,
}

/// The built-in defaults, also what a missing or broken `config.json` means.
impl Default for LauncherConfig {
    fn default() -> Self {
        Self {
            memory_min: DEFAULT_MEMORY_MIN_MB,
            memory_max: DEFAULT_MEMORY_MAX_MB,
            jvm_args: String::new(),
        }
    }
}

/// Checks the user-editable values before saving them.
fn validate(config: &LauncherConfig) -> Result<(), AppError> {
    if config.memory_min > config.memory_max {
        return Err(AppError::message(
            "Minimum memory cannot be larger than maximum memory",
        ));
    }
    Ok(())
}

/// Loads the settings from `config.json`; falls back to the defaults when
/// the file does not exist or cannot be understood (logged, not fatal).
pub async fn load(config_file: &Path) -> Result<LauncherConfig, AppError> {
    match tokio::fs::read_to_string(config_file).await {
        Ok(text) => match serde_json::from_str::<LauncherConfig>(&text) {
            Ok(config) => Ok(config),
            Err(error) => {
                tracing::warn!("config.json is broken, using the defaults: {error}");
                Ok(LauncherConfig::default())
            }
        },
        // A missing file is the normal first-run case, not an error.
        Err(_) => Ok(LauncherConfig::default()),
    }
}

/// Saves the settings to `config.json` (creating the folder if needed).
pub async fn save(config_file: &Path, config: &LauncherConfig) -> Result<(), AppError> {
    validate(config)?;
    if let Some(folder) = config_file.parent() {
        tokio::fs::create_dir_all(folder).await?;
    }
    let json = serde_json::to_string_pretty(config)?;
    tokio::fs::write(config_file, json).await?;
    tracing::info!("saved config.json");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn missing_config_file_means_defaults() {
        let temp = tempfile::tempdir().expect("temp dir");
        let file = temp.path().join("config.json");

        let config = load(&file).await.expect("missing file is not an error");
        assert_eq!(config, LauncherConfig::default());
    }

    #[tokio::test]
    async fn config_round_trips_through_the_file() {
        let temp = tempfile::tempdir().expect("temp dir");
        let file = temp.path().join("config.json");

        let config = LauncherConfig {
            memory_min: 1024,
            memory_max: 8192,
            jvm_args: "-XX:+UseG1GC".to_string(),
        };
        save(&file, &config).await.expect("save should work");

        let loaded = load(&file).await.expect("load should work");
        assert_eq!(loaded, config);
        // The file is JSON on disk (camelCase keys, like instance.json).
        let text = std::fs::read_to_string(&file).expect("config exists");
        assert!(text.contains("\"memoryMax\""));
    }

    #[tokio::test]
    async fn broken_config_file_falls_back_to_defaults() {
        let temp = tempfile::tempdir().expect("temp dir");
        let file = temp.path().join("config.json");
        std::fs::write(&file, "not json at all").expect("broken config");

        let config = load(&file).await.expect("broken file is not fatal");
        assert_eq!(config, LauncherConfig::default());
    }

    #[tokio::test]
    async fn saving_rejects_min_memory_above_max() {
        let temp = tempfile::tempdir().expect("temp dir");
        let file = temp.path().join("config.json");

        let config = LauncherConfig {
            memory_min: 8192,
            memory_max: 1024,
            jvm_args: String::new(),
        };
        let error = save(&file, &config)
            .await
            .expect_err("min > max must be refused");
        assert!(error.to_string().contains("Minimum memory"));
    }
}
