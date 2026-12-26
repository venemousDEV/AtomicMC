//! Accounts: offline accounts now, Microsoft accounts in a later phase.
//!
//! Every account is one [`Account`]: a `type`, a `username`, a `uuid` and a
//! per-type `data` field. Offline accounts need nothing beyond the name, so
//! their `data` is empty; a Microsoft account will later carry its profile
//! data there (login tokens stay in Windows Credential Manager, never in
//! `accounts.json`).
//!
//! Accounts live in one JSON file in the launcher root:
//!
//! ```json
//! {
//!   "default": "b50ad385-829d-3141-a216-7e7d7539ba7f",
//!   "accounts": [
//!     {
//!       "type": "offline",
//!       "username": "Notch",
//!       "uuid": "b50ad385-829d-3141-a216-7e7d7539ba7f",
//!       "data": { "kind": "offline" }
//!     }
//!   ]
//! }
//! ```
//!
//! The `uuid` is an account's identity: `set_default` and `remove` take it.
//! Every function takes the file path instead of resolving it itself, so the
//! unit tests can use a temporary file and the commands pass
//! `paths::accounts_file()` (same pattern as the `instance` module).

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::error::AppError;

pub mod authlib;
pub mod tokens;

use tokens::TokenStore;

/// Shortest allowed username, like Mojang accounts (vanilla rule).
const USERNAME_MIN_LEN: usize = 3;
/// Longest allowed username, like Mojang accounts (vanilla rule).
const USERNAME_MAX_LEN: usize = 16;

/// What kind of account this is. Microsoft accounts are added in a later
/// phase; the enum already exists so stored files and the frontend only ever
/// need one shape.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AccountType {
    /// No login: a local name with a generated UUID.
    Offline,
    /// A Microsoft/Xbox Live account (not implemented yet).
    Microsoft,
    /// An authlib-injector account such as Ely.by.
    Authlib,
}

/// Data that only some account types have.
///
/// Offline accounts carry nothing, but the field exists so more account
/// types can be added without changing the [`Account`] shape.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AccountData {
    /// Offline accounts have no extra data.
    #[default]
    Offline,
    /// Authlib-injector accounts remember which account server they use.
    Authlib {
        /// API root, e.g. `https://authserver.ely.by/api/authlib-injector`.
        api_root: String,
    },
}

/// One stored account (one entry of `accounts.json`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Account {
    /// Account kind; stored as the `type` field.
    #[serde(rename = "type")]
    pub kind: AccountType,
    /// The name the game shows and sends to servers.
    pub username: String,
    /// The account's UUID (for offline accounts: derived from the name).
    pub uuid: String,
    /// Extra fields that depend on `kind` (empty for offline accounts).
    #[serde(default)]
    pub data: AccountData,
}

/// The whole `accounts.json` file: the accounts plus which one is default.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct AccountsFile {
    /// UUID of the default account, if the user picked one.
    #[serde(default)]
    pub default: Option<String>,
    /// Every stored account, in the order they were added.
    #[serde(default)]
    pub accounts: Vec<Account>,
}

/// Checks an offline username: 3-16 characters, only letters, digits and
/// underscores (the vanilla rule, see AGENTS.md).
pub fn validate_username(username: &str) -> Result<(), AppError> {
    let length = username.chars().count();
    if !(USERNAME_MIN_LEN..=USERNAME_MAX_LEN).contains(&length) {
        return Err(AppError::message(format!(
            "Usernames must be {USERNAME_MIN_LEN} to {USERNAME_MAX_LEN} characters long"
        )));
    }
    if let Some(bad) = username
        .chars()
        .find(|character| !(character.is_ascii_alphanumeric() || *character == '_'))
    {
        return Err(AppError::message(format!(
            "Username '{username}' contains '{bad}'; only letters, digits and underscores are allowed"
        )));
    }
    Ok(())
}

