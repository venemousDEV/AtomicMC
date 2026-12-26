//! Building the command line that starts Minecraft for one instance.
//!
//! A launch needs three things that the version JSON alone does not contain:
//! the instance settings (memory, extra JVM arguments), the account (name,
//! UUID, token) and the launcher's shared folders (libraries, assets). This
//! module combines them into a [`LaunchCommand`]:
//!
//! ```text
//! java -Xms512M -Xmx4096M -Djava.library.path=... -cp <classpath> \
//!      net.minecraft.client.main.Main --username Steve --uuid ... ...
//! ```
//!
//! Both argument formats from AGENTS.md are supported:
//!
//! - old versions (`minecraftArguments`) have only game arguments, so the
//!   classpath and the natives folder are added here by hand;
//! - new versions (`arguments.game` / `arguments.jvm`) describe their own JVM
//!   arguments, already filtered by OS/feature rules in `meta::version`.
//!
//! Every `${placeholder}` is filled in before the game is started. Offline
//! accounts launch with `--accessToken 0` and `--userType legacy`, exactly
//! like vanilla offline mode.
//!
//! Building the command is pure (no disk or network access), which keeps it
//! unit-testable; [`prepare`] is the small async wrapper that resolves the
//! real folders and loads the version JSON.
//!
//! The second half of the module runs the game: [`launch_instance`] installs
//! the version when needed and starts it, [`spawn`] streams the process
//! output as "game-log" events, reports "game-exited" when it ends and
//! [`kill`] stops it.

use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use tauri::Emitter;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::oneshot;

use crate::auth::{Account, AccountType};
use crate::error::AppError;
use crate::instance::{Instance, Loader};
use crate::meta::version::{self, Library, Version};

/// Launcher name reported to the game (telemetry / crash reports).
const LAUNCHER_NAME: &str = crate::paths::APP_NAME;
/// Launcher version reported to the game.
const LAUNCHER_VERSION: &str = env!("CARGO_PKG_VERSION");

/// The character that separates classpath entries: `;` on Windows, `:` on
/// Linux/macOS (kept here so the launch code is easy to port).
const CLASSPATH_SEPARATOR: &str = if cfg!(windows) { ";" } else { ":" };

/// Everything needed to start the game.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchCommand {
    /// Java executable to run (callers resolve it, e.g. auto-detect later).
    pub java: String,
    /// Full argument list: JVM options, main class, game arguments.
    pub args: Vec<String>,
    /// The game directory the process runs in (the instance's `minecraft/`).
    pub working_dir: String,
    /// Extra environment variables for the game (from the instance).
    pub env_vars: Vec<(String, String)>,
    /// Command run after the game exits, in the game directory (from the
    /// instance). `None` when the instance has none.
    pub post_exit_command: Option<String>,
}

impl LaunchCommand {
    /// The whole command as one line, for logs. Pieces containing spaces are
    /// quoted so the line can be copy-pasted into a shell.
    pub fn as_command_line(&self) -> String {
        let mut line = quote_if_needed(&self.java);
        for arg in &self.args {
            line.push(' ');
            line.push_str(&quote_if_needed(arg));
        }
        line
    }
}

/// Wraps a piece in double quotes when it contains a space.
fn quote_if_needed(piece: &str) -> String {
    if piece.contains(' ') {
        format!("\"{piece}\"")
    } else {
        piece.to_string()
    }
}

/// Loads an instance's version JSON (cached copy as offline fallback) and
/// builds its launch command. This is what a "launch instance" command calls.
/// `version` is the (already loader-merged, see [`resolved_version`]) version
/// JSON to launch with.
pub async fn prepare(
    instances_dir: &Path,
    instance: &Instance,
    account: &Account,
    java: &str,
    version: &Version,
    auth: Option<&crate::auth::AuthlibLaunch>,
) -> Result<LaunchCommand, AppError> {
    let root = crate::paths::root_dir()?;
    let game_dir = crate::instance::minecraft_dir(instances_dir, &instance.id);
    tokio::fs::create_dir_all(&game_dir).await?;

    let command =
        build_command_with_auth(&version, instance, account, java, &root, &game_dir, auth)?;
    tracing::info!("launch command: {}", command.as_command_line());
    Ok(command)
}

/// Builds the full command line for one instance and offline account.
///
/// `root` is the launcher root (`libraries/`, `assets/`, `versions/` live in
/// it) and `game_dir` the instance's `minecraft/` folder.
pub fn build_command(
    version: &Version,
    instance: &Instance,
    account: &Account,
    java: &str,
    root: &Path,
    game_dir: &Path,
) -> Result<LaunchCommand, AppError> {
    build_command_with_auth(version, instance, account, java, root, game_dir, None)
}

/// Builds the full command line for one instance and account. Authlib
/// accounts need `auth`: their fresh access token and the authlib-injector
/// jar, which is added as a `-javaagent` flag.
pub fn build_command_with_auth(
    version: &Version,
    instance: &Instance,
    account: &Account,
    java: &str,
    root: &Path,
    game_dir: &Path,
    auth: Option<&crate::auth::AuthlibLaunch>,
) -> Result<LaunchCommand, AppError> {
    // Microsoft accounts need real tokens, which this phase does not have.
    let (access_token, user_type, javaagent) = match account.kind {
        AccountType::Offline => {
            // Offline accounts normally launch with accessToken 0 / legacy.
            // When `auth` is given it is the local skin server: the javaagent
            // makes the game load the skin assigned to this account only.
            let javaagent = auth.map(|launch| {
                format!(
                    "-javaagent:{}={}",
                    launch.injector.display(),
                    launch.api_root
                )
            });
            ("0".to_string(), "legacy", javaagent)
        }
        AccountType::Authlib => {
            let launch = auth.ok_or_else(|| AppError::message("Sign in to this account again"))?;
            let javaagent = format!(
                "-javaagent:{}={}",
                launch.injector.display(),
                launch.api_root
            );
            (launch.access_token.clone(), "mojang", Some(javaagent))
        }
        AccountType::Microsoft => {
            return Err(AppError::message(
                "Only offline accounts can be launched right now",
            ));
        }
    };

    let libraries_dir = root.join("libraries");
    let assets_dir = root.join("assets");
    let natives_dir = root.join("versions").join(&version.id).join("natives");
    let classpath = build_classpath(version, root);

    let placeholders = placeholders_for(
        version,
        account,
        &access_token,
        user_type,
        &libraries_dir,
        &assets_dir,
        &natives_dir,
        &classpath,
        game_dir,
    );

    // Authlib accounts need the injector agent before anything else. Then
    // memory comes first so the version's own JVM arguments (and the user's)
    // can still override a value if they contain one.
    let mut args: Vec<String> = Vec::new();
    if let Some(javaagent) = javaagent {
        args.push(javaagent);
    }
    args.push(format!("-Xms{}M", instance.memory_min));
    args.push(format!("-Xmx{}M", instance.memory_max));

    // JVM arguments declared by the version JSON (empty for old versions).
    let version_jvm: Vec<String> = version
        .jvm_arguments()
        .iter()
        .map(|piece| substitute(piece, &placeholders))
        .collect();
    let has_library_path = version_jvm
        .iter()
        .any(|piece| piece.starts_with("-Djava.library.path="));
    let has_classpath = version_jvm
        .iter()
        .any(|piece| piece == "-cp" || piece == "-classpath" || piece.starts_with("-cp="));

    // Old versions describe no JVM arguments at all, but Java still needs the
    // natives folder and the classpath.
    if !has_library_path {
        args.push(format!("-Djava.library.path={}", natives_dir.display()));
    }
    args.extend(version_jvm);
    if !has_classpath {
        args.push("-cp".to_string());
        args.push(classpath);
    }

    // Instance settings: the user's extra JVM flags (e.g. "-XX:+UseG1GC"),
    // which also lets them override the memory flags above.
    args.extend(instance.jvm_args.split_whitespace().map(str::to_owned));

    // Main class, then the game arguments from the version JSON.
    args.push(version.main_class.clone());
    args.extend(
        version
            .game_arguments()
            .iter()
            .map(|piece| substitute(piece, &placeholders)),
    );

    let command = LaunchCommand {
        java: java.to_string(),
        args,
        working_dir: game_dir.to_string_lossy().into_owned(),
        env_vars: parse_env_vars(&instance.env_vars),
        post_exit_command: finished_command(&instance.post_exit_command),
    };
    tracing::debug!("built launch command: {}", command.as_command_line());
    Ok(command)
}

