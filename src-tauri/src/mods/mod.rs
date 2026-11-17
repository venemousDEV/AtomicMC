//! Modrinth API v2 client and mod management for instances.
//!
//! The API parts (search, project, versions) map 1:1 to the real endpoints:
//!
//! - `GET /v2/search?query=…&facets=…` — facet filters are AND-ed lists of
//!   OR-ed strings, e.g. `[["project_type:mod"],["categories:fabric"],["versions:1.21.4"]]`
//!   (verified against the live API, which is also why loaders are filtered
//!   through the `categories:` facet);
//! - `GET /v2/project/{id}` — one project (type decides the install folder);
//! - `GET /v2/project/{id}/version?loaders=["fabric"]&game_versions=["1.21.4"]`
//!   — newest versions first;
//! - `GET /v2/version/{id}` — one version with its downloadable files.
//!
//! Installing a version downloads its primary file *and every required
//! dependency* (recursively, newest version matching loader + game version)
//! into the instance's `minecraft/<folder>` folder, verifying SHA-1/SHA-512
//! through the shared download engine.
//!
//! Installed mods are listed by scanning the folders; names and versions
//! come from the jars' own metadata (`fabric.mod.json`, `quilt.mod.json`)
//! when present. Disabling renames the file to `<name>.disabled`, which is
//! how Minecraft itself decides what to load.
//!
//! The structs keep the Modrinth field names (snake_case, e.g. `project_id`)
//! so the JSON from the API round-trips without a second set of types.

use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};

use crate::download::{self, CancelToken, DownloadJob, DownloadOptions};
use crate::error::AppError;
use crate::install::{InstallProgress, InstallProgressCallback};

/// Modrinth's API root; every endpoint below hangs off it.
const API_BASE: &str = "https://api.modrinth.com/v2";

/// The User-Agent Modrinth asks every client to send (a name, a version and
/// a contact address). Requests without a descriptive one can be rejected.
const USER_AGENT: &str = concat!(
    "AtomicMC/",
    env!("CARGO_PKG_VERSION"),
    " (github.com/AtomicMC/AtomicMC)"
);

/// Progress stage name used for mod installs (emitted as "install-progress").
const MODS_STAGE: &str = "mods";

/// How long search results stay fresh. Search results change more often than
/// project details, so they get the shortest lifetime.
const SEARCH_CACHE_TTL: Duration = Duration::from_secs(2 * 60);
/// How long project and version metadata stays fresh.
const METADATA_CACHE_TTL: Duration = Duration::from_secs(10 * 60);
/// How long an immutable Modrinth version stays cached in memory.
const VERSION_CACHE_TTL: Duration = Duration::from_secs(60 * 60);
/// How long metadata read from an installed jar stays cached.
const JAR_METADATA_CACHE_TTL: Duration = Duration::from_secs(60 * 60);
/// Largest loader metadata JSON entry we will decompress from a jar.
const MAX_JAR_METADATA_BYTES: u64 = 64 * 1024;

/// The filters that identify one Modrinth search request.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct SearchCacheKey {
    query: Option<String>,
    project_type: Option<String>,
    loader: Option<String>,
    game_version: Option<String>,
    category: Option<String>,
}

/// The filters that identify one project-version request.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct ProjectVersionsCacheKey {
    project_id: String,
    loader: Option<String>,
    game_version: Option<String>,
}

/// One installed file that still needs its jar metadata read.
struct InstalledFile {
    path: PathBuf,
    filename: String,
    kind: String,
    enabled: bool,
    size: u64,
    modified: Option<SystemTime>,
}

/// The display name and version found inside an installed jar.
#[derive(Debug, Clone, PartialEq, Eq)]
struct JarMetadata {
    name: Option<String>,
    version: Option<String>,
}

/// Why jar metadata could not be read. These failures are not cached,
/// because a locked or temporarily damaged file may become readable later.
#[derive(Debug)]
enum JarMetadataError {
    Io,
    InvalidArchive,
    TooLarge,
    InvalidJson,
}

/// Identifies one jar version by its path, size and modification time.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct JarMetadataKey {
    path: PathBuf,
    size: u64,
    modified: Option<SystemTime>,
}

/// Modrinth project types mapped to the instance's `minecraft/` sub-folder
/// their files belong in, next to each other:
pub const PROJECT_FOLDERS: &[(&str, &str)] = &[
    ("mod", "mods"),
    ("resourcepack", "resourcepacks"),
    ("shader", "shaderpacks"),
    ("plugin", "plugins"),
    ("datapack", "datapacks"),
];

/// Builds the HTTP client for Modrinth with the required User-Agent.
pub fn client() -> Result<reqwest::Client, AppError> {
    Ok(reqwest::Client::builder().user_agent(USER_AGENT).build()?)
}

/// Cached Modrinth search responses, keyed by all filters.
fn search_cache() -> &'static crate::cache::TtlCache<SearchCacheKey, SearchResponse> {
    static CACHE: OnceLock<crate::cache::TtlCache<SearchCacheKey, SearchResponse>> =
        OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(SEARCH_CACHE_TTL, 128))
}

/// Cached Modrinth project details.
fn project_cache() -> &'static crate::cache::TtlCache<String, Project> {
    static CACHE: OnceLock<crate::cache::TtlCache<String, Project>> = OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(METADATA_CACHE_TTL, 256))
}

/// Cached Modrinth project-version lists.
fn project_versions_cache()
-> &'static crate::cache::TtlCache<ProjectVersionsCacheKey, Vec<ModVersion>> {
    static CACHE: OnceLock<crate::cache::TtlCache<ProjectVersionsCacheKey, Vec<ModVersion>>> =
        OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(METADATA_CACHE_TTL, 256))
}

