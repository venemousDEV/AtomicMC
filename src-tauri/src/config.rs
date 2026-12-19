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
use crate::time_machine;

/// Rewrites the start of a download address so a mirror can serve the same
/// file. Mirrors are only tried for files with a known hash, so a mirror that
/// serves wrong bytes is detected and skipped.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MirrorRule {
    /// The start of the address to replace (for example `https://cdn.modrinth.com`).
    pub from: String,
    /// What to put in its place (for example `https://mirror.example.com`).
    pub to: String,
}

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
    /// How much of each instance the Time Machine saves by default.
    #[serde(default)]
    pub time_machine_scope: time_machine::Scope,
    /// URL rewrite rules tried before the original download address.
    #[serde(default)]
    pub download_mirrors: Vec<MirrorRule>,
    /// Optional proxy for every download (`http://`, `https://` or `socks5://`).
    #[serde(default)]
    pub proxy_url: Option<String>,
    /// When on, the launcher never downloads anything and only uses files
    /// that are already on disk.
    #[serde(default)]
    pub offline_mode: bool,
}

/// The built-in defaults, also what a missing or broken `config.json` means.
impl Default for LauncherConfig {
    fn default() -> Self {
        Self {
            memory_min: DEFAULT_MEMORY_MIN_MB,
            memory_max: DEFAULT_MEMORY_MAX_MB,
            jvm_args: String::new(),
            time_machine_scope: time_machine::Scope::ModsAndConfigs,
            download_mirrors: Vec::new(),
            proxy_url: None,
            offline_mode: false,
        }
    }
}

/// Whether a proxy address uses a scheme the HTTP client understands.
fn is_supported_proxy(proxy: &str) -> bool {
    let lower = proxy.to_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("socks5://")
}

/// Checks the user-editable values before saving them.
fn validate(config: &LauncherConfig) -> Result<(), AppError> {
    if config.memory_min > config.memory_max {
        return Err(AppError::message(
            "Minimum memory cannot be larger than maximum memory",
        ));
    }
    let proxy = config.proxy_url.as_deref().map(str::trim).unwrap_or("");
    if !proxy.is_empty() && !is_supported_proxy(proxy) {
        return Err(AppError::message(
            "The proxy address must start with http://, https:// or socks5://",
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
    // Whitespace around the proxy address is not meaningful, and an empty
    // address means "no proxy", so it is stored as null.
    let mut stored = config.clone();
    stored.proxy_url = stored
        .proxy_url
        .map(|proxy| proxy.trim().to_string())
        .filter(|proxy| !proxy.is_empty());
    validate(&stored)?;
    if let Some(folder) = config_file.parent() {
        tokio::fs::create_dir_all(folder).await?;
    }
    let json = serde_json::to_string_pretty(&stored)?;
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
            ..Default::default()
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
            ..Default::default()
        };
        let error = save(&file, &config)
            .await
            .expect_err("min > max must be refused");
        assert!(error.to_string().contains("Minimum memory"));
    }

    #[tokio::test]
    async fn old_config_without_new_fields_loads_with_defaults() {
        // `config.json` written before this feature must keep loading: new
        // fields are added with `#[serde(default)]`, not made required.
        let temp = tempfile::tempdir().expect("temp dir");
        let file = temp.path().join("config.json");
        std::fs::write(
            &file,
            r#"{"memoryMin":512,"memoryMax":4096,"jvmArgs":""}"#,
        )
        .expect("old config");

        let config = load(&file).await.expect("old config should load");
        assert_eq!(
            config.time_machine_scope,
            crate::time_machine::Scope::ModsAndConfigs
        );
        assert!(config.download_mirrors.is_empty());
        assert_eq!(config.proxy_url, None);
        assert!(!config.offline_mode);
    }

    #[tokio::test]
    async fn proxy_url_must_be_http_https_or_socks5() {
        let temp = tempfile::tempdir().expect("temp dir");
        let file = temp.path().join("config.json");
        let mut config = LauncherConfig::default();

        // Both supported forms are accepted and saved unchanged.
        for proxy in ["http://127.0.0.1:8080", "socks5://127.0.0.1:1080"] {
            config.proxy_url = Some(proxy.to_string());
            save(&file, &config)
                .await
                .expect("a supported proxy address should save");
            assert_eq!(load(&file).await.unwrap().proxy_url.as_deref(), Some(proxy));
        }

        // Anything else is refused with a message about the proxy.
        config.proxy_url = Some("ftp://x".to_string());
        let error = save(&file, &config)
            .await
            .expect_err("ftp is not a supported proxy");
        assert!(error.to_string().to_lowercase().contains("proxy"));
    }

    #[tokio::test]
    async fn empty_proxy_url_is_treated_as_none() {
        let temp = tempfile::tempdir().expect("temp dir");
        let file = temp.path().join("config.json");
        let mut config = LauncherConfig::default();

        // Whitespace means "no proxy", so it is stored as null instead of an
        // empty string the download code would have to keep checking for.
        config.proxy_url = Some("   ".to_string());
        save(&file, &config).await.expect("empty proxy should save");

        let loaded = load(&file).await.expect("config should load");
        assert_eq!(loaded.proxy_url, None);
    }
}