/// Builds the Java classpath: every active library's plain jar in manifest
/// order, then the client jar (see AGENTS.md).
fn build_classpath(version: &Version, root: &Path) -> String {
    let libraries_dir = root.join("libraries");
    let mut entries: Vec<String> = Vec::new();

    for library in version.active_libraries() {
        if let Some(path) = library_jar_path(library) {
            entries.push(
                join_maven_path(&libraries_dir, &path)
                    .to_string_lossy()
                    .into_owned(),
            );
        }
    }
    entries.push(
        root.join("versions")
            .join(&version.id)
            .join(format!("{}.jar", version.id))
            .to_string_lossy()
            .into_owned(),
    );
    entries.join(CLASSPATH_SEPARATOR)
}

/// Joins a slash-separated maven path ("com/mojang/netty/...jar") onto a
/// folder using the platform separator, so logged paths look normal on
/// Windows instead of mixing `\` and `/`.
fn join_maven_path(folder: &Path, relative: &str) -> std::path::PathBuf {
    let mut path = folder.to_path_buf();
    for part in relative.split('/').filter(|part| !part.is_empty()) {
        path.push(part);
    }
    path
}

/// The path of a library's plain jar below `libraries/`, or `None` for
/// libraries that only have native-classifier jars (those go in the natives
/// folder instead of the classpath).
fn library_jar_path(library: &Library) -> Option<String> {
    if let Some(downloads) = &library.downloads {
        // `artifact` is the normal jar; natives-only libraries lack it.
        let artifact = downloads.artifact.as_ref()?;
        return Some(
            artifact
                .path
                .clone()
                .unwrap_or_else(|| crate::install::maven_path(&library.name, None)),
        );
    }
    // Very old metadata has no `downloads` block; derive the maven path from
    // the coordinates instead (the same layout the installer uses).
    Some(crate::install::maven_path(&library.name, None))
}

/// Every value a `${placeholder}` can expand to for this launch.
fn placeholders_for(
    version: &Version,
    account: &Account,
    access_token: &str,
    user_type: &str,
    libraries_dir: &Path,
    assets_dir: &Path,
    natives_dir: &Path,
    classpath: &str,
    game_dir: &Path,
) -> HashMap<&'static str, String> {
    let version_type = version.r#type.as_deref().unwrap_or("release").to_string();

    HashMap::from([
        ("auth_player_name", account.username.clone()),
        // The game accepts the UUID with or without dashes (Minecraft Wiki).
        ("auth_uuid", account.uuid.clone()),
        ("auth_access_token", access_token.to_string()),
        // Pre-1.6 versions use this combined `--session` value.
        (
            "auth_session",
            format!("token:{access_token}:{}", account.uuid),
        ),
        ("user_type", user_type.to_string()),
        ("user_properties", "{}".to_string()),
        ("clientid", String::new()),
        ("auth_xuid", String::new()),
        ("version_name", version.id.clone()),
        ("version_type", version_type),
        ("game_directory", game_dir.to_string_lossy().into_owned()),
        ("assets_root", assets_dir.to_string_lossy().into_owned()),
        ("assets_index_name", version.asset_index.id.clone()),
        // Old (pre-1.7) versions read assets from this unpacked folder.
        (
            "game_assets",
            assets_dir
                .join("virtual")
                .join(&version.asset_index.id)
                .to_string_lossy()
                .into_owned(),
        ),
        (
            "natives_directory",
            natives_dir.to_string_lossy().into_owned(),
        ),
        ("classpath", classpath.to_string()),
        ("classpath_separator", CLASSPATH_SEPARATOR.to_string()),
        (
            "library_directory",
            libraries_dir.to_string_lossy().into_owned(),
        ),
        ("launcher_name", LAUNCHER_NAME.to_string()),
        ("launcher_version", LAUNCHER_VERSION.to_string()),
    ])
}

/// Replaces every `${name}` in `text` with its value. Unknown placeholders
/// are left alone and logged: they should only appear behind feature rules
/// that never match, so seeing one means the launcher is missing a value.
fn substitute(text: &str, placeholders: &HashMap<&'static str, String>) -> String {
    let mut result = text.to_string();
    for (name, value) in placeholders {
        result = result.replace(&format!("${{{name}}}"), value);
    }
    if result.contains("${") {
        tracing::warn!("launch argument '{result}' still contains a placeholder");
    }
    result
}

/// Parses the instance's environment variables: one `KEY=VALUE` per line.
/// Blank lines and lines without `=` are skipped; everything after the
/// *first* `=` belongs to the value (values may contain `=`).
fn parse_env_vars(text: &str) -> Vec<(String, String)> {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .filter_map(|line| {
            let (key, value) = line.split_once('=')?;
            let key = key.trim();
            if key.is_empty() {
                return None;
            }
            Some((key.to_string(), value.trim().to_string()))
        })
        .collect()
}