/// Cached immutable Modrinth versions.
fn version_cache() -> &'static crate::cache::TtlCache<String, ModVersion> {
    static CACHE: OnceLock<crate::cache::TtlCache<String, ModVersion>> = OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(VERSION_CACHE_TTL, 512))
}

/// Cached Modrinth versions looked up by one file hash.
fn version_file_cache() -> &'static crate::cache::TtlCache<String, Option<ModVersion>> {
    static CACHE: OnceLock<crate::cache::TtlCache<String, Option<ModVersion>>> = OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(VERSION_CACHE_TTL, 512))
}

/// Metadata read from installed jars, keyed by the file's current state.
fn jar_metadata_cache() -> &'static crate::cache::TtlCache<JarMetadataKey, JarMetadata> {
    static CACHE: OnceLock<crate::cache::TtlCache<JarMetadataKey, JarMetadata>> = OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(JAR_METADATA_CACHE_TTL, 2048))
}

/// A search result row: one project with the info the browse dialog shows.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub project_id: String,
    pub project_type: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub categories: Vec<String>,
    pub author: Option<String>,
    pub downloads: u64,
    pub icon_url: Option<String>,
    /// Minecraft versions this project supports (used by the API as facets).
    pub versions: Vec<String>,
    pub date_modified: Option<String>,
}

/// The envelope the search endpoint returns around the hits.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResponse {
    pub hits: Vec<SearchHit>,
    pub total_hits: u64,
}

/// One project (the "get project" endpoint), mainly used for `project_type`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub slug: Option<String>,
    pub project_type: String,
    pub title: String,
    pub description: String,
    pub icon_url: Option<String>,
    pub categories: Vec<String>,
}

/// SHA hashes a version file carries (the download engine verifies these).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileHashes {
    pub sha1: Option<String>,
    pub sha512: Option<String>,
}

/// One downloadable file of a version (a mod jar, resource pack zip, ...).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionFile {
    pub url: String,
    pub filename: String,
    pub primary: bool,
    pub size: u64,
    pub hashes: FileHashes,
}

/// A version's dependency: what it needs and how urgently. Only
/// `dependency_type == "required"` dependencies are installed.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Dependency {
    pub project_id: Option<String>,
    pub version_id: Option<String>,
    pub dependency_type: String,
}

/// One version of a project: the files to download plus dependency list.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModVersion {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub version_number: String,
    pub date_published: Option<String>,
    pub version_type: Option<String>,
    pub game_versions: Vec<String>,
    pub loaders: Vec<String>,
    pub files: Vec<VersionFile>,
    pub dependencies: Vec<Dependency>,
}

/// One mod (or resource pack / shader) installed in an instance, as shown
/// in the Mods tab. `filename` is the name on disk (including `.disabled`
/// when disabled), used to address the file in enable/remove commands.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct InstalledMod {
    pub filename: String,
    pub name: String,
    pub version: Option<String>,
    /// The project-type key of [`PROJECT_FOLDERS`] ("mod", "shader", ...).
    pub kind: String,
    pub enabled: bool,
    pub size: u64,
}

/// Builds the Modrinth search facet array. Every given filter becomes one
/// AND-group with a single OR-entry (facet syntax verified against the API).
/// Pure function, so the exact JSON can be tested offline.
fn build_facets(
    project_type: Option<&str>,
    loader: Option<&str>,
    game_version: Option<&str>,
    category: Option<&str>,
) -> Vec<Vec<String>> {
    let mut facets: Vec<Vec<String>> = Vec::new();
    if let Some(kind) = non_empty(project_type) {
        facets.push(vec![format!("project_type:{kind}")]);
    }
    // Loaders are categories on Modrinth (the `categories:fabric` facet).
    if let Some(name) = non_empty(loader) {
        facets.push(vec![format!("categories:{name}")]);
    }
    if let Some(version) = non_empty(game_version) {
        facets.push(vec![format!("versions:{version}")]);
    }
    if let Some(name) = non_empty(category) {
        facets.push(vec![format!("categories:{name}")]);
    }
    facets
}

/// Trims an optional string into `None` when it is blank.
fn non_empty(text: Option<&str>) -> Option<&str> {
    text.map(str::trim).filter(|text| !text.is_empty())
}

/// A path segment for an API URL (project ids/slugs, version ids). These
/// come from the frontend, so they must not change the URL's shape.
fn safe_segment(text: &str) -> Result<&str, AppError> {
    let ok =
        !text.is_empty() && !text.contains("..") && !text.contains(['/', '\\', '?', '#', ' ', '%']);
    if ok {
        Ok(text)
    } else {
        Err(AppError::message(format!(
            "'{text}' is not a valid Modrinth id or slug"
        )))
    }
}

/// Checks a file name sent by the API/frontend before it touches the disk.
/// File names may contain spaces and `+`, but never path separators.
fn safe_filename(text: &str) -> Result<&str, AppError> {
    let ok = !text.is_empty()
        && !text.contains("..")
        && !text.contains(['/', '\\'])
        && !text.chars().next().is_some_and(|c| c.is_whitespace());
    if ok {
        Ok(text)
    } else {
        Err(AppError::message(format!(
            "'{text}' is not a valid file name"
        )))
    }
}

/// Maps a Modrinth project type to the instance folder its files go into
/// (see [`PROJECT_FOLDERS`]).
pub fn folder_for_project_type(kind: &str) -> Result<&'static str, AppError> {
    PROJECT_FOLDERS
        .iter()
        .find(|(name, _)| *name == kind)
        .map(|(_, folder)| *folder)
        .ok_or_else(|| {
            AppError::message(format!("'{kind}' is not a supported Modrinth project type"))
        })
}

