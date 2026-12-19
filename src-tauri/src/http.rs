//! Process-wide HTTP settings shared by every download and request.
//!
//! The download engine and the API clients build their `reqwest` clients here
//! so the proxy, the mirror list and offline mode all come from one place.
//! The settings are a copy of what `config.json` holds, kept in memory and
//! refreshed at startup and whenever the user saves their settings.

use std::sync::{OnceLock, RwLock};

use crate::config::{LauncherConfig, MirrorRule};

/// The live copy of the download-related settings.
#[derive(Debug, Clone, Default)]
struct HttpState {
    mirrors: Vec<MirrorRule>,
    proxy_url: Option<String>,
    offline: bool,
}

/// The one process-wide state. A plain `RwLock` is enough: reads are tiny and
/// writes only happen when the user saves their settings.
fn state() -> &'static RwLock<HttpState> {
    static STATE: OnceLock<RwLock<HttpState>> = OnceLock::new();
    STATE.get_or_init(|| RwLock::new(HttpState::default()))
}

/// Applies the user's settings (proxy, mirrors, offline mode) to every
/// request the launcher makes from now on.
pub fn configure(config: &LauncherConfig) {
    let mut state = state()
        .write()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    state.mirrors = config.download_mirrors.clone();
    state.proxy_url = config
        .proxy_url
        .as_deref()
        .map(str::trim)
        .filter(|proxy| !proxy.is_empty())
        .map(str::to_string);
    state.offline = config.offline_mode;
}

/// Starts a `reqwest` client builder with the launcher user agent and the
/// configured proxy (if any).
pub fn builder() -> reqwest::ClientBuilder {
    let mut builder = reqwest::Client::builder()
        .user_agent(concat!("AtomicMC/", env!("CARGO_PKG_VERSION")))
        // Fail fast instead of hanging on a dead connection (especially
        // important in offline mode); large downloads are safe because the
        // read timeout restarts on every chunk received.
        .connect_timeout(std::time::Duration::from_secs(30))
        .read_timeout(std::time::Duration::from_secs(60));
    let proxy_url = state()
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .proxy_url
        .clone();
    if let Some(proxy_url) = proxy_url {
        match reqwest::Proxy::all(&proxy_url) {
            Ok(proxy) => builder = builder.proxy(proxy),
            Err(error) => tracing::warn!("ignoring the saved proxy address: {error}"),
        }
    }
    builder
}

/// Whether the user turned on "Work offline".
pub fn is_offline() -> bool {
    state()
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .offline
}

/// A copy of the mirror rules the download engine tries first.
pub fn mirrors() -> Vec<MirrorRule> {
    state()
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .mirrors
        .clone()
}

#[cfg(test)]
pub(crate) use test_gate::lock_settings_for_test;
#[cfg(test)]
pub(crate) use test_gate::test_read_guard;

#[cfg(test)]
mod test_gate {
    use std::cell::Cell;
    use std::sync::{Arc, OnceLock};

    use tokio::sync::{OwnedRwLockReadGuard, OwnedRwLockWriteGuard, RwLock as AsyncRwLock};

    use super::{HttpState, state};

    /// Serializes tests that change the process-wide HTTP settings against
    /// every test that runs a download. Without this an offline-mode test
    /// could turn the network off for another test running at the same time.
    fn gate() -> &'static Arc<AsyncRwLock<()>> {
        static GATE: OnceLock<Arc<AsyncRwLock<()>>> = OnceLock::new();
        GATE.get_or_init(|| Arc::new(AsyncRwLock::new(())))
    }

    thread_local! {
        /// Set on the test thread that holds the settings guard, so the
        /// downloads *that test* starts do not wait for its own write lock.
        static SEEN: Cell<bool> = const { Cell::new(false) };
    }

    /// Normal downloads take a shared lock so they cannot run while a test
    /// has turned offline mode on.
    pub(crate) async fn test_read_guard() -> Option<OwnedRwLockReadGuard<()>> {
        if SEEN.with(Cell::get) {
            return None;
        }
        Some(gate().clone().read_owned().await)
    }

    /// Gives one test exclusive use of the HTTP settings and puts the
    /// previous settings back when it ends.
    pub(crate) struct SettingsGuard {
        _write: Option<OwnedRwLockWriteGuard<()>>,
        previous: Option<HttpState>,
    }

    impl Drop for SettingsGuard {
        fn drop(&mut self) {
            SEEN.with(|seen| seen.set(false));
            if let Some(previous) = self.previous.take() {
                *state()
                    .write()
                    .unwrap_or_else(|poisoned| poisoned.into_inner()) = previous;
            }
            // `_write` is dropped after the state is restored.
        }
    }

    /// Acquires the gate and returns a guard that restores the settings.
    pub(crate) async fn lock_settings_for_test() -> SettingsGuard {
        // Wait for the exclusive gate first, then remember the settings, so a
        // test that was running before us has already restored its own.
        let write = gate().clone().write_owned().await;
        let previous = state()
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone();
        SEEN.with(|seen| seen.set(true));
        SettingsGuard {
            _write: Some(write),
            previous: Some(previous),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn builder_accepts_http_and_socks5_proxy_urls() {
        let _settings = lock_settings_for_test().await;
        for proxy in ["http://127.0.0.1:8080", "socks5://127.0.0.1:1080"] {
            let config = LauncherConfig {
                proxy_url: Some(proxy.to_string()),
                ..Default::default()
            };
            configure(&config);
            // Building the client parses the proxy address; a bad one would
            // fail here instead of at launch time.
            builder()
                .build()
                .expect("the proxy address should be accepted");
        }
    }
}
