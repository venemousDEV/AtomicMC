//! A tiny local Yggdrasil server that gives one offline account a skin.
//!
//! Replacing the game's default skin textures (the old "AtomicMC Skin" pack)
//! also changed how every other default-skinned player looked in multiplayer.
//! Instead, an offline account with a skin is launched with authlib-injector
//! pointed at this server: the game asks it for the player's profile and gets
//! the skin through the normal `textures` property, exactly like a real
//! account. Other players keep their own skins because the server answers
//! "no profile" (204) for every UUID but the launching account's.
//!
//! Only the handful of endpoints the game and authlib-injector use are
//! implemented (see the Yggdrasil server specification). The server listens
//! on `127.0.0.1` on a free port and lives only while the game runs.

use std::path::Path;
use std::sync::Arc;

use base64::Engine as _;
use rsa::pkcs8::{DecodePrivateKey, EncodePrivateKey, EncodePublicKey, LineEnding};
use rsa::{Generate, PrivateKey};
use sha1_signing::Sha1;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;

use crate::error::AppError;

/// Where the signing key is kept so the (slow) key generation happens once.
const KEY_FILE_NAME: &str = "skin-signing-key.pem";

/// File name of the signing key inside the launcher's `tools/` folder.
pub fn key_file(tools_dir: &Path) -> std::path::PathBuf {
    tools_dir.join(KEY_FILE_NAME)
}

/// A running local skin server. Stopping or dropping it shuts the server down.
pub struct LocalSkinServer {
    api_root: String,
    shutdown: Option<oneshot::Sender<()>>,
}

impl LocalSkinServer {
    /// Starts a server for one account and skin on a free local port.
    ///
    /// `slim` is whether the skin uses the thin-arm model. The signing key is
    /// read from `key_file` or created there on first use.
    pub async fn start(
        account_uuid: &str,
        account_name: &str,
        skin_png: &[u8],
        slim: bool,
        key_file: &Path,
    ) -> Result<Self, AppError> {
        let uuid = compact_uuid(account_uuid)
            .ok_or_else(|| AppError::message("The account id is not a valid UUID"))?;
        let key = load_or_create_key(key_file).await?;
        let public_pem = key
            .to_public_key()
            .to_public_key_pem(LineEnding::LF)
            .map_err(|error| {
                AppError::message(format!("Could not encode the skin signing key: {error}"))
            })?;
        let metadata = metadata_json(public_pem.trim_end());

        let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|error| {
            AppError::message(format!("Could not start the local skin server: {error}"))
        })?;
        let port = listener.local_addr()?.port();
        let api_root = format!("http://127.0.0.1:{port}");

        let state = Arc::new(ServerState {
            api_root: api_root.clone(),
            metadata: metadata.clone(),
            uuid,
            name: account_name.to_string(),
            png: skin_png.to_vec(),
            hash: format!("{:x}", Sha256::digest(skin_png)),
            slim,
            key,
        });

        let (shutdown_tx, mut shutdown_rx) = oneshot::channel::<()>();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = &mut shutdown_rx => break,
                    accepted = listener.accept() => match accepted {
                        Ok((socket, _)) => {
                            let state = state.clone();
                            tokio::spawn(async move {
                                handle_connection(socket, state).await;
                            });
                        }
                        Err(error) => {
                            tracing::warn!("the local skin server stopped accepting connections: {error}");
                            break;
                        }
                    }
                }
            }
        });

        Ok(LocalSkinServer {
            api_root,
            shutdown: Some(shutdown_tx),
        })
    }

    /// The API root to pass to authlib-injector (`http://127.0.0.1:<port>`).
    pub fn api_root(&self) -> &str {
        &self.api_root
    }

    /// Stops the server. Dropping the value does the same.
    pub fn stop(mut self) {
        self.shutdown.take().map(|sender| sender.send(()));
    }
}

impl Drop for LocalSkinServer {
    fn drop(&mut self) {
        if let Some(sender) = self.shutdown.take() {
            let _ = sender.send(());
        }
    }
}

// ---------------------------------------------------------------------------
// Signing key
// ---------------------------------------------------------------------------