/// GETs a JSON document from the API with readable error messages. `params`
/// are URL-encoded by reqwest (so `[` becomes `%5B`, etc. — verified against
/// the live API).
async fn api_get_json<T: serde::de::DeserializeOwned>(
    client: &reqwest::Client,
    path: &str,
    params: &[(&str, String)],
) -> Result<T, AppError> {
    let url = format!("{API_BASE}{path}");
    let mut request = client.get(&url);
    if !params.is_empty() {
        request = request.query(params);
    }
    let response = request
        .send()
        .await
        .map_err(|error| AppError::message(format!("could not reach Modrinth: {error}")))?;
    if !response.status().is_success() {
        return Err(AppError::message(format!(
            "Modrinth answered {} for {url}",
            response.status()
        )));
    }
    response
        .json()
        .await
        .map_err(|error| AppError::message(format!("Modrinth sent broken JSON for {url}: {error}")))
}

/// Searches Modrinth projects. Every filter is optional; `query` is free
/// text matched against title/description by the server.
pub async fn search(
    client: &reqwest::Client,
    query: Option<&str>,
    project_type: Option<&str>,
    loader: Option<&str>,
    game_version: Option<&str>,
    category: Option<&str>,
) -> Result<SearchResponse, AppError> {
    let cache_key = SearchCacheKey {
        query: non_empty(query).map(str::to_string),
        project_type: non_empty(project_type).map(str::to_string),
        loader: non_empty(loader).map(str::to_string),
        game_version: non_empty(game_version).map(str::to_string),
        category: non_empty(category).map(str::to_string),
    };
    if let Some(cached) = search_cache().get(&cache_key) {
        return Ok(cached);
    }

    let facets = build_facets(project_type, loader, game_version, category);
    let facets = serde_json::to_string(&facets)?;
    let mut params: Vec<(&str, String)> = vec![
        ("limit", "20".to_string()),
        ("index", "relevance".to_string()),
        ("facets", facets),
    ];
    if let Some(text) = non_empty(query) {
        params.push(("query", text.to_string()));
    }
    let response = client
        .get(format!("{API_BASE}/search"))
        .query(&params)
        .send()
        .await
        .map_err(|error| AppError::message(format!("could not reach Modrinth: {error}")))?;
    if !response.status().is_success() {
        return Err(AppError::message(format!(
            "Modrinth answered {} for the search",
            response.status()
        )));
    }
    let response: SearchResponse = response.json().await.map_err(|error| {
        AppError::message(format!("Modrinth sent broken search results: {error}"))
    })?;
    search_cache().insert(cache_key, response.clone());
    Ok(response)
}

/// Fetches one project by id or slug (used for its `project_type`).
pub async fn get_project(client: &reqwest::Client, id: &str) -> Result<Project, AppError> {
    let id = safe_segment(id)?.to_string();
    if let Some(cached) = project_cache().get(&id) {
        return Ok(cached);
    }
    let project: Project = api_get_json(client, &format!("/project/{id}"), &[]).await?;
    project_cache().insert(id, project.clone());
    Ok(project)
}

/// Lists a project's versions, newest first, filtered by loader and/or game
/// version when given. The API itself does the filtering; the query values
/// are JSON arrays (`loaders=["fabric"]`).
pub async fn get_project_versions(
    client: &reqwest::Client,
    project_id: &str,
    loader: Option<&str>,
    game_version: Option<&str>,
) -> Result<Vec<ModVersion>, AppError> {
    let project_id = safe_segment(project_id)?.to_string();
    let cache_key = ProjectVersionsCacheKey {
        project_id: project_id.clone(),
        loader: non_empty(loader).map(str::to_string),
        game_version: non_empty(game_version).map(str::to_string),
    };
    if let Some(cached) = project_versions_cache().get(&cache_key) {
        return Ok(cached);
    }

    let mut params: Vec<(&str, String)> = Vec::new();
    if let Some(name) = non_empty(loader) {
        params.push(("loaders", serde_json::to_string(&[name])?));
    }
    if let Some(version) = non_empty(game_version) {
        params.push(("game_versions", serde_json::to_string(&[version])?));
    }
    let versions: Vec<ModVersion> =
        api_get_json(client, &format!("/project/{project_id}/version"), &params).await?;
    project_versions_cache().insert(cache_key, versions.clone());
    Ok(versions)
}

/// Fetches one version by its id (used for direct installs by id).
pub async fn get_version(
    client: &reqwest::Client,
    version_id: &str,
) -> Result<ModVersion, AppError> {
    let version_id = safe_segment(version_id)?.to_string();
    if let Some(cached) = version_cache().get(&version_id) {
        return Ok(cached);
    }
    let version: ModVersion = api_get_json(client, &format!("/version/{version_id}"), &[]).await?;
    version_cache().insert(version_id, version.clone());
    Ok(version)
}