/// The vanilla offline UUID of `username`.
///
/// Java computes `UUID.nameUUIDFromBytes("OfflinePlayer:" + name)`, which is
/// a version 3 (MD5) UUID: the MD5 of those bytes with the version and
/// variant bits set. Doing it the same way means offline servers recognise
/// the player's data exactly like vanilla would.
pub fn offline_uuid(username: &str) -> String {
    let mut bytes = md5::compute(format!("OfflinePlayer:{username}").as_bytes()).0;
    // Version 3 in the high nibble of byte 6, RFC 4122 variant in byte 8.
    bytes[6] = (bytes[6] & 0x0f) | 0x30;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    uuid::Uuid::from_bytes(bytes).to_string()
}

/// Reads `accounts.json`; a missing file simply means "no accounts yet".
pub async fn load(file: &Path) -> Result<AccountsFile, AppError> {
    match fs::read_to_string(file).await {
        Ok(text) => Ok(serde_json::from_str(&text)?),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(AccountsFile::default()),
        Err(error) => Err(AppError::Io(error)),
    }
}

/// Writes `accounts.json` as pretty JSON (human-readable, like instance.json).
async fn save(file: &Path, stored: &AccountsFile) -> Result<(), AppError> {
    // The launcher's root folder may not exist yet (first run).
    if let Some(folder) = file.parent() {
        tokio::fs::create_dir_all(folder).await?;
    }
    let json = serde_json::to_string_pretty(stored)?;
    fs::write(file, json).await?;
    Ok(())
}

/// Picks the account to use: the one with `uuid`, or the default account
/// when `uuid` is `None`/empty. Returns a readable error when there is
/// nothing to pick.
pub fn select(stored: &AccountsFile, uuid: Option<&str>) -> Result<Account, AppError> {
    match uuid.filter(|id| !id.is_empty()) {
        Some(id) => stored
            .accounts
            .iter()
            .find(|account| account.uuid == id)
            .cloned()
            .ok_or_else(|| AppError::message(format!("Account '{id}' was not found"))),
        None => stored
            .default
            .as_deref()
            .and_then(|id| stored.accounts.iter().find(|account| account.uuid == id))
            .cloned()
            .ok_or_else(|| {
                AppError::message(
                    "No account is selected. Add an offline account on the Accounts page first.",
                )
            }),
    }
}

/// Adds an offline account and returns it. The first account automatically
/// becomes the default one.
pub async fn add_offline(file: &Path, username: &str) -> Result<Account, AppError> {
    validate_username(username)?;

    let mut stored = load(file).await?;
    let uuid = offline_uuid(username);
    if stored.accounts.iter().any(|account| account.uuid == uuid) {
        return Err(AppError::message(format!(
            "An offline account named '{username}' already exists"
        )));
    }

    let account = Account {
        kind: AccountType::Offline,
        username: username.to_string(),
        uuid: uuid.clone(),
        data: AccountData::Offline,
    };
    stored.accounts.push(account.clone());
    if stored.default.is_none() {
        stored.default = Some(uuid);
    }
    save(file, &stored).await?;
    tracing::info!("added offline account '{username}'");
    Ok(account)
}

/// The token-store key for one authlib account. Tokens never go into
/// `accounts.json`; they live in the OS credential vault under this key.
pub fn authlib_token_key(uuid: &str) -> String {
    format!("authlib:{uuid}")
}

/// Tokens saved for one authlib account (serialized into the credential store).
#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredAuthlibTokens {
    access_token: String,
    client_token: String,
}

/// What launching an authlib account needs: a fresh access token, the account
/// server's API root and the authlib-injector jar.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuthlibLaunch {
    pub access_token: String,
    pub api_root: String,
    pub injector: PathBuf,
}