/// `Some(command)` when the user typed one (trimmed), `None` otherwise.
fn finished_command(text: &str) -> Option<String> {
    let trimmed = text.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

/// Runs one user command (pre-launch or post-exit) in `working_dir` with the
/// instance's environment variables. Through the platform shell, so things
/// like `echo`, `xcopy` or `python script.py` work as typed.
async fn run_side_command(
    command: &str,
    working_dir: &str,
    env_vars: &[(String, String)],
) -> Result<(), AppError> {
    #[cfg(windows)]
    let mut side = {
        let mut side = tokio::process::Command::new("cmd");
        side.args(["/C", command]);
        side
    };
    #[cfg(not(windows))]
    let mut side = {
        let mut side = tokio::process::Command::new("sh");
        side.args(["-c", command]);
        side
    };
    side.current_dir(working_dir)
        .envs(env_vars.iter().map(|(key, value)| (key, value)));
    #[cfg(windows)]
    {
        // Never flash a console window for the side command.
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        side.creation_flags(CREATE_NO_WINDOW);
    }

    let status = side.status().await.map_err(|error| {
        AppError::message(format!("could not run the command '{command}': {error}"))
    })?;
    if !status.success() {
        return Err(AppError::message(format!(
            "the command '{command}' failed (exit code {})",
            status
                .code()
                .map(|code| code.to_string())
                .unwrap_or_else(|| "unknown".into())
        )));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Running the game
// ---------------------------------------------------------------------------

/// One line of game output, emitted to the frontend as "game-log".
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLogEvent {
    /// Instance whose game printed the line.
    pub instance_id: String,
    /// Which pipe it came from: "stdout" or "stderr".
    pub stream: String,
    /// The line itself, without its newline.
    pub line: String,
}

/// Emitted to the frontend as "game-exited" once the process is gone.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameExitedEvent {
    /// Instance whose game ended.
    pub instance_id: String,
    /// Exit code, or `None` when killed or the OS could not report one.
    pub code: Option<i32>,
    /// When the game started (ms since the Unix epoch), for play-time tracking.
    pub started_at: i64,
    /// How long the game ran, in ms (the launcher adds this to the
    /// instance's total play time).
    pub duration_ms: i64,
}

/// The current time as ms since the Unix epoch (0 before 1970, which should
/// never happen). Same format the frontend's `Date.now()` produces.
fn now_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// Kill handles of running games, keyed by instance id. Sending on the
/// channel asks the task that owns the child process to stop it.
fn running_games() -> &'static Mutex<HashMap<String, oneshot::Sender<()>>> {
    static RUNNING: OnceLock<Mutex<HashMap<String, oneshot::Sender<()>>>> = OnceLock::new();
    RUNNING.get_or_init(|| Mutex::new(HashMap::new()))
}

/// The Java executable configured for an instance, if any: its `java_path`.
/// `None` means "find one installed, or download it" (see
/// `java::download::ensure_runtime`) — the user never has to install Java.
pub fn java_executable(instance: &Instance) -> Option<String> {
    instance
        .java_path
        .as_deref()
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(str::to_string)
}

/// The Java major version a version JSON needs: its `javaVersion` block,
/// defaulting to 8 for the very old versions that predate the block.
pub fn required_java_major(version: &Version) -> i32 {
    version
        .java_version
        .as_ref()
        .map(|java| java.major_version)
        .unwrap_or(8)
}

/// Fetches the version JSON an instance launches: the vanilla one, or the
/// mod loader's profile merged over it when the instance uses Fabric or
/// Quilt. Also returns the loader's own libraries (empty for vanilla) so the
/// caller can make sure they are downloaded.
async fn resolved_version(instance: &Instance) -> Result<(Version, Vec<Library>), AppError> {
    let vanilla = version::fetch_version_by_id(&instance.mc_version).await?;
    match instance.loader {
        Loader::None => Ok((vanilla, Vec::new())),
        Loader::Fabric | Loader::Quilt => {
            let loader_version = instance
                .loader_version
                .as_deref()
                .map(str::trim)
                .filter(|version| !version.is_empty())
                .ok_or_else(|| {
                    AppError::message(
                        "This instance has no loader version chosen — pick one in its settings",
                    )
                })?;
            let profile = crate::loaders::fetch_profile(
                instance.loader,
                &instance.mc_version,
                loader_version,
            )
            .await?;
            tracing::info!(
                "merged {} {} profile '{}' over {}",
                instance.loader.as_str(),
                loader_version,
                profile.main_class,
                instance.mc_version
            );
            let loader_libraries = profile.libraries.clone();
            Ok((
                crate::loaders::merge_versions(&vanilla, &profile),
                loader_libraries,
            ))
        }
    }
}

/// Installs the version if needed, resolves Java (downloading a runtime when
/// none is installed) and starts the game. Returns the Java process id.
pub async fn launch_instance(
    instances_dir: &Path,
    instance: &Instance,
    account: &Account,
    app: &tauri::AppHandle,
) -> Result<u32, AppError> {
    let root = crate::paths::root_dir()?;

    // Sharing guard: two instances that share a folder must never run at the
    // same time, because both games would write to the same worlds. Use the
    // explicit paths helper so tests and the app behave the same way; the
    // paths are ignored when this instance is in no sharing group.
    if let (Ok(sync_file), Ok(shared_dir)) = (crate::paths::sync_file(), crate::paths::shared_dir())
    {
        match crate::sharing::launch_conflict(
            &sync_file,
            instances_dir,
            &instance.id,
            &running_instances(),
        )
        .await
        {
            Ok(Some(conflict)) => return Err(conflict),
            Ok(None) => {}
            // A broken sync.json must not stop the game from starting.
            Err(error) => {
                tracing::warn!("could not check shared folders before launch: {error}")
            }
        }
        // Make sure the folder links exist and the newest file items are in
        // place. A failure here is only a warning: launch must go on.
        if let Err(error) = crate::sharing::before_launch(
            &sync_file,
            &shared_dir,
            instances_dir,
            &instance.id,
        )
        .await
        {
            tracing::warn!("could not prepare shared folders before launch: {error}");
        }
    }

    // Authlib accounts sign in through their own account server: refresh the
    // token and make sure the injector jar is ready before starting the game.
    let auth = if account.kind == AccountType::Authlib {
        let client = crate::http::builder().build()?;
        let store = crate::auth::tokens::CredentialManagerStore::new();
        let tools_dir = crate::paths::tools_dir()?;
        Some(crate::auth::prepare_authlib_launch(&client, &store, &tools_dir, account).await?)
    } else {
        None
    };

    // One cancel token and one progress stream cover everything this launch
    // downloads — a Java runtime and/or the version itself — so the install
    // dialog's Cancel button works during both.
    let cancel = crate::install::register_cancel_token(&instance.mc_version);
    let progress = crate::install::progress_events(app.clone());
    let result = start_game(
        instances_dir,
        instance,
        account,
        &root,
        &cancel,
        Some(progress),
        app,
        auth.as_ref(),
    )
    .await;
    crate::install::unregister_cancel_token(&instance.mc_version);
    result
}

/// The part of [`launch_instance`] before the process spawns. Split out so
/// the cancel token is unregistered on every exit path, errors included.
async fn start_game(
    instances_dir: &Path,
    instance: &Instance,
    account: &Account,
    root: &Path,
    cancel: &crate::install::CancelToken,
    progress: Option<crate::install::InstallProgressCallback>,
    app: &tauri::AppHandle,
    auth: Option<&crate::auth::AuthlibLaunch>,
) -> Result<u32, AppError> {
    let (version, loader_libraries) = resolved_version(instance).await?;

    // Java first: nothing else matters without it. A configured java_path
    // wins; otherwise find an installed runtime or download one for the
    // version's required major version (stages "java-download" and
    // "java-extract" in the install-progress events).
    let java = match java_executable(instance) {
        Some(java) => java,
        None => {
            let major = required_java_major(&version);
            let runtime =
                crate::java::download::ensure_runtime(major, root, cancel, progress.clone())
                    .await?;
            runtime.to_string_lossy().into_owned()
        }
    };

    // The game files, then the process itself.
    if !crate::install::is_installed(root, &instance.mc_version) {
        tracing::info!(
            "version {} is not installed yet; installing before launch",
            instance.mc_version
        );
        crate::install::install_version(&version, root, cancel, progress.clone()).await?;
    }
    // Loader libraries are not part of the version install, so a fresh
    // install does not cover them when the instance got its loader later.
    crate::install::install_libraries(&loader_libraries, root, cancel, progress).await?;

    // An older version wrote an "AtomicMC Skin" pack that replaced the game's
    // default skin textures (which also changed other players' default skins
    // in multiplayer). It is never written again; remove any copy left behind.
    let game_dir = crate::instance::minecraft_dir(instances_dir, &instance.id);
    if let Err(error) = crate::skin_apply::remove_skin_pack(&game_dir).await {
        tracing::warn!("could not remove the old offline skin pack: {error}");
    }

    // Offline accounts with an assigned skin are launched with authlib-injector
    // pointed at a local skin server, so the skin belongs to this account's
    // profile and other players keep their own skins. A cosmetic failure must
    // never stop the game: it only warns and launches without the skin.
    let local_auth = if account.kind == AccountType::Offline {
        start_offline_skin(account).await
    } else {
        None
    };
    let (skin_server, skin_auth) = match local_auth {
        Some((launch, server)) => (Some(server), Some(launch)),
        None => (None, None),
    };
    let effective_auth = auth.or(skin_auth.as_ref());

    let command = prepare(instances_dir, instance, account, &java, &version, effective_auth).await?;

    // The pre-launch command runs before the game; if it fails, the launch
    // is aborted so the user sees why.
    if let Some(pre) = finished_command(&instance.pre_launch_command) {
        tracing::info!("running pre-launch command: {pre}");
        run_side_command(&pre, &command.working_dir, &command.env_vars).await?;
    }

    spawn(&command, &instance.id, app, skin_server)
}

/// Starts the local skin server for an offline account that has a skin
/// assigned. Returns the authlib-injector launch info and the server handle
/// (which stops the server when dropped), or `None` when there is no skin or
/// anything goes wrong. Failures are logged, never returned: a cosmetic skin
/// must not stop the game from launching.
async fn start_offline_skin(
    account: &Account,
) -> Option<(crate::auth::AuthlibLaunch, crate::skin_server::LocalSkinServer)> {
    let file = match crate::paths::skin_assignments_file() {
        Ok(file) => file,
        Err(error) => {
            tracing::warn!("could not find the skin assignments file: {error}");
            return None;
        }
    };
    let skin_id = match crate::skin_apply::assigned(&file, &account.uuid).await {
        Ok(Some(id)) => id,
        Ok(None) => return None,
        Err(error) => {
            tracing::warn!("could not read the skin assignments: {error}");
            return None;
        }
    };
    let skins_dir = match crate::paths::skins_dir() {
        Ok(dir) => dir,
        Err(error) => {
            tracing::warn!("could not find the skin library folder: {error}");
            return None;
        }
    };
    let entry = match crate::skins::get(&skins_dir, &skin_id).await {
        Ok(entry) => entry,
        Err(error) => {
            tracing::warn!(
                "could not read the skin assigned to {}: {error}",
                account.username
            );
            return None;
        }
    };
    let skin_png = match crate::skins::read_png(&skins_dir, &skin_id).await {
        Ok(bytes) => bytes,
        Err(error) => {
            tracing::warn!(
                "could not read the skin assigned to {}: {error}",
                account.username
            );
            return None;
        }
    };
    let tools_dir = match crate::paths::tools_dir() {
        Ok(dir) => dir,
        Err(error) => {
            tracing::warn!("could not find the tools folder: {error}");
            return None;
        }
    };
    let client = match crate::http::builder().build() {
        Ok(client) => client,
        Err(error) => {
            tracing::warn!("could not prepare the offline skin: {error}");
            return None;
        }
    };
    let injector = match crate::auth::authlib::ensure_injector(&client, &tools_dir).await {
        Ok(path) => path,
        Err(error) => {
            tracing::warn!("could not get authlib-injector for the offline skin: {error}");
            return None;
        }
    };
    let key_file = crate::skin_server::key_file(&tools_dir);
    let slim = entry.model == crate::skins::SkinModel::Slim;
    let server = match crate::skin_server::LocalSkinServer::start(
        &account.uuid,
        &account.username,
        &skin_png,
        slim,
        &key_file,
    )
    .await
    {
        Ok(server) => server,
        Err(error) => {
            tracing::warn!("could not start the local skin server: {error}");
            return None;
        }
    };
    let launch = crate::auth::AuthlibLaunch {
        access_token: "0".to_string(),
        api_root: server.api_root().to_string(),
        injector,
    };
    tracing::info!(
        "serving the offline skin of '{}' from {}",
        account.username,
        server.api_root()
    );
    Some((launch, server))
}

/// Ids of every instance whose game is running right now.
pub fn running_instances() -> Vec<String> {
    let mut ids: Vec<String> = running_games()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .keys()
        .cloned()
        .collect();
    ids.sort();
    ids
}

/// Asks a running instance's game to stop. The "game-exited" event follows.
pub fn kill(instance_id: &str) -> Result<(), AppError> {
    let sender = running_games()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .remove(instance_id);
    match sender {
        Some(sender) => {
            // The exit task is waiting on this channel and kills the child.
            // A closed channel means the game already ended on its own.
            if sender.send(()).is_err() {
                tracing::debug!("instance {instance_id} already stopped; no kill needed");
            }
            tracing::info!("killing the game of instance {instance_id}");
            Ok(())
        }
        None => Err(AppError::message("This instance is not running")),
    }
}

/// Receives one game log line (the real app turns this into an event).
type LogCallback = std::sync::Arc<dyn Fn(GameLogEvent) + Send + Sync>;
/// Receives the exit notice (the real app turns this into an event).
type ExitCallback = std::sync::Arc<dyn Fn(GameExitedEvent) + Send + Sync>;

/// Starts the game, streams its output as "game-log" events and emits
/// "game-exited" when it ends. Returns the process id. Also tracks play
/// time: "last played" is written when the game starts, the session length
/// is added to the instance's total when it exits.
pub fn spawn(
    command: &LaunchCommand,
    instance_id: &str,
    app: &tauri::AppHandle,
    skin_server: Option<crate::skin_server::LocalSkinServer>,
) -> Result<u32, AppError> {
    let log_app = app.clone();
    let exit_app = app.clone();
    let started_at = now_millis();
    let pid = spawn_tracked(
        command,
        instance_id,
        std::sync::Arc::new(move |event| {
            if let Err(error) = log_app.emit("game-log", event) {
                tracing::warn!("could not send the game log to the frontend: {error}");
            }
        }),
        std::sync::Arc::new(move |event| {
            let exit_app = exit_app.clone();
            // Run the exit work on a background task so the process wait loop
            // is never held up by disk work or by the frontend.
            tokio::spawn(async move {
                // Copy shared file items (options.txt, servers.dat) back into
                // the shared folder before the game is reported as ended, so
                // the next launch sees them. Sharing failures are only logged.
                match (
                    crate::paths::sync_file(),
                    crate::paths::shared_dir(),
                    crate::paths::instances_dir(),
                ) {
                    (Ok(sync_file), Ok(shared_dir), Ok(instances_dir)) => {
                        if let Err(error) = crate::sharing::after_exit(
                            &sync_file,
                            &shared_dir,
                            &instances_dir,
                            &event.instance_id,
                        )
                        .await
                        {
                            tracing::warn!(
                                "could not copy shared files after the game exited: {error}"
                            );
                        }
                    }
                    _ => tracing::warn!("could not resolve the folders for shared file sync"),
                }
                // Save the worlds changed by this session (PlusWorlds or
                // Everything scope only). Never fails the exit.
                crate::snapshots::auto_snapshot_on_game_exit(&exit_app, &event.instance_id).await;
                if let Err(error) = exit_app.emit("game-exited", event.clone()) {
                    tracing::warn!("could not send the game exit to the frontend: {error}");
                }
                // Add the session length to the instance's total play time.
                match crate::paths::instances_dir() {
                    Ok(dir) => {
                        if let Err(error) = crate::instance::record_play(
                            &dir,
                            &event.instance_id,
                            event.started_at,
                            event.duration_ms,
                        )
                        .await
                        {
                            tracing::warn!("could not record the play time: {error}");
                        }
                    }
                    Err(error) => {
                        tracing::warn!("could not resolve the instances folder: {error}")
                    }
                }
            });
        }),
        // The local skin server lives exactly as long as the game process:
        // dropping it (on spawn failure or when the game exits) stops it.
        skin_server,
    )?;

    // Mark "last played" right away (duration 0 = no time added yet), so a
    // launcher crash still leaves a sensible "last played" behind.
    let record_id = instance_id.to_string();
    tokio::spawn(async move {
        match crate::paths::instances_dir() {
            Ok(dir) => {
                if let Err(error) =
                    crate::instance::record_play(&dir, &record_id, started_at, 0).await
                {
                    tracing::warn!("could not record the play start: {error}");
                }
            }
            Err(error) => tracing::warn!("could not resolve the instances folder: {error}"),
        }
    });

    Ok(pid)
}

/// The part of [`spawn`] that does not know about Tauri: it calls `on_log`
/// for every output line and `on_exit` once the process is gone. Separate so
/// tests can run a real (short-lived) process without an app handle.
fn spawn_tracked(
    command: &LaunchCommand,
    instance_id: &str,
    on_log: LogCallback,
    on_exit: ExitCallback,
    skin_server: Option<crate::skin_server::LocalSkinServer>,
) -> Result<u32, AppError> {
    // Claim the slot before spawning: two Play clicks must not start two
    // games for the same instance.
    let mut games = running_games()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if games.contains_key(instance_id) {
        return Err(AppError::message("This instance is already running"));
    }

    let mut process = tokio::process::Command::new(&command.java);
    process
        .args(&command.args)
        .current_dir(&command.working_dir)
        // The instance's custom environment variables.
        .envs(command.env_vars.iter().map(|(key, value)| (key, value)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // On Windows java.exe would otherwise open its own console window.
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        process.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = process.spawn().map_err(|error| {
        AppError::message(format!(
            "Could not start Java ({}): {error}. Is Java installed and on PATH?",
            command.java
        ))
    })?;
    let pid = child.id().unwrap_or(0);
    tracing::info!("started instance {instance_id} (pid {pid})");

    // One task per pipe: each line becomes a "game-log" event.
    if let Some(stdout) = child.stdout.take() {
        spawn_log_reader(stdout, instance_id.to_string(), "stdout", on_log.clone());
    }
    if let Some(stderr) = child.stderr.take() {
        spawn_log_reader(stderr, instance_id.to_string(), "stderr", on_log);
    }

    let (kill_tx, kill_rx) = oneshot::channel::<()>();
    games.insert(instance_id.to_string(), kill_tx);
    drop(games);

    // The session clock starts when the process is actually up; the exit
    // task uses it for the "started at"/duration play-time fields.
    let started_at = now_millis();

    // Wait for the process (or a kill request), run the instance's post-exit
    // command, then report the exit code.
    let instance = instance_id.to_string();
    let post_exit = command.post_exit_command.clone();
    let working_dir = command.working_dir.clone();
    let env_vars = command.env_vars.clone();
    tokio::spawn(async move {
        // Kept until this task ends (or is dropped), so the skin server runs
        // for as long as the game is alive and stops when it exits.
        let _skin_server = skin_server;
        let status = tokio::select! {
            result = child.wait() => match result {
                Ok(status) => Some(status),
                Err(error) => {
                    // The process is gone, but we do not know its exit code.
                    tracing::warn!("could not wait for instance {instance}: {error}");
                    None
                }
            },
            _ = kill_rx => {
                if let Err(error) = child.kill().await {
                    tracing::warn!("could not kill instance {instance}: {error}");
                }
                match child.wait().await {
                    Ok(status) => Some(status),
                    Err(error) => {
                        tracing::warn!("could not wait for the killed instance {instance}: {error}");
                        None
                    }
                }
            }
        };
        running_games()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .remove(&instance);
        let code = status.and_then(|status| status.code());
        tracing::info!("instance {instance} exited with code {code:?}");
        // The post-exit command runs before the "game-exited" event so the
        // log stays in order; its failures must never upset the launcher.
        if let Some(post) = &post_exit {
            tracing::info!("running post-exit command: {post}");
            if let Err(error) = run_side_command(post, &working_dir, &env_vars).await {
                tracing::warn!("post-exit command failed: {error}");
            }
        }
        on_exit(GameExitedEvent {
            instance_id: instance,
            code,
            started_at,
            duration_ms: now_millis().saturating_sub(started_at),
        });
    });

    Ok(pid)
}

/// Reads one of the game's pipes line by line and reports "game-log" events.
fn spawn_log_reader<R>(reader: R, instance_id: String, stream: &'static str, on_log: LogCallback)
where
    R: tokio::io::AsyncRead + Unpin + Send + 'static,
{
    tokio::spawn(async move {
        let mut lines = BufReader::new(reader).lines();
        loop {
            match lines.next_line().await {
                Ok(Some(line)) => {
                    on_log(GameLogEvent {
                        instance_id: instance_id.clone(),
                        stream: stream.to_string(),
                        line,
                    });
                }
                Ok(None) => break, // the pipe closed
                Err(error) => {
                    tracing::warn!("could not read game {stream}: {error}");
                    break;
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;
    use crate::auth::{AccountData, offline_uuid};
    use crate::instance::Loader;
    use crate::meta::version::parse_version_json;

    /// Reads a real version JSON fixture (1.8.9 or 1.21.4).
    fn fixture_version(name: &str) -> Version {
        let text = std::fs::read_to_string(format!(
            concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/{}.json"),
            name
        ))
        .expect("fixture file should exist");
        parse_version_json(&text).expect("fixture should parse")
    }

    /// An instance with known memory settings and custom JVM arguments.
    fn test_instance(mc_version: &str) -> Instance {
        Instance {
            id: uuid::Uuid::new_v4().to_string(),
            name: "Test instance".to_string(),
            icon: String::new(),
            group: None,
            mc_version: mc_version.to_string(),
            loader: Loader::None,
            loader_version: None,
            java_path: None,
            notes: String::new(),
            memory_min: 512,
            memory_max: 4096,
            jvm_args: "-XX:+UseG1GC -Dcustom.setting=1".to_string(),
            env_vars: String::new(),
            pre_launch_command: String::new(),
            post_exit_command: String::new(),
            created: 0,
            last_played: None,
            play_time: 0,
            time_machine_scope: None,
        }
    }

    /// An offline account with the vanilla generated UUID.
    fn offline_account(name: &str) -> Account {
        Account {
            kind: AccountType::Offline,
            username: name.to_string(),
            uuid: offline_uuid(name),
            data: AccountData::Offline,
        }
    }

    /// The value after `flag` in an argument list (the way Java reads them).
    fn value_after<'a>(args: &'a [String], flag: &str) -> Option<&'a str> {
        let index = args.iter().position(|arg| arg == flag)?;
        args.get(index + 1).map(String::as_str)
    }

    /// How many times `needle` appears in `args`.
    fn count(args: &[String], needle: &str) -> usize {
        args.iter().filter(|arg| arg.as_str() == needle).count()
    }

    #[test]
    fn builds_1_8_9_command_with_every_placeholder_filled() {
        let version = fixture_version("1.8.9");
        let instance = test_instance("1.8.9");
        let account = offline_account("Steve");
        let root = PathBuf::from("C:/data/AtomicMC");
        let game_dir = root.join("instances").join(&instance.id).join("minecraft");

        let command = build_command(&version, &instance, &account, "java.exe", &root, &game_dir)
            .expect("1.8.9 should build");

        assert_eq!(command.java, "java.exe");
        assert_eq!(command.working_dir, game_dir.to_string_lossy());

        // Memory, then the classpath Java needs (1.8.9 has no JVM arguments
        // in its JSON, so the launcher adds them).
        assert_eq!(command.args[0], "-Xms512M");
        assert_eq!(command.args[1], "-Xmx4096M");
        assert_eq!(
            command.args[2],
            format!(
                "-Djava.library.path={}",
                root.join("versions")
                    .join("1.8.9")
                    .join("natives")
                    .display()
            )
        );
        let cp_index = command
            .args
            .iter()
            .position(|arg| arg == "-cp")
            .expect("a classpath flag is added");
        let classpath = &command.args[cp_index + 1];
        assert!(
            classpath.contains(&format!(
                "{}versions{}1.8.9{}1.8.9.jar",
                std::path::MAIN_SEPARATOR,
                std::path::MAIN_SEPARATOR,
                std::path::MAIN_SEPARATOR
            )),
            "the client jar must end the classpath: {classpath}"
        );
        assert!(
            classpath.contains("netty-1.8.8.jar"),
            "libraries belong on the classpath: {classpath}"
        );
        assert!(
            !classpath.contains("natives"),
            "native classifier jars must not be on the classpath: {classpath}"
        );

        // Custom JVM args sit between the version JVM args and the main class.
        let main_index = command
            .args
            .iter()
            .position(|arg| *arg == version.main_class)
            .expect("main class is present");
        assert_eq!(count(&command.args, &version.main_class), 1);
        let custom = command
            .args
            .iter()
            .position(|arg| arg == "-XX:+UseG1GC")
            .expect("custom JVM args are kept");
        assert!(custom > cp_index && custom < main_index);
        assert!(command.args.contains(&"-Dcustom.setting=1".to_string()));

        // Game arguments from the old `minecraftArguments` string.
        let args = &command.args[main_index..];
        assert_eq!(value_after(args, "--username"), Some("Steve"));
        assert_eq!(value_after(args, "--uuid"), Some(account.uuid.as_str()));
        assert_eq!(value_after(args, "--accessToken"), Some("0"));
        assert_eq!(value_after(args, "--userType"), Some("legacy"));
        assert_eq!(value_after(args, "--version"), Some("1.8.9"));
        assert_eq!(value_after(args, "--assetIndex"), Some("1.8"));
        assert_eq!(
            value_after(args, "--assetsDir"),
            Some(root.join("assets").to_string_lossy().as_ref())
        );
        assert_eq!(
            value_after(args, "--gameDir"),
            Some(game_dir.to_string_lossy().as_ref())
        );
        assert_eq!(value_after(args, "--userProperties"), Some("{}"));

        // Nothing leaked through unfilled.
        assert!(command.args.iter().all(|arg| !arg.contains("${")));
        // And the full line reads like a real launch command.
        let line = command.as_command_line();
        assert!(line.starts_with("java.exe -Xms512M -Xmx4096M "));
        assert!(line.contains("net.minecraft.client.main.Main --username Steve"));
        // `cargo test launch -- --nocapture` prints the line for inspection.
        println!("1.8.9:\n{line}");
    }

    #[test]
    fn builds_1_21_4_command_from_the_new_argument_format() {
        let version = fixture_version("1.21.4");
        let instance = test_instance("1.21.4");
        let account = offline_account("Alex");
        let root = PathBuf::from("C:/data/AtomicMC");
        let game_dir = root.join("instances").join(&instance.id).join("minecraft");

        let command = build_command(&version, &instance, &account, "javaw.exe", &root, &game_dir)
            .expect("1.21.4 should build");

        let natives_dir = root.join("versions").join("1.21.4").join("natives");
        let natives = format!("-Djava.library.path={}", natives_dir.display());

        // The version's own JVM arguments are used, with our values filled in.
        assert!(
            command.args.contains(&natives),
            "the version's natives flag should be substituted, not duplicated"
        );
        assert_eq!(
            command.args.iter().filter(|arg| *arg == &natives).count(),
            1
        );
        assert!(
            command
                .args
                .contains(&format!("-Djna.tmpdir={}", natives_dir.display()))
        );
        assert!(
            command
                .args
                .contains(&format!("-Dminecraft.launcher.brand={LAUNCHER_NAME}"))
        );
        assert!(
            command
                .args
                .contains(&format!("-Dminecraft.launcher.version={LAUNCHER_VERSION}"))
        );

        // Windows-only rule applied, macOS-only rule dropped.
        assert!(
            command
                .args
                .iter()
                .any(|arg| arg.starts_with("-XX:HeapDumpPath="))
        );
        assert!(!command.args.contains(&"-XstartOnFirstThread".to_string()));

        // Exactly one classpath, and it is the client jar plus libraries.
        assert_eq!(count(&command.args, "-cp"), 1);
        let cp_index = command
            .args
            .iter()
            .position(|arg| arg == "-cp")
            .expect("classpath flag");
        let classpath = &command.args[cp_index + 1];
        assert!(classpath.contains("versions") && classpath.ends_with("1.21.4.jar"));
        assert!(classpath.contains("lwjgl"));
        // Since 1.19 the LWJGL native jars are separate library entries *on
        // the classpath*; the rules keep the Windows ones and drop the rest.
        assert!(classpath.contains("natives-windows"));
        assert!(!classpath.contains("natives-linux"));
        assert!(!classpath.contains("natives-macos"));

        // The instance's extra JVM arguments are kept, memory is applied, and
        // the main class comes after all JVM options.
        let main_index = command
            .args
            .iter()
            .position(|arg| *arg == version.main_class)
            .expect("main class");
        assert_eq!(command.args[0], "-Xms512M");
        assert_eq!(command.args[1], "-Xmx4096M");
        let custom = command
            .args
            .iter()
            .position(|arg| arg == "-XX:+UseG1GC")
            .expect("custom JVM arg");
        assert!(custom > cp_index && custom < main_index);

        // Game arguments: values substituted, feature-gated ones left out.
        let args = &command.args[main_index..];
        assert_eq!(value_after(args, "--username"), Some("Alex"));
        assert_eq!(value_after(args, "--uuid"), Some(account.uuid.as_str()));
        assert_eq!(value_after(args, "--accessToken"), Some("0"));
        assert_eq!(value_after(args, "--userType"), Some("legacy"));
        assert_eq!(value_after(args, "--clientId"), Some(""));
        assert_eq!(value_after(args, "--xuid"), Some(""));
        assert_eq!(value_after(args, "--versionType"), Some("release"));
        assert!(!args.contains(&"--demo".to_string()));
        assert!(!args.contains(&"--width".to_string()));
        assert!(command.args.iter().all(|arg| !arg.contains("${")));
        // `cargo test launch -- --nocapture` prints the line for inspection.
        println!("1.21.4:\n{}", command.as_command_line());
    }

    #[test]
    fn memory_and_custom_jvm_arguments_come_from_the_instance() {
        let version = fixture_version("1.21.4");
        let mut instance = test_instance("1.21.4");
        instance.memory_min = 1024;
        instance.memory_max = 8192;
        instance.jvm_args = "-XX:MaxGCPauseMillis=50".to_string();

        let command = build_command(
            &version,
            &instance,
            &offline_account("Steve"),
            "java",
            Path::new("C:/data/AtomicMC"),
            Path::new("C:/data/AtomicMC/instances/x/minecraft"),
        )
        .expect("should build");

        assert!(command.args.contains(&"-Xms1024M".to_string()));
        assert!(command.args.contains(&"-Xmx8192M".to_string()));
        assert!(
            command
                .args
                .contains(&"-XX:MaxGCPauseMillis=50".to_string())
        );
    }

    #[test]
    fn java_comes_from_instance_settings_or_is_auto_resolved() {
        let mut instance = test_instance("1.21.4");
        // No configured path: the launcher finds or downloads a runtime.
        assert_eq!(java_executable(&instance), None);
        // Blank paths are ignored too.
        instance.java_path = Some("   ".to_string());
        assert_eq!(java_executable(&instance), None);
        // A configured path wins over the automatic search.
        instance.java_path = Some("C:\\Java\\bin\\javaw.exe".to_string());
        assert_eq!(
            java_executable(&instance),
            Some("C:\\Java\\bin\\javaw.exe".to_string())
        );
    }

    #[test]
    fn required_java_major_comes_from_the_version_json() {
        // Real fixtures: 1.8.9 needs Java 8, 1.21.4 needs Java 21.
        assert_eq!(required_java_major(&fixture_version("1.8.9")), 8);
        assert_eq!(required_java_major(&fixture_version("1.21.4")), 21);
        // Versions without a `javaVersion` block default to Java 8.
        let mut ancient = fixture_version("1.8.9");
        ancient.java_version = None;
        assert_eq!(required_java_major(&ancient), 8);
    }

    /// A unique instance id per test that starts a real process.
    #[cfg(windows)]
    fn process_test_id() -> String {
        static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);
        format!(
            "launch-test-{}",
            NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst)
        )
    }

    /// Runs a real short-lived process through the spawn bookkeeping and
    /// checks that both pipes are streamed and the exit code is reported.
    #[cfg(windows)]
    #[tokio::test]
    async fn spawn_streams_output_and_reports_the_exit_code() {
        use std::sync::Arc;
        use std::time::Duration;

        let instance_id = process_test_id();
        let logs: Arc<Mutex<Vec<GameLogEvent>>> = Arc::default();
        let exited: Arc<Mutex<Option<GameExitedEvent>>> = Arc::default();
        let notify = Arc::new(tokio::sync::Notify::new());

        // `ping` keeps the process alive briefly so the Running state can be
        // observed, then two lines are printed and the process exits with 3.
        let command = LaunchCommand {
            java: "cmd.exe".to_string(),
            args: vec![
                "/C".to_string(),
                "ping -n 2 127.0.0.1 >nul & echo hello-out & echo hello-err 1>&2 & exit 3"
                    .to_string(),
            ],
            working_dir: std::env::temp_dir().to_string_lossy().into_owned(),
            env_vars: Vec::new(),
            post_exit_command: None,
        };

        let logs_task = logs.clone();
        let exited_task = exited.clone();
        let notify_task = notify.clone();
        let pid = spawn_tracked(
            &command,
            &instance_id,
            Arc::new(move |event| logs_task.lock().expect("logs").push(event)),
            Arc::new(move |event| {
                *exited_task.lock().expect("exit") = Some(event);
                notify_task.notify_one();
            }),
            None,
        )
        .expect("cmd.exe should start");

        assert!(pid > 0);
        assert!(
            running_instances().contains(&instance_id),
            "a started game is listed as running"
        );

        tokio::time::timeout(Duration::from_secs(10), notify.notified())
            .await
            .expect("the process should exit");
        let event = exited.lock().expect("exit").clone().expect("exit event");
        assert_eq!(event.instance_id, instance_id);
        assert_eq!(event.code, Some(3));

        // The pipe readers may still be draining; give them a moment.
        for _ in 0..50 {
            let have_both = {
                let logs = logs.lock().expect("logs");
                logs.iter().any(|entry| entry.line.contains("hello-out"))
                    && logs.iter().any(|entry| entry.line.contains("hello-err"))
            };
            if have_both {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        let logs = logs.lock().expect("logs");
        assert!(
            logs.iter()
                .any(|entry| entry.stream == "stdout" && entry.line.contains("hello-out"))
        );
        assert!(
            logs.iter()
                .any(|entry| entry.stream == "stderr" && entry.line.contains("hello-err"))
        );
        drop(logs);
        assert!(!running_instances().contains(&instance_id));
    }

    /// `kill` stops a long-running process and still reports its exit.
    #[cfg(windows)]
    #[tokio::test]
    async fn kill_stops_a_running_process() {
        use std::sync::Arc;
        use std::time::Duration;

        let instance_id = process_test_id();
        let notify = Arc::new(tokio::sync::Notify::new());
        let exited: Arc<Mutex<Option<GameExitedEvent>>> = Arc::default();

        let command = LaunchCommand {
            java: "cmd.exe".to_string(),
            args: vec![
                "/C".to_string(),
                // About 30 seconds of waiting, so the kill definitely lands.
                "ping -n 30 127.0.0.1 >nul".to_string(),
            ],
            working_dir: std::env::temp_dir().to_string_lossy().into_owned(),
            env_vars: Vec::new(),
            post_exit_command: None,
        };

        let exited_task = exited.clone();
        let notify_task = notify.clone();
        spawn_tracked(
            &command,
            &instance_id,
            Arc::new(|_| {}),
            Arc::new(move |event| {
                *exited_task.lock().expect("exit") = Some(event);
                notify_task.notify_one();
            }),
            None,
        )
        .expect("cmd.exe should start");

        assert!(running_instances().contains(&instance_id));
        kill(&instance_id).expect("killing a running game works");

        tokio::time::timeout(Duration::from_secs(10), notify.notified())
            .await
            .expect("the killed process should report its exit");
        assert_eq!(
            exited
                .lock()
                .expect("exit")
                .as_ref()
                .map(|event| event.instance_id.clone()),
            Some(instance_id.clone())
        );
        assert!(!running_instances().contains(&instance_id));
        // Nothing is left to kill.
        assert!(kill(&instance_id).is_err());
    }

    #[test]
    fn microsoft_accounts_are_rejected_for_now() {
        let version = fixture_version("1.21.4");
        let mut account = offline_account("Steve");
        account.kind = AccountType::Microsoft;

        let result = build_command(
            &version,
            &test_instance("1.21.4"),
            &account,
            "java",
            Path::new("C:/data/AtomicMC"),
            Path::new("C:/data/AtomicMC/instances/x/minecraft"),
        );

        let error = result.expect_err("Microsoft accounts cannot launch yet");
        assert!(
            error.to_string().contains("offline accounts"),
            "the error should explain what is supported: {error}"
        );
    }

    #[test]
    fn launch_command_for_an_authlib_account_starts_with_the_javaagent_and_uses_the_token() {
        let version = fixture_version("1.8.9");
        let instance = test_instance("1.8.9");
        let api_root = "https://authserver.ely.by/api/authlib-injector".to_string();
        let account = Account {
            kind: AccountType::Authlib,
            username: "Steve".to_string(),
            uuid: "01234567-89ab-cdef-0123-456789abcdef".to_string(),
            data: AccountData::Authlib {
                api_root: api_root.clone(),
            },
        };
        let root = PathBuf::from("C:/data/AtomicMC");
        let game_dir = root.join("instances").join(&instance.id).join("minecraft");
        let injector = root.join("tools").join("authlib-injector-1.2.8.jar");
        let launch_auth = crate::auth::AuthlibLaunch {
            access_token: "fresh-access-token".to_string(),
            api_root: api_root.clone(),
            injector: injector.clone(),
        };

        let command = build_command_with_auth(
            &version,
            &instance,
            &account,
            "java.exe",
            &root,
            &game_dir,
            Some(&launch_auth),
        )
        .expect("authlib account should build a command");

        assert_eq!(
            command.args[0],
            format!("-javaagent:{}={api_root}", injector.display()),
            "the javaagent flag comes first"
        );
        assert!(command.args[0].starts_with("-javaagent:"));
        let main_index = command
            .args
            .iter()
            .position(|arg| *arg == version.main_class)
            .expect("main class is present");
        let game_args = &command.args[main_index..];
        assert_eq!(value_after(game_args, "--username"), Some("Steve"));
        assert_eq!(value_after(game_args, "--uuid"), Some(account.uuid.as_str()));
        assert_eq!(
            value_after(game_args, "--accessToken"),
            Some("fresh-access-token")
        );
        assert_eq!(value_after(game_args, "--userType"), Some("mojang"));
        assert!(command.args.iter().all(|arg| !arg.contains("${")));
    }

    #[test]
    fn offline_account_with_a_skin_keeps_its_identity_and_gets_the_local_skin_agent() {
        let version = fixture_version("1.8.9");
        let instance = test_instance("1.8.9");
        let account = offline_account("Steve");
        let root = PathBuf::from("C:/data/AtomicMC");
        let game_dir = root.join("instances").join(&instance.id).join("minecraft");
        let injector = root.join("tools").join("authlib-injector-1.2.8.jar");
        let api_root = "http://127.0.0.1:43210".to_string();
        let launch_auth = crate::auth::AuthlibLaunch {
            access_token: "0".to_string(),
            api_root: api_root.clone(),
            injector: injector.clone(),
        };

        let command = build_command_with_auth(
            &version,
            &instance,
            &account,
            "java.exe",
            &root,
            &game_dir,
            Some(&launch_auth),
        )
        .expect("offline account with a local skin should build a command");

        assert_eq!(
            command.args[0],
            format!("-javaagent:{}={api_root}", injector.display()),
            "the local skin server is passed to authlib-injector"
        );
        let main_index = command
            .args
            .iter()
            .position(|arg| *arg == version.main_class)
            .expect("main class is present");
        let game_args = &command.args[main_index..];
        // The offline identity must not change: servers key players on it.
        assert_eq!(value_after(game_args, "--username"), Some("Steve"));
        assert_eq!(value_after(game_args, "--uuid"), Some(account.uuid.as_str()));
        assert_eq!(value_after(game_args, "--accessToken"), Some("0"));
        assert_eq!(value_after(game_args, "--userType"), Some("legacy"));
    }

    #[test]
    fn env_vars_parse_line_by_line() {
        let envs = parse_env_vars(
            "KEY=value\n  SPACED = trimmed value  \n\nNOEQUALS\n=emptykey\nOK=a=b\n",
        );
        assert_eq!(
            envs,
            vec![
                ("KEY".to_string(), "value".to_string()),
                ("SPACED".to_string(), "trimmed value".to_string()),
                // Everything after the first '=' is the value.
                ("OK".to_string(), "a=b".to_string()),
            ]
        );
        // Empty text means no custom variables at all.
        assert!(parse_env_vars("  \n \n").is_empty());
    }

    #[test]
    fn finished_commands_are_trimmed_and_optional() {
        assert_eq!(
            finished_command("  cmd /c echo hi  "),
            Some("cmd /c echo hi".to_string())
        );
        assert_eq!(finished_command("   "), None);
        assert_eq!(finished_command(""), None);
    }

    #[test]
    fn instance_env_vars_reach_the_launch_command() {
        let version = fixture_version("1.21.4");
        let mut instance = test_instance("1.21.4");
        instance.env_vars = "GAME_MODE=fast\nSECOND=1".to_string();
        instance.post_exit_command = "echo done".to_string();

        let command = build_command(
            &version,
            &instance,
            &offline_account("Steve"),
            "java",
            Path::new("C:/data/AtomicMC"),
            Path::new("C:/data/AtomicMC/instances/x/minecraft"),
        )
        .expect("should build");

        assert_eq!(command.env_vars.len(), 2);
        assert!(
            command
                .env_vars
                .contains(&("GAME_MODE".to_string(), "fast".to_string()))
        );
        assert_eq!(command.post_exit_command, Some("echo done".to_string()));
        // An empty text yields neither.
        instance.env_vars = String::new();
        instance.post_exit_command = "  ".to_string();
        let command = build_command(
            &version,
            &instance,
            &offline_account("Steve"),
            "java",
            Path::new("C:/data/AtomicMC"),
            Path::new("C:/data/AtomicMC/instances/x/minecraft"),
        )
        .expect("should build");
        assert!(command.env_vars.is_empty());
        assert_eq!(command.post_exit_command, None);
    }

    /// Runs a real side command: success is silent, a non-zero exit is an
    /// error the launch flow can show, and the environment is inherited.
    #[cfg(windows)]
    #[tokio::test]
    async fn side_commands_run_and_report_failures() {
        // A succeeding command is fine.
        run_side_command(
            "exit /b 0",
            std::env::temp_dir().to_string_lossy().as_ref(),
            &[],
        )
        .await
        .expect("a succeeding command should not error");

        // A failing command becomes a readable error.
        let error = run_side_command(
            "exit /b 5",
            std::env::temp_dir().to_string_lossy().as_ref(),
            &[],
        )
        .await
        .expect_err("a failing command must error");
        assert!(error.to_string().contains("exit code 5"), "{error}");

        // The instance's environment variables are passed through.
        run_side_command(
            "if not \"%MY_TEST_VAR%\"==\"hello\" exit /b 9",
            std::env::temp_dir().to_string_lossy().as_ref(),
            &[("MY_TEST_VAR".to_string(), "hello".to_string())],
        )
        .await
        .expect("the environment variable should be set");
    }
}