/// Looks up a Modrinth version by one of its files' hash
/// (`GET /v2/version_file/{hash}?algorithm=…`). `Ok(None)` when Modrinth
/// does not know this file (a 404) — e.g. a jar installed from somewhere
/// else. `algorithm` is "sha1" or "sha512".
pub async fn get_version_file_by_hash(
    client: &reqwest::Client,
    hash: &str,
    algorithm: &str,
) -> Result<Option<ModVersion>, AppError> {
    let hash = safe_segment(hash)?.to_string();
    let cache_key = format!("{algorithm}:{hash}");
    if let Some(cached) = version_file_cache().get(&cache_key) {
        return Ok(cached);
    }
    let url = format!("{API_BASE}/version_file/{hash}");
    let response = client
        .get(&url)
        .query(&[("algorithm", algorithm)])
        .send()
        .await
        .map_err(|error| AppError::message(format!("could not reach Modrinth: {error}")))?;
    // An unknown hash is not an error: it just means "custom file".
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    if !response.status().is_success() {
        return Err(AppError::message(format!(
            "Modrinth answered {} for {url}",
            response.status()
        )));
    }
    let version: Option<ModVersion> = response.json().await.map(Some).map_err(|error| {
        AppError::message(format!("Modrinth sent broken JSON for {url}: {error}"))
    })?;
    version_file_cache().insert(cache_key, version.clone());
    Ok(version)
}

/// The file of a version to install: the one marked `primary`, or the first
/// one when no primary is flagged (Modrinth always has at least one file).
fn primary_file(version: &ModVersion) -> Result<&VersionFile, AppError> {
    version
        .files
        .iter()
        .find(|file| file.primary)
        .or_else(|| version.files.first())
        .ok_or_else(|| {
            AppError::message(format!(
                "version '{}' has no downloadable file",
                version.version_number
            ))
        })
}