/// Signs in to an authlib-injector account server (Ely.by by default), saves
/// the tokens in `store` and stores the account in `accounts.json`. Adding
/// the same profile again updates its stored details and signs it back in.
pub async fn add_authlib(
    file: &Path,
    store: &dyn TokenStore,
    client: &reqwest::Client,
    api_root: &str,
    username: &str,
    password: &str,
) -> Result<Account, AppError> {
    let username = username.trim();
    if username.is_empty() {
        return Err(AppError::message("Enter your username or email"));
    }
    if password.is_empty() {
        return Err(AppError::message("Enter your password"));
    }
    let trimmed_root = api_root.trim().trim_end_matches('/');
    let api_root = if trimmed_root.is_empty() {
        authlib::ELY_BY_API_ROOT
    } else {
        trimmed_root
    };

    let client_token = uuid::Uuid::new_v4().to_string();
    let session = authlib::login(client, api_root, username, password, &client_token).await?;
    // The server's profile id is 32 hex characters; format it with dashes so
    // the game and the rest of the launcher see a normal UUID.
    let uuid = uuid::Uuid::parse_str(session.profile_id.trim())
        .map_err(|_| AppError::message("The account server returned an invalid profile id"))?
        .to_string();

    let tokens = StoredAuthlibTokens {
        access_token: session.access_token,
        client_token,
    };
    store.set(&authlib_token_key(&uuid), &serde_json::to_string(&tokens)?)?;

    let account = Account {
        kind: AccountType::Authlib,
        username: session.profile_name,
        uuid: uuid.clone(),
        data: AccountData::Authlib {
            api_root: api_root.to_string(),
        },
    };

    let mut stored = load(file).await?;
    // Signing in to a profile that is already stored updates it (and its
    // tokens above), so re-login after an expired session just works.
    if let Some(existing) = stored.accounts.iter_mut().find(|entry| entry.uuid == uuid) {
        *existing = account.clone();
    } else {
        stored.accounts.push(account.clone());
    }
    if stored.default.is_none() {
        stored.default = Some(uuid);
    }
    save(file, &stored).await?;
    tracing::info!("added authlib account '{}'", account.username);
    Ok(account)
}

/// Refreshes an authlib account's token and makes sure the injector jar is
/// present, ready for launching. A failed refresh means the user has to sign
/// in again ("Sign in to this account again").
pub async fn prepare_authlib_launch(
    client: &reqwest::Client,
    store: &dyn TokenStore,
    tools_dir: &Path,
    account: &Account,
) -> Result<AuthlibLaunch, AppError> {
    let api_root = match &account.data {
        AccountData::Authlib { api_root } => api_root.clone(),
        _ => return Err(AppError::message("Sign in to this account again")),
    };
    let sign_in_again = || AppError::message("Sign in to this account again");
    let key = authlib_token_key(&account.uuid);
    let raw = store.get(&key)?.ok_or_else(sign_in_again)?;
    let tokens: StoredAuthlibTokens = serde_json::from_str(&raw).map_err(|_| sign_in_again())?;

    // Normally refresh first: access tokens expire while the launcher is
    // closed. In offline mode the account server cannot be reached anyway,
    // so the saved token is kept and no request is made.
    let access_token = if crate::http::is_offline() {
        tracing::info!(
            "offline mode: keeping the saved session of account {}",
            account.uuid
        );
        tokens.access_token.clone()
    } else {
        let session = authlib::refresh(
            client,
            &api_root,
            &tokens.access_token,
            &tokens.client_token,
        )
        .await
        .map_err(|error| {
            tracing::warn!(
                "could not refresh the session of account {}: {error}",
                account.uuid
            );
            sign_in_again()
        })?;
        let updated = StoredAuthlibTokens {
            access_token: session.access_token.clone(),
            client_token: tokens.client_token,
        };
        store.set(&key, &serde_json::to_string(&updated)?)?;
        session.access_token
    };

    let injector = authlib::ensure_injector(client, tools_dir).await?;
    Ok(AuthlibLaunch {
        access_token,
        api_root,
        injector,
    })
}

