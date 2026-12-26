//! authlib-injector accounts (Ely.by and compatible Yggdrasil servers).
//!
//! `login` and `refresh` talk to the Yggdrasil endpoints under an API root
//! (`<api_root>/authserver/authenticate` and `.../refresh`). `ensure_injector`
//! downloads the authlib-injector jar (the Java agent that makes Minecraft talk
//! to the custom account server) after checking its published SHA-256.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::AppError;

/// Ely.by's authlib-injector API root.
pub const ELY_BY_API_ROOT: &str = "https://authserver.ely.by/api/authlib-injector";

/// The official list of authlib-injector builds.
pub const INJECTOR_ARTIFACT_URL: &str = "https://authlib-injector.yushi.moe/artifact/latest.json";

/// A signed-in session returned by the account server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuthlibSession {
    pub access_token: String,
    pub profile_id: String,
    pub profile_name: String,
}

/// Removes trailing slashes so `<root>/authserver/...` never doubles them.
fn api_base(api_root: &str) -> String {
    api_root.trim().trim_end_matches('/').to_string()
}

/// One profile in a Yggdrasil response.
#[derive(Debug, Clone, Deserialize)]
struct YggdrasilProfile {
    id: String,
    name: String,
}

/// The parts of a Yggdrasil authenticate/refresh answer we care about.
#[derive(Debug, Default, Deserialize)]
struct YggdrasilResponse {
    #[serde(rename = "accessToken")]
    access_token: Option<String>,
    #[serde(rename = "selectedProfile")]
    selected_profile: Option<YggdrasilProfile>,
    #[serde(rename = "errorMessage")]
    error_message: Option<String>,
    error: Option<String>,
}

/// Sends one Yggdrasil POST and turns the answer into a session or a plain
/// error message from the server.
async fn post_yggdrasil(
    client: &reqwest::Client,
    url: &str,
    body: &serde_json::Value,
) -> Result<AuthlibSession, AppError> {
    let response = client
        .post(url)
        .json(body)
        .send()
        .await
        .map_err(|error| AppError::message(format!("Could not reach the account server: {error}")))?;
    let status = response.status();
    let text = response.text().await.unwrap_or_default();
    let parsed: YggdrasilResponse = serde_json::from_str(&text).unwrap_or_default();

    if !status.is_success() || parsed.error.is_some() || parsed.access_token.is_none() {
        let message = parsed
            .error_message
            .or(parsed.error)
            .unwrap_or_else(|| format!("The account server answered with status {}.", status.as_u16()));
        return Err(AppError::message(message));
    }
    let profile = parsed.selected_profile.ok_or_else(|| {
        AppError::message("The account server did not return a player profile for this account.")
    })?;
    Ok(AuthlibSession {
        access_token: parsed.access_token.unwrap_or_default(),
        profile_id: profile.id,
        profile_name: profile.name,
    })
}

/// Signs in with a username (or email) and password. Two-factor accounts put
/// the code after the password separated by a colon, as Ely.by expects.
pub async fn login(
    client: &reqwest::Client,
    api_root: &str,
    username: &str,
    password: &str,
    client_token: &str,
) -> Result<AuthlibSession, AppError> {
    let url = format!("{}/authserver/authenticate", api_base(api_root));
    let body = serde_json::json!({
        "agent": { "name": "Minecraft", "version": 1 },
        "username": username,
        "password": password,
        "clientToken": client_token,
        "requestUser": false,
    });
    post_yggdrasil(client, &url, &body).await.map_err(|error| {
        // Whatever the server said, never repeat the password back to the UI
        // or the logs.
        let text = error.to_string();
        if password.is_empty() {
            error
        } else {
            AppError::message(text.replace(password, "***"))
        }
    })
}

/// Exchanges an access token for a fresh one.
pub async fn refresh(
    client: &reqwest::Client,
    api_root: &str,
    access_token: &str,
    client_token: &str,
) -> Result<AuthlibSession, AppError> {
    let url = format!("{}/authserver/refresh", api_base(api_root));
    let body = serde_json::json!({
        "accessToken": access_token,
        "clientToken": client_token,
        "requestUser": false,
    });
    post_yggdrasil(client, &url, &body).await
}