/// Installs a project into an instance: resolves the project, picks the
/// requested version (or the newest one matching `loader` + `game_version`),
/// downloads its file and every required dependency, and returns the file
/// names written. Vanilla instances are refused — mods need a loader.
#[allow(clippy::too_many_arguments)]
pub async fn install(
    client: &reqwest::Client,
    minecraft_dir: &Path,
    project_id: &str,
    version_id: Option<&str>,
    loader: &str,
    game_version: &str,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<Vec<String>, AppError> {
    let loader = non_empty(Some(loader)).ok_or_else(|| {
        AppError::message(
            "This instance has no mod loader — pick one (e.g. Fabric) before installing mods",
        )
    })?;
    let game_version = non_empty(Some(game_version)).ok_or_else(|| {
        AppError::message("The instance has no Minecraft version, so no mod can match it")
    })?;

    let project = get_project(client, project_id).await?;
    // No explicit version: take the newest version for this loader + game.
    let version = match version_id {
        Some(id) => get_version(client, id).await?,
        None => {
            let versions =
                get_project_versions(client, project_id, Some(loader), Some(game_version)).await?;
            versions.into_iter().next().ok_or_else(|| {
                AppError::message(format!(
                    "'{}' has no version for Minecraft {game_version} on {loader}",
                    project.title
                ))
            })?
        }
    };

    install_resolved(
        client,
        minecraft_dir,
        &project,
        &version,
        loader,
        game_version,
        cancel,
        on_progress,
    )
    .await
}

/// Downloads one resolved version (plus required dependencies) into the
/// folder its project type maps to. Called by [`install`] after resolving.
#[allow(clippy::too_many_arguments)]
async fn install_resolved(
    client: &reqwest::Client,
    minecraft_dir: &Path,
    project: &Project,
    version: &ModVersion,
    loader: &str,
    game_version: &str,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<Vec<String>, AppError> {
    let folder = folder_for_project_type(&project.project_type)?;
    let target_dir = minecraft_dir.join(folder);

    // Walk the version plus its required dependencies and collect jobs.
    let mut jobs: Vec<DownloadJob> = Vec::new();
    let mut installed: Vec<String> = Vec::new();
    let mut visited: HashSet<String> = HashSet::new();
    collect_jobs(
        client,
        minecraft_dir,
        folder,
        version,
        loader,
        game_version,
        &mut jobs,
        &mut installed,
        &mut visited,
    )
    .await?;

    run_downloads(client, jobs, cancel, on_progress).await?;
    tracing::info!(
        "Installed {} file(s) for '{}' into {}",
        installed.len(),
        project.title,
        target_dir.display()
    );
    Ok(installed)
}

/// Recursively turns a version (and its required dependencies) into
/// download jobs for `minecraft_dir/<folder>`. `visited` breaks dependency
/// cycles; a required dependency without a matching version is skipped with
/// a warning (better to install the rest than to block everything).
#[allow(clippy::too_many_arguments)]
async fn collect_jobs(
    client: &reqwest::Client,
    minecraft_dir: &Path,
    folder: &str,
    version: &ModVersion,
    loader: &str,
    game_version: &str,
    jobs: &mut Vec<DownloadJob>,
    installed: &mut Vec<String>,
    visited: &mut HashSet<String>,
) -> Result<(), AppError> {
    // Already collected (a dependency two mods share, or a cycle): skip.
    if !visited.insert(version.id.clone()) {
        return Ok(());
    }

    let file = primary_file(version)?;
    let filename = safe_filename(&file.filename)?.to_string();
    jobs.push(DownloadJob {
        url: file.url.clone(),
        destination: minecraft_dir.join(folder).join(&filename),
        sha1: file.hashes.sha1.clone(),
        sha512: file.hashes.sha512.clone(),
        size: Some(file.size),
    });
    installed.push(filename);

    for dependency in &version.dependencies {
        if dependency.dependency_type != "required" {
            continue; // optional/embedded/incompatible dependencies are ignored
        }
        let dep_version = match &dependency.version_id {
            // The dependency pins an exact version: use it as-is.
            Some(id) => Some(get_version(client, id).await?),
            None => {
                let project_id = dependency.project_id.as_deref().ok_or_else(|| {
                    AppError::message(
                        "a required dependency lists neither a version id nor a project id",
                    )
                })?;
                let list =
                    get_project_versions(client, project_id, Some(loader), Some(game_version))
                        .await?;
                list.into_iter().next()
            }
        };
        match dep_version {
            // `Box::pin` keeps the recursive future's size finite so the
            // compiler accepts it (same trick `copy_dir` uses).
            Some(dep_version) => {
                Box::pin(collect_jobs(
                    client,
                    minecraft_dir,
                    folder,
                    &dep_version,
                    loader,
                    game_version,
                    jobs,
                    installed,
                    visited,
                ))
                .await?;
            }
            None => tracing::warn!(
                "required dependency {} has no version for {loader} {game_version}; skipping it",
                dependency.project_id.as_deref().unwrap_or("?")
            ),
        }
    }
    Ok(())
}

/// Runs the download jobs through the shared engine, forwarding its counters
/// as "install-progress" events with the "mods" stage (same dialog data).
async fn run_downloads(
    client: &reqwest::Client,
    jobs: Vec<DownloadJob>,
    cancel: &CancelToken,
    on_progress: Option<InstallProgressCallback>,
) -> Result<(), AppError> {
    let forward: Option<download::ProgressCallback> = on_progress.map(|callback| {
        // The explicit type makes Rust coerce the closure to the callback
        // trait object the engine expects.
        let forward: download::ProgressCallback =
            Arc::new(move |progress: &download::DownloadProgress| {
                callback(&InstallProgress {
                    stage: MODS_STAGE.to_string(),
                    files_done: progress.files_done,
                    files_total: progress.files_total,
                    bytes_done: progress.bytes_done,
                    bytes_total: progress.bytes_total,
                    current_file: progress.current_file.clone(),
                });
            });
        forward
    });
    download::download(client, jobs, DownloadOptions::default(), cancel, forward).await
}

/// Lists every installed mod / resource pack / shader of an instance by
/// scanning the mapped folders. Names and versions are read from the jars'
/// own metadata when present; files we cannot open fall back to the file
/// name. Zip parsing runs on the blocking thread pool and unchanged jars
/// reuse their cached metadata.
pub async fn list_installed(minecraft_dir: &Path) -> Result<Vec<InstalledMod>, AppError> {
    let mut files: Vec<InstalledFile> = Vec::new();
    for (kind, folder) in PROJECT_FOLDERS {
        let dir = minecraft_dir.join(folder);
        let mut entries = match tokio::fs::read_dir(&dir).await {
            Ok(entries) => entries,
            // A folder that does not exist yet simply has no mods.
            Err(_) => continue,
        };
        while let Some(entry) = entries.next_entry().await? {
            let metadata = match entry.metadata().await {
                Ok(metadata) if metadata.is_file() => metadata,
                _ => continue,
            };
            let filename = entry.file_name().to_string_lossy().into_owned();
            // Disabled files carry the `.disabled` suffix Minecraft skips;
            // only jars/zips count as installable content.
            let enabled = !filename.ends_with(".disabled");
            let base = if enabled {
                filename.clone()
            } else {
                filename.trim_end_matches(".disabled").to_string()
            };
            if !base.ends_with(".jar") && !base.ends_with(".zip") {
                continue;
            }
            files.push(InstalledFile {
                path: entry.path(),
                filename,
                kind: (*kind).to_string(),
                enabled,
                size: metadata.len(),
                modified: metadata.modified().ok(),
            });
        }
    }

    let found = tokio::task::spawn_blocking(move || {
        files
            .into_iter()
            .map(|file| {
                let metadata = cached_jar_metadata(&file);
                let base = if file.enabled {
                    file.filename.clone()
                } else {
                    file.filename.trim_end_matches(".disabled").to_string()
                };
                InstalledMod {
                    filename: file.filename,
                    name: metadata.name.unwrap_or(base),
                    version: metadata.version,
                    kind: file.kind,
                    enabled: file.enabled,
                    size: file.size,
                }
            })
            .collect::<Vec<InstalledMod>>()
    })
    .await
    .map_err(|error| AppError::message(format!("the mod list task failed: {error}")))?;

    let mut found = found;
    found.sort_by_key(|item| item.name.to_lowercase());
    Ok(found)
}

/// Reads loader metadata from a jar without loading the whole file into
/// memory. Only the small JSON entry inside the zip is read.
fn jar_name_version_from_path(path: &Path) -> Result<JarMetadata, JarMetadataError> {
    let file = std::fs::File::open(path).map_err(|_| JarMetadataError::Io)?;
    let mut archive = zip::ZipArchive::new(file).map_err(|_| JarMetadataError::InvalidArchive)?;
    jar_name_version_from_archive(&mut archive)
}

/// Gets metadata from the cache, or reads and caches it when possible.
/// Read failures are deliberately not cached: a file that is temporarily
/// locked should be retried the next time the mods list is opened.
fn cached_jar_metadata(file: &InstalledFile) -> JarMetadata {
    let cache_key = JarMetadataKey {
        path: file.path.clone(),
        size: file.size,
        modified: file.modified,
    };
    if let Some(cached) = jar_metadata_cache().get(&cache_key) {
        return cached;
    }

    match jar_name_version_from_path(&file.path) {
        Ok(metadata) => {
            jar_metadata_cache().insert(cache_key, metadata.clone());
            metadata
        }
        Err(error) => {
            tracing::debug!(
                "could not read loader metadata from {}: {error:?}",
                file.path.display()
            );
            JarMetadata::empty()
        }
    }
}

impl JarMetadata {
    /// Metadata for a file that has no readable loader metadata.
    fn empty() -> Self {
        Self {
            name: None,
            version: None,
        }
    }
}

/// Reads the display name and version from a jar's loader metadata:
/// `fabric.mod.json` (`{name, version}`) or `quilt.mod.json`
/// (`{metadata: {name, version}}`). Anything unreadable is empty.
#[cfg(test)]
fn jar_name_version(bytes: &[u8]) -> (Option<String>, Option<String>) {
    let mut archive = match zip::ZipArchive::new(std::io::Cursor::new(bytes)) {
        Ok(archive) => archive,
        Err(_) => return (None, None),
    };
    match jar_name_version_from_archive(&mut archive) {
        Ok(metadata) => (metadata.name, metadata.version),
        Err(_) => (None, None),
    }
}

/// Reads loader metadata from an open zip archive.
fn jar_name_version_from_archive<R>(
    archive: &mut zip::ZipArchive<R>,
) -> Result<JarMetadata, JarMetadataError>
where
    R: std::io::Read + std::io::Seek,
{
    let mut read_entry = |name: &str| -> Result<Option<String>, JarMetadataError> {
        let file = match archive.by_name(name) {
            Ok(file) => file,
            Err(zip::result::ZipError::FileNotFound) => return Ok(None),
            Err(_) => return Err(JarMetadataError::InvalidArchive),
        };
        if file.size() > MAX_JAR_METADATA_BYTES {
            return Err(JarMetadataError::TooLarge);
        }

        let mut text = String::new();
        let mut limited = file.take(MAX_JAR_METADATA_BYTES + 1);
        limited
            .read_to_string(&mut text)
            .map_err(|_| JarMetadataError::Io)?;
        if text.len() as u64 > MAX_JAR_METADATA_BYTES {
            return Err(JarMetadataError::TooLarge);
        }
        Ok(Some(text))
    };

    // Fabric: the fields sit at the top level.
    if let Some(text) = read_entry("fabric.mod.json")? {
        let parsed = parse_named_json(&text, None)?;
        return Ok(JarMetadata {
            name: parsed.0,
            version: parsed.1,
        });
    }
    // Quilt: the fields sit inside a `metadata` object.
    if let Some(text) = read_entry("quilt.mod.json")? {
        let parsed = parse_named_json(&text, Some("metadata"))?;
        return Ok(JarMetadata {
            name: parsed.0,
            version: parsed.1,
        });
    }
    Ok(JarMetadata::empty())
}

/// Pulls `name` and `version` out of loader metadata JSON, optionally nested
/// under `parent` (Quilt nests everything below `"metadata"`).
fn parse_named_json(
    text: &str,
    parent: Option<&str>,
) -> Result<(Option<String>, Option<String>), JarMetadataError> {
    let value: serde_json::Value =
        serde_json::from_str(text).map_err(|_| JarMetadataError::InvalidJson)?;
    let object = match parent {
        Some(parent) => value.get(parent).ok_or(JarMetadataError::InvalidJson)?,
        None => &value,
    };
    if !object.is_object() {
        return Err(JarMetadataError::InvalidJson);
    }
    Ok((
        object["name"].as_str().map(str::to_string),
        object["version"].as_str().map(str::to_string),
    ))
}

/// Enables or disables one installed file by renaming it to/from
/// `<name>.disabled`. `filename` is the file's *current* name on disk.
pub async fn set_enabled(
    minecraft_dir: &Path,
    kind: &str,
    filename: &str,
    enabled: bool,
) -> Result<(), AppError> {
    let folder = folder_for_project_type(kind)?;
    safe_filename(filename)?;
    let dir = minecraft_dir.join(folder);
    let (from, to) = if enabled {
        // Current name ends in ".disabled": strip it back off.
        let enabled_name = filename
            .strip_suffix(".disabled")
            .ok_or_else(|| AppError::message(format!("'{filename}' is not disabled")))?;
        (dir.join(filename), dir.join(enabled_name))
    } else {
        (dir.join(filename), dir.join(format!("{filename}.disabled")))
    };
    tokio::fs::rename(&from, &to).await.map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            AppError::message(format!("'{filename}' is no longer in {folder}/"))
        } else {
            AppError::Io(error)
        }
    })?;
    tracing::info!(
        "{folder}/{filename} is now {}",
        if enabled { "enabled" } else { "disabled" }
    );
    Ok(())
}