/// Reads the PEM signing key, or makes a new 3072-bit key and saves it.
async fn load_or_create_key(key_file: &Path) -> Result<PrivateKey, AppError> {
    match tokio::fs::read_to_string(key_file).await {
        Ok(text) => PrivateKey::from_pkcs8_pem(&text).map_err(|error| {
            AppError::message(format!("Could not read the skin signing key: {error}"))
        }),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            let key = tokio::task::spawn_blocking(|| PrivateKey::try_generate())
                .await
                .map_err(|error| {
                    AppError::message(format!("The skin signing key task failed: {error}"))
                })?
                .map_err(|error| {
                    AppError::message(format!("Could not create a skin signing key: {error}"))
                })?;
            let pem = key.to_pkcs8_pem(LineEnding::LF).map_err(|error| {
                AppError::message(format!("Could not save the skin signing key: {error}"))
            })?;
            if let Some(folder) = key_file.parent() {
                tokio::fs::create_dir_all(folder).await?;
            }
            tokio::fs::write(key_file, pem.as_bytes()).await?;
            Ok(key)
        }
        Err(error) => Err(AppError::Io(error)),
    }
}

// ---------------------------------------------------------------------------
// Response shapes
// ---------------------------------------------------------------------------

/// An account UUID as 32 lowercase hex characters (the Yggdrasil form).
fn compact_uuid(uuid: &str) -> Option<String> {
    uuid::Uuid::parse_str(uuid.trim())
        .ok()
        .map(|parsed| parsed.simple().to_string())
}

/// The `GET /` metadata authlib-injector reads at startup.
fn metadata_json(public_key_pem: &str) -> String {
    serde_json::json!({
        "meta": {
            "serverName": "AtomicMC",
            "implementationName": "AtomicMC",
            "implementationVersion": env!("CARGO_PKG_VERSION"),
            "feature.non_email_login": true,
        },
        "skinDomains": ["127.0.0.1", "localhost"],
        "signaturePublickey": public_key_pem,
    })
    .to_string()
}

/// The profile of the one account this server knows, with a signed `textures`
/// property. The signature is SHA1withRSA over the base64 `value`, as the
/// Yggdrasil protocol requires.
fn signed_profile(state: &ServerState) -> Result<String, AppError> {
    let mut skin = serde_json::json!({
        "url": format!("{}/textures/{}", state.api_root, state.hash),
    });
    if state.slim {
        skin["metadata"] = serde_json::json!({ "model": "slim" });
    }
    let textures = serde_json::json!({
        "timestamp": now_millis(),
        "profileId": state.uuid,
        "profileName": state.name,
        "textures": { "SKIN": skin },
    });
    let value = base64::engine::general_purpose::STANDARD.encode(textures.to_string());
    let signature = state
        .key
        .pkcs1v15_sign::<Sha1>(value.as_bytes())
        .map_err(|error| AppError::message(format!("Could not sign the skin profile: {error}")))?;
    let signature = base64::engine::general_purpose::STANDARD.encode(signature);
    Ok(serde_json::json!({
        "id": state.uuid,
        "name": state.name,
        "properties": [{
            "name": "textures",
            "value": value,
            "signature": signature,
        }],
    })
    .to_string())
}

fn now_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

/// What every connection handler needs; never changes while the game runs.
struct ServerState {
    api_root: String,
    metadata: String,
    /// Account UUID as 32 lowercase hex characters.
    uuid: String,
    name: String,
    png: Vec<u8>,
    /// SHA-256 of `png`, used as the texture file name (the game's cache key).
    hash: String,
    slim: bool,
    key: PrivateKey,
}

/// One parsed request. Only what the small router below needs.
struct Request {
    method: String,
    path: String,
    query: String,
    body: Vec<u8>,
}

async fn handle_connection(mut socket: TcpStream, state: Arc<ServerState>) {
    let Some(request) = read_request(&mut socket).await else {
        return;
    };
    let (status, body) = route(&request, &state);
    let content_type = match status {
        204 => None,
        200 if request.path.starts_with("/textures/") => Some("image/png"),
        _ => Some("application/json; charset=utf-8"),
    };
    respond(&mut socket, status, content_type, &body).await;
}

