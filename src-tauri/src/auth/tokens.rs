//! Where account login tokens live.
//!
//! Tokens are secrets: they are kept in Windows Credential Manager through the
//! `keyring` crate and never written to `accounts.json`. The [`TokenStore`]
//! trait keeps the rest of the account code testable with an in-memory store.
//!
//! Keys are namespaced strings such as `authlib:<account uuid>`; the value is
//! whatever the caller serializes (for authlib accounts: a small JSON object
//! with the access token and client token).

use std::collections::HashMap;
use std::sync::Mutex;

use crate::error::AppError;

/// Service name every launcher credential is stored under.
pub const SERVICE_NAME: &str = "AtomicMC";

/// A small secret store keyed by a string. Implementations are shared across
/// async tasks, so they must be safe to move and share between threads.
pub trait TokenStore: Send + Sync {
    /// Returns the stored value, or `None` when the key does not exist.
    fn get(&self, key: &str) -> Result<Option<String>, AppError>;
    /// Stores (or replaces) the value for `key`.
    fn set(&self, key: &str, value: &str) -> Result<(), AppError>;
    /// Removes the value for `key`. Deleting a missing key is not an error.
    fn delete(&self, key: &str) -> Result<(), AppError>;
}

/// In-memory store used by the unit tests.
#[derive(Default)]
pub struct MemoryTokenStore {
    entries: Mutex<HashMap<String, String>>,
}

impl MemoryTokenStore {
    /// Creates an empty store.
    pub fn new() -> Self {
        Self::default()
    }
}

impl TokenStore for MemoryTokenStore {
    fn get(&self, key: &str) -> Result<Option<String>, AppError> {
        let entries = self
            .entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        Ok(entries.get(key).cloned())
    }

    fn set(&self, key: &str, value: &str) -> Result<(), AppError> {
        let mut entries = self
            .entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        entries.insert(key.to_string(), value.to_string());
        Ok(())
    }

    fn delete(&self, key: &str) -> Result<(), AppError> {
        let mut entries = self
            .entries
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        entries.remove(key);
        Ok(())
    }
}

/// Token store backed by Windows Credential Manager (the `keyring` crate).
pub struct CredentialManagerStore;

impl CredentialManagerStore {
    /// Creates a store that talks to the operating system's credential vault.
    pub fn new() -> Self {
        Self
    }

    /// Builds the keyring entry for `key` under the launcher service name.
    fn entry(key: &str) -> Result<keyring::Entry, AppError> {
        keyring::Entry::new(SERVICE_NAME, key)
            .map_err(|error| AppError::message(format!("Could not open the credential store: {error}")))
    }
}

impl Default for CredentialManagerStore {
    fn default() -> Self {
        Self::new()
    }
}

impl TokenStore for CredentialManagerStore {
    fn get(&self, key: &str) -> Result<Option<String>, AppError> {
        let entry = Self::entry(key)?;
        match entry.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(AppError::message(format!(
                "Could not read the credential store: {error}"
            ))),
        }
    }

    fn set(&self, key: &str, value: &str) -> Result<(), AppError> {
        let entry = Self::entry(key)?;
        entry.set_password(value).map_err(|error| {
            AppError::message(format!("Could not save to the credential store: {error}"))
        })
    }

    fn delete(&self, key: &str) -> Result<(), AppError> {
        let entry = Self::entry(key)?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(AppError::message(format!(
                "Could not delete from the credential store: {error}"
            ))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn memory_store_keeps_replaces_and_deletes_values() {
        let store = MemoryTokenStore::new();
        assert_eq!(store.get("authlib:one").expect("get"), None);
        store.set("authlib:one", "first").expect("set");
        assert_eq!(
            store.get("authlib:one").expect("get"),
            Some("first".to_string())
        );
        store.set("authlib:one", "second").expect("replace");
        assert_eq!(
            store.get("authlib:one").expect("get"),
            Some("second".to_string())
        );
        store.delete("authlib:one").expect("delete");
        // Deleting a missing key is allowed.
        store.delete("authlib:one").expect("delete again");
        assert_eq!(store.get("authlib:one").expect("get"), None);
    }
}