/// Deletes one installed file for good. `filename` is the current name
/// on disk (with `.disabled` when it is disabled).
pub async fn remove(minecraft_dir: &Path, kind: &str, filename: &str) -> Result<(), AppError> {
    let folder = folder_for_project_type(kind)?;
    safe_filename(filename)?;
    let path = minecraft_dir.join(folder).join(filename);
    tokio::fs::remove_file(&path).await.map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            AppError::message(format!("'{filename}' is no longer in {folder}/"))
        } else {
            AppError::Io(error)
        }
    })?;
    tracing::info!("Removed {folder}/{filename}");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// Builds an in-memory zip file with the given entry names and contents,
    /// standing in for a mod jar.
    fn fake_jar(entries: &[(&str, &str)]) -> Vec<u8> {
        let mut buffer = std::io::Cursor::new(Vec::new());
        let mut archive = zip::ZipWriter::new(&mut buffer);
        for (name, body) in entries {
            archive
                .start_file(*name, zip::write::SimpleFileOptions::default())
                .expect("zip entry should start");
            archive
                .write_all(body.as_bytes())
                .expect("zip entry written");
        }
        archive.finish().expect("zip should finish");
        buffer.into_inner()
    }

    #[test]
    fn build_facets_matches_modrinth_syntax() {
        // Every filter becomes its own AND-group; the JSON is what the API
        // receives in the `facets` query parameter.
        let facets = build_facets(
            Some("mod"),
            Some("fabric"),
            Some("1.21.4"),
            Some("optimization"),
        );
        assert_eq!(
            serde_json::to_string(&facets).unwrap(),
            r#"[["project_type:mod"],["categories:fabric"],["versions:1.21.4"],["categories:optimization"]]"#
        );

        // Blank and missing filters produce no groups at all.
        assert!(build_facets(None, Some("  "), Some(""), None).is_empty());
    }

    #[test]
    fn safe_filename_and_segment_refuse_path_shaped_input() {
        // File names may contain '+' (mod jars do) but never separators.
        assert!(safe_filename("sodium-fabric-0.6.13+mc1.21.4.jar").is_ok());
        assert!(safe_filename("pack with spaces.zip").is_ok());
        for bad in ["", "..", "a/b.jar", "a\\b.jar", "../evil.jar"] {
            assert!(safe_filename(bad).is_err(), "'{bad}' should be refused");
        }
        // URL segments additionally refuse spaces and URL punctuation.
        assert!(safe_segment("AANobbMI").is_ok());
        assert!(safe_segment("sodium").is_ok());
        for bad in ["", "..", "a b", "a/b", "a?b", "a#b", "a%b"] {
            assert!(safe_segment(bad).is_err(), "'{bad}' should be refused");
        }
    }

    #[test]
    fn project_types_map_to_instance_folders() {
        for (kind, folder) in [
            ("mod", "mods"),
            ("resourcepack", "resourcepacks"),
            ("shader", "shaderpacks"),
        ] {
            assert_eq!(folder_for_project_type(kind).unwrap(), folder);
        }
        assert!(folder_for_project_type("modpack").is_err());
    }

    #[test]
    fn primary_file_prefers_primary_then_first() {
        let version = ModVersion {
            id: "v1".into(),
            project_id: "p1".into(),
            name: "Test".into(),
            version_number: "1.0".into(),
            date_published: None,
            version_type: None,
            game_versions: vec![],
            loaders: vec![],
            files: vec![
                file("second.jar", false),
                file("first.jar", false),
                file("primary.jar", true),
            ],
            dependencies: vec![],
        };
        assert_eq!(primary_file(&version).unwrap().filename, "primary.jar");

        // Without a primary flag, the first file wins.
        let version = ModVersion {
            files: vec![file("only.jar", false)],
            ..version
        };
        assert_eq!(primary_file(&version).unwrap().filename, "only.jar");

        // No files at all is an error, not a panic.
        let version = ModVersion {
            files: vec![],
            ..version
        };
        assert!(primary_file(&version).is_err());
    }

    /// Builds a version file entry with fixed hashes for the tests above.
    fn file(name: &str, primary: bool) -> VersionFile {
        VersionFile {
            url: format!("https://cdn.modrinth.com/{name}"),
            filename: name.to_string(),
            primary,
            size: 1,
            hashes: FileHashes {
                sha1: Some("a".repeat(40)),
                sha512: Some("b".repeat(128)),
            },
        }
    }

    #[test]
    fn oversized_jar_metadata_is_rejected_without_being_decompressed_fully() {
        let body = "x".repeat(MAX_JAR_METADATA_BYTES as usize + 1);
        let bytes = fake_jar(&[("fabric.mod.json", body.as_str())]);
        let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes))
            .expect("test archive should be readable");

        assert!(matches!(
            jar_name_version_from_archive(&mut archive),
            Err(JarMetadataError::TooLarge)
        ));
    }

    #[test]
    fn transient_jar_read_failures_are_not_cached() {
        let temp = tempfile::tempdir().expect("temp dir");
        let path = temp.path().join("broken.jar");
        std::fs::write(&path, b"not a zip").expect("test file should be written");
        let file = InstalledFile {
            path: path.clone(),
            filename: "broken.jar".to_string(),
            kind: "mod".to_string(),
            enabled: true,
            size: 9,
            modified: None,
        };
        let key = JarMetadataKey {
            path,
            size: file.size,
            modified: file.modified,
        };

        let metadata = cached_jar_metadata(&file);
        assert_eq!(metadata, JarMetadata::empty());
        assert!(jar_metadata_cache().get(&key).is_none());
    }

    #[test]
    fn jar_metadata_reads_fabric_and_quilt_files() {
        let fabric = fake_jar(&[(
            "fabric.mod.json",
            r#"{"id":"sodium","name":"Sodium","version":"0.6.13"}"#,
        )]);
        let (name, version) = jar_name_version(&fabric);
        assert_eq!(name.as_deref(), Some("Sodium"));
        assert_eq!(version.as_deref(), Some("0.6.13"));

        let quilt = fake_jar(&[(
            "quilt.mod.json",
            r#"{"metadata":{"id":"qsl","name":"Quilted Fabric API","version":"7.0"}}"#,
        )]);
        let (name, version) = jar_name_version(&quilt);
        assert_eq!(name.as_deref(), Some("Quilted Fabric API"));
        assert_eq!(version.as_deref(), Some("7.0"));

        // A jar without metadata and garbage bytes both fall back cleanly.
        let plain = fake_jar(&[("other.txt", "hello")]);
        assert_eq!(jar_name_version(&plain), (None, None));
        assert_eq!(jar_name_version(b"not a zip"), (None, None));
    }

    #[tokio::test]
    async fn enable_and_disable_rename_files_back_and_forth() {
        let temp = tempfile::tempdir().expect("temp dir");
        let mods_dir = temp.path().join("mods");
        tokio::fs::create_dir_all(&mods_dir).await.unwrap();
        tokio::fs::write(mods_dir.join("sodium.jar"), b"jar bytes")
            .await
            .unwrap();

        // Disable: the jar gains the .disabled suffix.
        set_enabled(temp.path(), "mod", "sodium.jar", false)
            .await
            .unwrap();
        assert!(mods_dir.join("sodium.jar.disabled").is_file());
        assert!(!mods_dir.join("sodium.jar").exists());

        // Enable again: the suffix is removed.
        set_enabled(temp.path(), "mod", "sodium.jar.disabled", true)
            .await
            .unwrap();
        assert!(mods_dir.join("sodium.jar").is_file());

        // Unknown files and wrong states give readable errors, not panics.
        assert!(
            set_enabled(temp.path(), "mod", "missing.jar", false)
                .await
                .is_err()
        );
        assert!(
            set_enabled(temp.path(), "mod", "sodium.jar", true)
                .await
                .is_err()
        );
        assert!(
            set_enabled(temp.path(), "nope", "sodium.jar", false)
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn remove_deletes_the_file() {
        let temp = tempfile::tempdir().expect("temp dir");
        let mods_dir = temp.path().join("mods");
        tokio::fs::create_dir_all(&mods_dir).await.unwrap();
        tokio::fs::write(mods_dir.join("gone.jar"), b"")
            .await
            .unwrap();

        remove(temp.path(), "mod", "gone.jar").await.unwrap();
        assert!(!mods_dir.join("gone.jar").exists());
        assert!(remove(temp.path(), "mod", "gone.jar").await.is_err());
    }

    #[tokio::test]
    async fn list_installed_scans_folders_and_reads_metadata() {
        let temp = tempfile::tempdir().expect("temp dir");
        let mods_dir = temp.path().join("mods");
        let shaders_dir = temp.path().join("shaderpacks");
        tokio::fs::create_dir_all(&mods_dir).await.unwrap();
        tokio::fs::create_dir_all(&shaders_dir).await.unwrap();

        // A fabric jar, a disabled one, a resource pack zip and a foreign
        // file that must be ignored.
        tokio::fs::write(
            mods_dir.join("sodium.jar"),
            fake_jar(&[("fabric.mod.json", r#"{"name":"Sodium","version":"0.6.13"}"#)]),
        )
        .await
        .unwrap();
        tokio::fs::write(
            mods_dir.join("old.jar.disabled"),
            fake_jar(&[("fabric.mod.json", r#"{"name":"Old","version":"1.0"}"#)]),
        )
        .await
        .unwrap();
        tokio::fs::write(shaders_dir.join("shader.zip"), b"zip")
            .await
            .unwrap();
        tokio::fs::write(mods_dir.join("readme.txt"), b"not a mod")
            .await
            .unwrap();

        let installed = list_installed(temp.path()).await.unwrap();
        let names: Vec<&str> = installed.iter().map(|m| m.name.as_str()).collect();
        // Sorted by name; readme.txt is absent. The no-metadata zip falls
        // back to its file name, which sorts after "Sodium".
        assert_eq!(names, ["Old", "shader.zip", "Sodium"]);

        let sodium = installed.iter().find(|m| m.name == "Sodium").unwrap();
        assert_eq!(sodium.version.as_deref(), Some("0.6.13"));
        assert_eq!(sodium.kind, "mod");
        assert!(sodium.enabled);
        assert_eq!(sodium.filename, "sodium.jar");

        let old = installed.iter().find(|m| m.name == "Old").unwrap();
        assert!(!old.enabled);
        assert_eq!(old.filename, "old.jar.disabled");

        let shader = installed.iter().find(|m| m.kind == "shader").unwrap();
        assert_eq!(shader.name, "shader.zip"); // no metadata → file name
        assert_eq!(shader.version, None);
        assert_eq!(shader.filename, "shader.zip");
        assert!(shader.enabled);
    }

    #[tokio::test]
    async fn list_installed_works_without_folders() {
        // A fresh instance has no mods/ etc. yet — an empty list, no error.
        let temp = tempfile::tempdir().expect("temp dir");
        assert!(list_installed(temp.path()).await.unwrap().is_empty());
    }

    /// Real-network check (ignored by default; run with `cargo test -- --ignored`):
    /// searches Sodium for Fabric 1.21.4 and fetches its versions.
    #[tokio::test]
    #[ignore = "uses the real Modrinth API"]
    async fn real_modrinth_search_and_versions() {
        let client = client().expect("client");
        let results = search(
            &client,
            Some("sodium"),
            Some("mod"),
            Some("fabric"),
            Some("1.21.4"),
            None,
        )
        .await
        .expect("search should work");
        assert!(results.total_hits > 0);
        let sodium = results
            .hits
            .iter()
            .find(|hit| hit.slug == "sodium")
            .expect("Sodium should be in the results");

        let versions =
            get_project_versions(&client, &sodium.project_id, Some("fabric"), Some("1.21.4"))
                .await
                .expect("versions should work");
        assert!(!versions.is_empty());
        // Every version has a primary file with hashes to verify against.
        let version = &versions[0];
        let file = primary_file(version).expect("a file");
        assert!(file.hashes.sha1.is_some() && file.hashes.sha512.is_some());
        assert!(version.loaders.iter().any(|loader| loader == "fabric"));

        // The hash lookup used by .mrpack export: the file's own SHA-1
        // resolves back to the same version...
        let sha1 = file.hashes.sha1.as_deref().expect("sha1");
        let found = get_version_file_by_hash(&client, sha1, "sha1")
            .await
            .expect("hash lookup should work")
            .expect("a known file should resolve");
        assert_eq!(found.id, version.id);
        // ...and a made-up hash is "unknown", not an error.
        let unknown = get_version_file_by_hash(&client, &"0".repeat(40), "sha1")
            .await
            .expect("lookup of an unknown hash should not fail");
        assert!(unknown.is_none());
    }
}