/// Deletes any stored tokens for an account (used when it is removed).
pub fn forget_authlib(store: &dyn TokenStore, uuid: &str) -> Result<(), AppError> {
    store.delete(&authlib_token_key(uuid))
}

/// Returns every stored account, in the order they were added.
pub async fn list(file: &Path) -> Result<Vec<Account>, AppError> {
    Ok(load(file).await?.accounts)
}

/// Returns the UUID of the default account, if one is set.
pub async fn default_uuid(file: &Path) -> Result<Option<String>, AppError> {
    Ok(load(file).await?.default)
}

/// Removes the account with `uuid`. If it was the default account, the
/// default is cleared too.
pub async fn remove(file: &Path, uuid: &str) -> Result<(), AppError> {
    let mut stored = load(file).await?;
    let count_before = stored.accounts.len();
    stored.accounts.retain(|account| account.uuid != uuid);
    if stored.accounts.len() == count_before {
        return Err(AppError::message(format!(
            "No account with id '{uuid}' was found"
        )));
    }
    if stored.default.as_deref() == Some(uuid) {
        stored.default = None;
    }
    save(file, &stored).await?;
    tracing::info!("removed account {uuid}");
    Ok(())
}

/// Makes the account with `uuid` the default one. Fails when it does not
/// exist, so a typo cannot silently clear the selection.
pub async fn set_default(file: &Path, uuid: &str) -> Result<(), AppError> {
    let mut stored = load(file).await?;
    if !stored.accounts.iter().any(|account| account.uuid == uuid) {
        return Err(AppError::message(format!(
            "No account with id '{uuid}' was found"
        )));
    }
    stored.default = Some(uuid.to_string());
    save(file, &stored).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A temporary `accounts.json` path for one test.
    fn temp_accounts_file() -> (tempfile::TempDir, std::path::PathBuf) {
        let dir = tempfile::tempdir().expect("temp dir");
        let file = dir.path().join("accounts.json");
        (dir, file)
    }

    #[test]
    fn usernames_must_be_3_to_16_letters_digits_underscores() {
        // Valid names, including both length limits.
        assert!(validate_username("abc").is_ok());
        assert!(validate_username("Notch_123").is_ok());
        assert!(validate_username("a123456789012345").is_ok()); // exactly 16
        assert!(validate_username("___").is_ok());
        assert!(validate_username("0123").is_ok());

        // Too short or too long.
        assert!(validate_username("").is_err());
        assert!(validate_username("ab").is_err());
        assert!(validate_username("a1234567890123456").is_err()); // 17

        // Characters that are not letters, digits or underscores.
        assert!(validate_username("bad name").is_err());
        assert!(validate_username("bad-name").is_err());
        assert!(validate_username("héllo").is_err());
        assert!(validate_username("steve!").is_err());
    }

    #[test]
    fn offline_uuid_is_the_vanilla_version_3_uuid() {
        // Value produced by Java's UUID.nameUUIDFromBytes("OfflinePlayer:Notch").
        assert_eq!(
            offline_uuid("Notch"),
            "b50ad385-829d-3141-a216-7e7d7539ba7f"
        );

        let uuid = uuid::Uuid::parse_str(&offline_uuid("Steve")).expect("valid uuid text");
        assert_eq!(uuid.get_version_num(), 3, "offline UUIDs are version 3");
        assert_eq!(uuid.get_variant(), uuid::Variant::RFC4122);
    }

    #[test]
    fn offline_uuid_is_deterministic_per_name() {
        // Same name always gives the same UUID...
        assert_eq!(offline_uuid("Steve"), offline_uuid("Steve"));
        // ...and different names give different ones.
        assert_ne!(offline_uuid("Steve"), offline_uuid("steve"));
        assert_ne!(offline_uuid("Steve"), offline_uuid("Alex"));
    }

    #[tokio::test]
    async fn add_list_default_remove_round_trip() {
        let (_dir, file) = temp_accounts_file();

        let steve = add_offline(&file, "Steve").await.expect("add Steve");
        assert_eq!(steve.kind, AccountType::Offline);
        assert_eq!(steve.uuid, offline_uuid("Steve"));
        assert_eq!(steve.data, AccountData::Offline);
        // The first account becomes the default automatically.
        assert_eq!(
            default_uuid(&file).await.expect("default"),
            Some(steve.uuid.clone())
        );

        let alex = add_offline(&file, "Alex").await.expect("add Alex");
        let accounts = list(&file).await.expect("list");
        assert_eq!(accounts.len(), 2);
        assert_eq!(accounts[0].username, "Steve");
        assert_eq!(accounts[1].username, "Alex");
        // Adding a second account does not steal the default.
        assert_eq!(
            default_uuid(&file).await.expect("default"),
            Some(steve.uuid.clone())
        );

        set_default(&file, &alex.uuid).await.expect("set default");
        assert_eq!(
            default_uuid(&file).await.expect("default"),
            Some(alex.uuid.clone())
        );

        // Removing the default clears the selection.
        remove(&file, &alex.uuid).await.expect("remove Alex");
        assert_eq!(default_uuid(&file).await.expect("default"), None);
        let accounts = list(&file).await.expect("list again");
        assert_eq!(accounts.len(), 1);
        assert_eq!(accounts[0].uuid, steve.uuid);
    }

    #[tokio::test]
    async fn duplicate_and_unknown_accounts_are_errors() {
        let (_dir, file) = temp_accounts_file();
        add_offline(&file, "Steve").await.expect("add Steve");

        // The same name (and therefore UUID) cannot be added twice.
        let error = add_offline(&file, "Steve").await.expect_err("duplicate");
        assert!(error.to_string().contains("already exists"), "{error}");

        // Invalid names never touch the file.
        assert!(add_offline(&file, "no").await.is_err());

        // Unknown ids are reported instead of silently succeeding.
        assert!(
            remove(&file, "00000000-0000-0000-0000-000000000000")
                .await
                .is_err()
        );
        assert!(
            set_default(&file, "00000000-0000-0000-0000-000000000000")
                .await
                .is_err()
        );
    }

    #[test]
    fn select_prefers_the_requested_account_then_the_default() {
        let account = |name: &str| Account {
            kind: AccountType::Offline,
            username: name.to_string(),
            uuid: offline_uuid(name),
            data: AccountData::Offline,
        };
        let steve = account("Steve");
        let alex = account("Alex");
        let stored = AccountsFile {
            default: Some(alex.uuid.clone()),
            accounts: vec![steve.clone(), alex.clone()],
        };

        // An explicit UUID wins.
        assert_eq!(
            select(&stored, Some(&steve.uuid)).expect("Steve exists"),
            steve
        );
        // No (or an empty) UUID falls back to the default account.
        assert_eq!(select(&stored, None).expect("default exists"), alex);
        assert_eq!(select(&stored, Some("")).expect("default exists"), alex);

        // Unknown ids and "no default" are errors with readable messages.
        let unknown = select(&stored, Some(&offline_uuid("Nobody"))).expect_err("unknown id");
        assert!(unknown.to_string().contains("was not found"), "{unknown}");

        let empty = AccountsFile::default();
        let no_default = select(&empty, None).expect_err("nothing to select");
        assert!(
            no_default.to_string().contains("No account is selected"),
            "{no_default}"
        );
    }

    #[tokio::test]
    async fn stored_file_uses_the_expected_json_shape() {
        let (_dir, file) = temp_accounts_file();
        add_offline(&file, "Steve").await.expect("add Steve");

        let text = tokio::fs::read_to_string(&file).await.expect("read file");
        let value: serde_json::Value = serde_json::from_str(&text).expect("valid json");
        let account = &value["accounts"][0];
        assert_eq!(account["type"], "offline");
        assert_eq!(account["username"], "Steve");
        assert_eq!(account["uuid"], offline_uuid("Steve"));
        assert_eq!(account["data"]["kind"], "offline");
        assert_eq!(value["default"], offline_uuid("Steve"));
    }

    #[tokio::test]
    async fn tokens_never_appear_in_accounts_json() {
        let responder: authlib::mock::Responder = std::sync::Arc::new(|path, _body| {
            if path == "/authserver/authenticate" {
                (
                    200,
                    r#"{
                        "accessToken": "secret-access-token-xyz",
                        "clientToken": "client-token-1",
                        "selectedProfile": { "id": "0123456789abcdef0123456789abcdef", "name": "Steve" }
                    }"#
                    .to_string(),
                )
            } else {
                (404, "{}".to_string())
            }
        });
        let (address, _log) = authlib::mock::spawn(responder).await;
        let api_root = format!("http://{address}");
        let client = reqwest::Client::new();
        let store = tokens::MemoryTokenStore::new();
        let (_dir, file) = temp_accounts_file();

        let account = add_authlib(&file, &store, &client, &api_root, "Steve", "hunter2")
            .await
            .expect("adding the account should succeed");

        assert_eq!(account.kind, AccountType::Authlib);
        assert_eq!(account.username, "Steve");
        assert_eq!(account.uuid, "01234567-89ab-cdef-0123-456789abcdef");
        assert_eq!(
            account.data,
            AccountData::Authlib {
                api_root: api_root.clone()
            }
        );
        // The first account becomes the default automatically.
        assert_eq!(
            default_uuid(&file).await.expect("default"),
            Some(account.uuid.clone())
        );

        // The file holds the account but never the token or the password.
        let text = tokio::fs::read_to_string(&file).await.expect("read file");
        assert!(
            !text.contains("secret-access-token-xyz"),
            "the access token must stay out of accounts.json: {text}"
        );
        assert!(
            !text.contains("client-token-1"),
            "the client token must stay out of accounts.json: {text}"
        );
        assert!(
            !text.contains("hunter2"),
            "the password must never be stored: {text}"
        );
        let value: serde_json::Value = serde_json::from_str(&text).expect("valid json");
        assert_eq!(value["accounts"][0]["type"], "authlib");
        assert_eq!(value["accounts"][0]["data"]["kind"], "authlib");
        assert_eq!(value["accounts"][0]["data"]["api_root"], api_root.as_str());

        // The tokens are in the token store under the account's key.
        let stored = store
            .get(&authlib_token_key(&account.uuid))
            .expect("token store read")
            .expect("tokens were stored");
        assert!(stored.contains("secret-access-token-xyz"), "{stored}");
    }

    #[tokio::test]
    async fn prepare_authlib_launch_in_offline_mode_keeps_the_saved_token() {
        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });
        let store = tokens::MemoryTokenStore::new();
        let tools = tempfile::tempdir().expect("temp dir");
        let jar = tools.path().join("authlib-injector-1.2.0.jar");
        std::fs::write(&jar, b"jar bytes").expect("write jar");
        let account = Account {
            kind: AccountType::Authlib,
            username: "Steve".to_string(),
            uuid: "01234567-89ab-cdef-0123-456789abcdef".to_string(),
            data: AccountData::Authlib {
                // Nothing listens on this port: a refresh attempt would fail.
                api_root: "http://127.0.0.1:9".to_string(),
            },
        };
        let key = authlib_token_key(&account.uuid);
        store
            .set(
                &key,
                r#"{"access_token":"saved-token","client_token":"client-token"}"#,
            )
            .expect("seed token store");

        let client = reqwest::Client::new();
        let launch = prepare_authlib_launch(&client, &store, tools.path(), &account)
            .await
            .expect("offline mode should keep the saved session");

        assert_eq!(launch.access_token, "saved-token");
        assert_eq!(launch.api_root, "http://127.0.0.1:9");
        assert_eq!(launch.injector, jar);
    }
}