/// Maps one request to a status code and body.
fn route(request: &Request, state: &ServerState) -> (u16, Vec<u8>) {
    let profile = || match signed_profile(state) {
        Ok(json) => (200, json.into_bytes()),
        Err(error) => {
            tracing::warn!("{error}");
            (500, error_body("Internal Server Error").into_bytes())
        }
    };

    match (request.method.as_str(), request.path.as_str()) {
        ("GET", "/") => (200, state.metadata.clone().into_bytes()),
        ("GET", "/sessionserver/session/minecraft/hasJoined") => {
            if query_value(&request.query, "username") == Some(state.name.as_str()) {
                profile()
            } else {
                (204, Vec::new())
            }
        }
        ("POST", "/sessionserver/session/minecraft/join") => (204, Vec::new()),
        ("POST", "/api/profiles/minecraft") => {
            let names: Vec<String> = serde_json::from_slice(&request.body).unwrap_or_default();
            if names.iter().any(|name| name == &state.name) {
                let list = serde_json::json!([{ "id": state.uuid, "name": state.name }]);
                (200, list.to_string().into_bytes())
            } else {
                (200, b"[]".to_vec())
            }
        }
        ("GET", path) if path.starts_with("/sessionserver/session/minecraft/profile/") => {
            let requested = path.rsplit('/').next().and_then(compact_uuid);
            if requested.as_deref() == Some(state.uuid.as_str()) {
                profile()
            } else {
                // Any other player: no profile, so the game draws them with
                // its normal (untouched) default skin.
                (204, Vec::new())
            }
        }
        ("GET", path) if path.starts_with("/textures/") => {
            let requested = path.strip_prefix("/textures/").unwrap_or("");
            if requested.eq_ignore_ascii_case(&state.hash) {
                (200, state.png.clone())
            } else {
                (404, error_body("Not Found").into_bytes())
            }
        }
        _ => (404, error_body("Not Found").into_bytes()),
    }
}

fn error_body(reason: &str) -> String {
    serde_json::json!({ "error": reason, "errorMessage": reason }).to_string()
}

/// Reads one `key=value` pair from a query string.
fn query_value<'a>(query: &'a str, key: &str) -> Option<&'a str> {
    query.split('&').find_map(|pair| {
        let (name, value) = pair.split_once('=')?;
        (name == key).then_some(value)
    })
}

fn find_header_end(bytes: &[u8]) -> Option<usize> {
    bytes
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .map(|position| position + 4)
}

/// Reads the request line, headers and body (bodies capped at 64 KiB).
async fn read_request(socket: &mut TcpStream) -> Option<Request> {
    const MAX_BODY: usize = 64 * 1024;
    const MAX_HEAD: usize = 16 * 1024;

    let mut buffer: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 4096];

    let head_end = loop {
        if let Some(end) = find_header_end(&buffer) {
            break end;
        }
        if buffer.len() > MAX_HEAD {
            return None;
        }
        let read = socket.read(&mut chunk).await.ok()?;
        if read == 0 {
            return None;
        }
        buffer.extend_from_slice(&chunk[..read]);
    };

    let head = String::from_utf8_lossy(&buffer[..head_end - 4]).into_owned();
    let mut lines = head.split("\r\n");
    let mut request_line = lines.next()?.split_whitespace();
    let method = request_line.next()?.to_string();
    let target = request_line.next()?.to_string();
    let content_length = lines
        .filter_map(|line| line.split_once(':'))
        .find(|(name, _)| name.trim().eq_ignore_ascii_case("content-length"))
        .and_then(|(_, value)| value.trim().parse::<usize>().ok())
        .unwrap_or(0)
        .min(MAX_BODY);

    while buffer.len() < head_end + content_length {
        let read = socket.read(&mut chunk).await.ok()?;
        if read == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..read]);
    }
    let end = (head_end + content_length).min(buffer.len());
    let body = buffer[head_end..end].to_vec();

    let (path, query) = match target.split_once('?') {
        Some((path, query)) => (path.to_string(), query.to_string()),
        None => (target, String::new()),
    };
    Some(Request {
        method,
        path,
        query,
        body,
    })
}