/// The official artifact list entry we need.
#[derive(Debug, Deserialize)]
struct ArtifactList {
    download_url: String,
    checksums: ArtifactChecksums,
}

/// Checksums published for one authlib-injector build.
#[derive(Debug, Deserialize)]
struct ArtifactChecksums {
    sha256: String,
}

/// Lowercase hex SHA-256 of a file on disk.
async fn sha256_of_file(path: &Path) -> Result<String, AppError> {
    let bytes = tokio::fs::read(path).await?;
    Ok(format!("{:x}", Sha256::digest(bytes)))
}

/// The newest already downloaded authlib-injector jar in `tools_dir`, if any.
/// Used when the official download list cannot be reached (for example when
/// launching offline with a skin the jar was already fetched for earlier).
pub fn cached_injector(tools_dir: &Path) -> Option<PathBuf> {
    let entries = std::fs::read_dir(tools_dir).ok()?;
    let mut best: Option<(std::time::SystemTime, PathBuf)> = None;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        if !(name.starts_with("authlib-injector") && name.ends_with(".jar")) {
            continue;
        }
        let modified = entry
            .metadata()
            .and_then(|metadata| metadata.modified())
            .unwrap_or(std::time::UNIX_EPOCH);
        if best.as_ref().is_none_or(|(newest, _)| modified > *newest) {
            best = Some((modified, entry.path()));
        }
    }
    best.map(|(_, path)| path)
}

/// Makes sure the authlib-injector jar is present in `tools_dir` (downloading
/// and checksum-verifying it when needed) and returns its path.
pub async fn ensure_injector(client: &reqwest::Client, tools_dir: &Path) -> Result<PathBuf, AppError> {
    // Offline mode never asks GitHub for the download list: a jar saved by an
    // earlier session is used straight away, so launches do not wait on a
    // network timeout that is going to fail anyway.
    if crate::http::is_offline() {
        return cached_injector(tools_dir).ok_or_else(|| {
            AppError::message(
                "Offline mode is on: authlib-injector has not been downloaded yet",
            )
        });
    }
    match download_list_injector(client, tools_dir).await {
        Ok(path) => Ok(path),
        Err(error) => {
            // The network may be unavailable (offline launch, offline mode):
            // a jar we downloaded before is still good to use.
            match cached_injector(tools_dir) {
                Some(cached) => {
                    tracing::warn!(
                        "could not check the authlib-injector download list ({error}); using {}",
                        cached.display()
                    );
                    Ok(cached)
                }
                None => Err(error),
            }
        }
    }
}

/// Reads the official artifact list and downloads the injector when needed.
async fn download_list_injector(
    client: &reqwest::Client,
    tools_dir: &Path,
) -> Result<PathBuf, AppError> {
    let response = client
        .get(INJECTOR_ARTIFACT_URL)
        .send()
        .await
        .map_err(|error| AppError::message(format!("Could not reach the authlib-injector download list: {error}")))?;
    if !response.status().is_success() {
        return Err(AppError::message(format!(
            "The authlib-injector download list answered with status {}.",
            response.status().as_u16()
        )));
    }
    let list: ArtifactList = response.json().await.map_err(|error| {
        AppError::message(format!("Could not read the authlib-injector download list: {error}"))
    })?;

    let file_name = list
        .download_url
        .rsplit('/')
        .next()
        .map(|part| part.split('?').next().unwrap_or(part))
        .filter(|part| !part.is_empty())
        .unwrap_or("authlib-injector.jar")
        .to_string();
    let dest = tools_dir.join(file_name);

    // An already downloaded jar with the expected hash is reused.
    if dest.exists() {
        if let Ok(actual) = sha256_of_file(&dest).await {
            if actual.eq_ignore_ascii_case(list.checksums.sha256.trim()) {
                return Ok(dest);
            }
        }
    }

    download_and_verify(client, &list.download_url, list.checksums.sha256.trim(), &dest).await
}

/// Downloads `url` to `dest` and checks the SHA-256 of the saved file against
/// `expected_sha256` (lowercase hex). A mismatch deletes the file and fails.
pub(crate) async fn download_and_verify(
    client: &reqwest::Client,
    url: &str,
    expected_sha256: &str,
    dest: &Path,
) -> Result<PathBuf, AppError> {
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|error| AppError::message(format!("Could not download authlib-injector: {error}")))?;
    if !response.status().is_success() {
        return Err(AppError::message(format!(
            "The authlib-injector download answered with status {}.",
            response.status().as_u16()
        )));
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|error| AppError::message(format!("Could not download authlib-injector: {error}")))?;
    if let Some(folder) = dest.parent() {
        tokio::fs::create_dir_all(folder).await?;
    }
    tokio::fs::write(dest, &bytes).await?;

    let actual = sha256_of_file(dest).await?;
    if !actual.eq_ignore_ascii_case(expected_sha256.trim()) {
        // Never leave a bad jar behind where a launch could pick it up.
        let _ = tokio::fs::remove_file(dest).await;
        return Err(AppError::message(
            "The downloaded authlib-injector failed its checksum check and was deleted.",
        ));
    }
    Ok(dest.to_path_buf())
}

#[cfg(test)]
pub(crate) mod mock {
    //! Tiny in-process HTTP server used by the auth tests. It captures each
    //! request (method, path, body) and answers with the JSON the responder
    //! returns.

    use std::net::SocketAddr;
    use std::sync::{Arc, Mutex};

    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    /// One request the mock server received.
    #[derive(Clone, Debug, Default)]
    pub(crate) struct CapturedRequest {
        pub method: String,
        pub path: String,
        pub body: String,
    }

    /// Decides the status and JSON body for one request path.
    pub(crate) type Responder = Arc<dyn Fn(&str, &str) -> (u16, String) + Send + Sync>;

    /// Starts the mock server; returns its address and the request log.
    pub(crate) async fn spawn(
        responder: Responder,
    ) -> (SocketAddr, Arc<Mutex<Vec<CapturedRequest>>>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("mock server should bind");
        let address = listener.local_addr().expect("bound address");
        let log: Arc<Mutex<Vec<CapturedRequest>>> = Default::default();
        let listener_log = log.clone();

        tokio::spawn(async move {
            loop {
                let (mut socket, _) = match listener.accept().await {
                    Ok(accepted) => accepted,
                    Err(_) => break,
                };
                let responder = responder.clone();
                let log = listener_log.clone();
                tokio::spawn(async move {
                    let mut request: Vec<u8> = Vec::new();
                    let mut buffer = [0u8; 2048];
                    let header_end;
                    loop {
                        let read = socket.read(&mut buffer).await.unwrap_or(0);
                        if read == 0 {
                            return;
                        }
                        request.extend_from_slice(&buffer[..read]);
                        if let Some(position) = request
                            .windows(4)
                            .position(|window| window == b"\r\n\r\n")
                        {
                            header_end = position + 4;
                            break;
                        }
                    }
                    let head = String::from_utf8_lossy(&request[..header_end]).to_string();
                    let content_length = head
                        .split("\r\n")
                        .find_map(|line| {
                            let (name, value) = line.split_once(':')?;
                            name.trim()
                                .eq_ignore_ascii_case("content-length")
                                .then(|| value.trim().parse::<usize>().ok())
                                .flatten()
                        })
                        .unwrap_or(0);
                    while request.len() < header_end + content_length {
                        let read = socket.read(&mut buffer).await.unwrap_or(0);
                        if read == 0 {
                            break;
                        }
                        request.extend_from_slice(&buffer[..read]);
                    }
                    let body = String::from_utf8_lossy(&request[header_end..]).to_string();
                    let first_line = head.split("\r\n").next().unwrap_or("");
                    let mut parts = first_line.split(' ');
                    let method = parts.next().unwrap_or("").to_string();
                    let path = parts.next().unwrap_or("").to_string();
                    log.lock().expect("request log lock").push(CapturedRequest {
                        method,
                        path: path.clone(),
                        body: body.clone(),
                    });
                    let (status, response_body) = responder(&path, &body);
                    let reason = match status {
                        200 => "OK",
                        403 => "Forbidden",
                        _ => "Error",
                    };
                    let response = format!(
                        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        response_body.len(),
                        response_body
                    );
                    let _ = socket.write_all(response.as_bytes()).await;
                });
            }
        });

        (address, log)
    }
}