/// Writes one complete HTTP/1.1 response and closes the connection.
async fn respond(socket: &mut TcpStream, status: u16, content_type: Option<&str>, body: &[u8]) {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        404 => "Not Found",
        500 => "Internal Server Error",
        _ => "Error",
    };
    let head = match content_type {
        Some(content_type) => format!(
            "HTTP/1.1 {status} {reason}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
            body.len()
        ),
        None => format!(
            "HTTP/1.1 {status} {reason}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        ),
    };
    let _ = socket.write_all(head.as_bytes()).await;
    if !body.is_empty() {
        let _ = socket.write_all(body).await;
    }
    let _ = socket.shutdown().await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use rsa::PublicKey;
    use rsa::pkcs8::DecodePublicKey;
    use tempfile::tempdir;

    /// A tiny PNG-looking header, enough for the server tests.
    fn fake_png(seed: u8) -> Vec<u8> {
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]);
        bytes.extend_from_slice(&13u32.to_be_bytes());
        bytes.extend_from_slice(b"IHDR");
        bytes.extend_from_slice(&64u32.to_be_bytes());
        bytes.extend_from_slice(&64u32.to_be_bytes());
        bytes.extend_from_slice(&[8, 6, 0, 0, 0]);
        bytes.extend_from_slice(&[seed; 8]);
        bytes
    }

    /// A signing key shared by the tests so the slow key generation runs once.
    fn test_key_pem() -> &'static str {
        use std::sync::OnceLock;
        static PEM: OnceLock<String> = OnceLock::new();
        PEM.get_or_init(|| {
            let key = rsa::PrivateKey::try_generate().expect("test key generation");
            key.to_pkcs8_pem(LineEnding::LF).expect("test key pem").to_string()
        })
    }

    fn write_test_key(dir: &Path) -> std::path::PathBuf {
        let path = dir.join(KEY_FILE_NAME);
        fs::write(&path, test_key_pem()).unwrap();
        path
    }

    const UUID: &str = "01234567-89ab-cdef-0123-456789abcdef";
    const COMPACT: &str = "0123456789abcdef0123456789abcdef";

    #[tokio::test]
    async fn server_serves_metadata_and_a_signed_profile_for_only_its_account() {
        let temp = tempdir().unwrap();
        let key_file = write_test_key(temp.path());
        let skin = fake_png(7);
        let expected_hash = format!("{:x}", Sha256::digest(&skin));
        let server = LocalSkinServer::start(UUID, "Steve", &skin, true, &key_file)
            .await
            .expect("server should start");
        let api_root = server.api_root().to_string();
        assert!(api_root.starts_with("http://127.0.0.1:"), "{api_root}");
        let client = reqwest::Client::new();

        // GET / returns the metadata authlib-injector needs.
        let metadata: serde_json::Value = client
            .get(format!("{api_root}/"))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(metadata["meta"]["serverName"], "AtomicMC");
        assert_eq!(metadata["skinDomains"][0], "127.0.0.1");
        let pem = metadata["signaturePublickey"].as_str().unwrap().to_string();
        assert!(pem.starts_with("-----BEGIN PUBLIC KEY-----"), "{pem}");
        let public_key = PublicKey::from_public_key_pem(&pem).expect("public key parses");

        // The launching account's profile carries a signed textures property.
        let response = client
            .get(format!(
                "{api_root}/sessionserver/session/minecraft/profile/{COMPACT}"
            ))
            .send()
            .await
            .unwrap();
        assert_eq!(response.status().as_u16(), 200);
        let profile: serde_json::Value = response.json().await.unwrap();
        assert_eq!(profile["id"], COMPACT);
        assert_eq!(profile["name"], "Steve");
        let property = &profile["properties"][0];
        assert_eq!(property["name"], "textures");
        let value = property["value"].as_str().unwrap();
        let signature = base64::engine::general_purpose::STANDARD
            .decode(property["signature"].as_str().unwrap())
            .unwrap();
        public_key
            .pkcs1v15_verify::<Sha1>(value.as_bytes(), &signature)
            .expect("the textures property signature must verify");

        let textures: serde_json::Value = serde_json::from_slice(
            &base64::engine::general_purpose::STANDARD
                .decode(value)
                .unwrap(),
        )
        .unwrap();
        assert_eq!(textures["profileId"], COMPACT);
        assert_eq!(textures["profileName"], "Steve");
        let skin_entry = &textures["textures"]["SKIN"];
        assert_eq!(
            skin_entry["url"],
            format!("{api_root}/textures/{expected_hash}")
        );
        assert_eq!(skin_entry["metadata"]["model"], "slim");

        // The texture URL serves the PNG bytes with the PNG content type.
        let texture = client
            .get(skin_entry["url"].as_str().unwrap())
            .send()
            .await
            .unwrap();
        assert_eq!(texture.status().as_u16(), 200);
        assert_eq!(
            texture
                .headers()
                .get("content-type")
                .and_then(|value| value.to_str().ok()),
            Some("image/png")
        );
        assert_eq!(texture.bytes().await.unwrap().as_ref(), skin.as_slice());

        // Any other player is answered with "no profile" so the game uses its
        // own default skin for them, never this account's skin.
        let other = client
            .get(format!(
                "{api_root}/sessionserver/session/minecraft/profile/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
            ))
            .send()
            .await
            .unwrap();
        assert_eq!(other.status().as_u16(), 204);
        assert!(other.bytes().await.unwrap().is_empty());

        // An unknown texture is not found.
        let missing = client
            .get(format!("{api_root}/textures/{}", "0".repeat(64)))
            .send()
            .await
            .unwrap();
        assert_eq!(missing.status().as_u16(), 404);

        server.stop();
    }

    #[tokio::test]
    async fn classic_skins_have_no_slim_metadata_and_joins_are_accepted() {
        let temp = tempdir().unwrap();
        let key_file = write_test_key(temp.path());
        let server = LocalSkinServer::start(UUID, "Alex", &fake_png(3), false, &key_file)
            .await
            .expect("server should start");
        let api_root = server.api_root().to_string();
        let client = reqwest::Client::new();

        let profile: serde_json::Value = client
            .get(format!(
                "{api_root}/sessionserver/session/minecraft/profile/{COMPACT}"
            ))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        let value = profile["properties"][0]["value"].as_str().unwrap();
        let textures: serde_json::Value = serde_json::from_slice(
            &base64::engine::general_purpose::STANDARD
                .decode(value)
                .unwrap(),
        )
        .unwrap();
        assert!(
            textures["textures"]["SKIN"].get("metadata").is_none(),
            "classic skins have no model metadata: {textures}"
        );

        // The client announces server joins; an empty 204 is all it needs.
        let join = client
            .post(format!("{api_root}/sessionserver/session/minecraft/join"))
            .json(&serde_json::json!({ "serverId": "abc" }))
            .send()
            .await
            .unwrap();
        assert_eq!(join.status().as_u16(), 204);

        server.stop();
    }

    #[test]
    fn compact_uuid_accepts_dashed_and_compact_forms() {
        assert_eq!(compact_uuid(UUID).as_deref(), Some(COMPACT));
        assert_eq!(compact_uuid(COMPACT).as_deref(), Some(COMPACT));
        assert_eq!(compact_uuid("not-a-uuid"), None);
        assert_eq!(compact_uuid(""), None);
    }

    #[test]
    fn a_new_signing_key_is_created_once_and_reused() {
        let temp = tempdir().unwrap();
        let path = temp.path().join("nested").join(KEY_FILE_NAME);
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        let first = runtime.block_on(load_or_create_key(&path)).unwrap();
        assert!(path.exists());
        let second = runtime.block_on(load_or_create_key(&path)).unwrap();
        assert_eq!(
            first.to_public_key().to_public_key_pem(LineEnding::LF).unwrap(),
            second.to_public_key().to_public_key_pem(LineEnding::LF).unwrap(),
            "the saved key should be read back"
        );
    }
}