#[cfg(test)]
mod tests {
    use sha2::{Digest, Sha256};

    use super::mock::{CapturedRequest, spawn};
    use super::*;

    const PROFILE_ID: &str = "0123456789abcdef0123456789abcdef";
    const SESSION_JSON: &str = r#"{
        "accessToken": "access-token-1",
        "clientToken": "client-token-1",
        "availableProfiles": [{ "id": "0123456789abcdef0123456789abcdef", "name": "Steve" }],
        "selectedProfile": { "id": "0123456789abcdef0123456789abcdef", "name": "Steve" }
    }"#;

    #[tokio::test]
    async fn login_parses_the_session_and_sends_the_expected_body() {
        let responder: crate::auth::authlib::mock::Responder = std::sync::Arc::new(|path, _body| {
            if path == "/authserver/authenticate" {
                (200, SESSION_JSON.to_string())
            } else {
                (404, "{}".to_string())
            }
        });
        let (address, log) = spawn(responder).await;
        let client = reqwest::Client::new();
        let api_root = format!("http://{address}");

        let session = login(&client, &api_root, "Steve", "hunter2", "client-token-1")
            .await
            .expect("login should succeed");

        assert_eq!(
            session,
            AuthlibSession {
                access_token: "access-token-1".to_string(),
                profile_id: PROFILE_ID.to_string(),
                profile_name: "Steve".to_string(),
            }
        );

        let requests = log.lock().expect("lock").clone();
        assert_eq!(requests.len(), 1);
        let request: &CapturedRequest = &requests[0];
        assert_eq!(request.method, "POST");
        assert_eq!(request.path, "/authserver/authenticate");
        let body: serde_json::Value = serde_json::from_str(&request.body).expect("json body");
        assert_eq!(body["agent"]["name"], "Minecraft");
        assert_eq!(body["agent"]["version"], 1);
        assert_eq!(body["username"], "Steve");
        assert_eq!(body["password"], "hunter2");
        assert_eq!(body["clientToken"], "client-token-1");
        assert_eq!(body["requestUser"], false);
    }

    #[tokio::test]
    async fn login_failure_returns_a_plain_message_that_does_not_echo_the_password() {
        let responder: crate::auth::authlib::mock::Responder = std::sync::Arc::new(|_path, _body| {
            (
                403,
                r#"{"error":"ForbiddenOperationException","errorMessage":"Invalid credentials. Invalid username or password."}"#
                    .to_string(),
            )
        });
        let (address, _log) = spawn(responder).await;
        let client = reqwest::Client::new();
        let api_root = format!("http://{address}");
        let password = "very-secret-pw-123";

        let error = login(&client, &api_root, "Steve", password, "client-token-1")
            .await
            .expect_err("login should fail");
        let message = error.to_string();

        assert!(
            message.contains("Invalid credentials"),
            "the server's explanation should be shown: {message}"
        );
        assert!(
            !message.contains(password),
            "the password must never appear in the error: {message}"
        );
        assert!(
            !message.to_lowercase().contains("json"),
            "the error should read like plain text: {message}"
        );
    }

    #[tokio::test]
    async fn refresh_returns_a_new_token() {
        let responder: crate::auth::authlib::mock::Responder = std::sync::Arc::new(|path, _body| {
            if path == "/authserver/refresh" {
                (
                    200,
                    r#"{
                        "accessToken": "new-token-2",
                        "clientToken": "client-token-1",
                        "selectedProfile": { "id": "0123456789abcdef0123456789abcdef", "name": "Steve" }
                    }"#
                    .to_string(),
                )
            } else {
                (404, "{}".to_string())
            }
        });
        let (address, log) = spawn(responder).await;
        let client = reqwest::Client::new();
        let api_root = format!("http://{address}");

        let session = refresh(&client, &api_root, "access-token-1", "client-token-1")
            .await
            .expect("refresh should succeed");

        assert_eq!(session.access_token, "new-token-2");
        assert_eq!(session.profile_id, PROFILE_ID);
        assert_eq!(session.profile_name, "Steve");

        let requests = log.lock().expect("lock").clone();
        assert_eq!(requests.len(), 1);
        assert_eq!(requests[0].path, "/authserver/refresh");
        let body: serde_json::Value = serde_json::from_str(&requests[0].body).expect("json body");
        assert_eq!(body["accessToken"], "access-token-1");
        assert_eq!(body["clientToken"], "client-token-1");
    }

    #[tokio::test]
    async fn injector_with_wrong_sha256_is_rejected_and_deleted() {
        let jar_body = b"this is not the real authlib-injector jar".to_vec();
        let served = jar_body.clone();
        let responder: crate::auth::authlib::mock::Responder =
            std::sync::Arc::new(move |_path, _body| (200, String::from_utf8_lossy(&served).to_string()));
        let (address, _log) = spawn(responder).await;
        let client = reqwest::Client::new();
        let dir = tempfile::tempdir().expect("temp dir");
        let dest = dir.path().join("authlib-injector.jar");
        // The expected hash belongs to some other file.
        let expected = format!("{:x}", Sha256::digest(b"the real jar bytes"));

        let result = super::download_and_verify(
            &client,
            &format!("http://{address}/artifact/authlib-injector.jar"),
            &expected,
            &dest,
        )
        .await;

        assert!(result.is_err(), "a bad checksum must be rejected");
        assert!(
            !dest.exists(),
            "the downloaded file must be deleted on a mismatch"
        );
    }

    #[tokio::test]
    async fn injector_with_matching_sha256_is_kept() {
        let jar_body = b"pretend authlib-injector jar".to_vec();
        let served = jar_body.clone();
        let responder: crate::auth::authlib::mock::Responder =
            std::sync::Arc::new(move |_path, _body| (200, String::from_utf8_lossy(&served).to_string()));
        let (address, _log) = spawn(responder).await;
        let client = reqwest::Client::new();
        let dir = tempfile::tempdir().expect("temp dir");
        let dest = dir.path().join("authlib-injector.jar");
        let expected = format!("{:x}", Sha256::digest(&jar_body));

        let path = super::download_and_verify(
            &client,
            &format!("http://{address}/artifact/authlib-injector.jar"),
            &expected,
            &dest,
        )
        .await
        .expect("a matching checksum should pass");

        assert_eq!(path, dest);
        assert_eq!(std::fs::read(&dest).expect("jar saved"), jar_body);
    }

    #[tokio::test]
    async fn offline_mode_uses_the_saved_injector_without_the_network() {
        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });
        let dir = tempfile::tempdir().expect("temp dir");
        let jar = dir.path().join("authlib-injector-1.2.0.jar");
        std::fs::write(&jar, b"jar bytes").expect("write jar");

        // A client that could never reach anything: the offline path must not
        // use the network at all.
        let client = reqwest::Client::new();
        let path = ensure_injector(&client, dir.path())
            .await
            .expect("the saved jar should be used offline");
        assert_eq!(path, jar);
    }

    #[tokio::test]
    async fn offline_mode_without_a_saved_injector_says_so() {
        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });
        let dir = tempfile::tempdir().expect("temp dir");
        let client = reqwest::Client::new();

        let error = ensure_injector(&client, dir.path())
            .await
            .expect_err("no jar is saved, so offline mode must fail");
        let message = error.to_string();
        assert!(message.contains("Offline mode"), "{message}");
        assert!(message.contains("authlib-injector"), "{message}");
    }
}
