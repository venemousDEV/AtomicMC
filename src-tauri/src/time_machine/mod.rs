//! Time Machine: automatic, deduplicated snapshots of one instance's game folder.
//! Snapshots store each file's contents once (addressed by SHA-256) plus a small
//! JSON manifest per snapshot. Junctions and symlinks are never followed.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex as StdMutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::sync::Mutex as AsyncMutex;

use crate::error::AppError;

/// How much of the game folder a snapshot covers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Scope {
    /// `mods/`, `config/` and `options.txt`.
    #[default]
    ModsAndConfigs,
    /// Level 1 plus every world changed since that world's last snapshot.
    PlusWorlds,
    /// Level 1 plus every world, every time.
    Everything,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SnapshotReason {
    Manual,
    BeforeChange,
    GameExit,
    BeforeRestore,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotInfo {
    pub id: String,
    pub created_ms: i64,
    pub label: String,
    pub reason: SnapshotReason,
    pub scope: Scope,
    pub file_count: u32,
    /// Size of the files this snapshot covers (not the disk it adds).
    pub total_bytes: u64,
    /// Names of the world folders included in this snapshot.
    pub worlds: Vec<String>,
    /// Opaque data the caller stored at create time and gets back on restore.
    pub meta: serde_json::Value,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Retention {
    pub max_snapshots: usize,
    pub snapshots_per_world: usize,
}

impl Default for Retention {
    fn default() -> Self {
        Self { max_snapshots: 30, snapshots_per_world: 5 }
    }
}

// ---------------------------------------------------------------------------
// On-disk shapes
// ---------------------------------------------------------------------------

/// One file recorded in a snapshot. `path` always uses `/` separators so a
/// manifest written on any system reads the same way.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FileEntry {
    path: String,
    sha256: String,
    size: u64,
    modified_ms: i64,
    /// Name of the world this file belongs to, if any.
    #[serde(default)]
    world: Option<String>,
}

/// A snapshot manifest: the public `SnapshotInfo` fields plus the file list.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    id: String,
    created_ms: i64,
    label: String,
    reason: SnapshotReason,
    scope: Scope,
    file_count: u32,
    total_bytes: u64,
    worlds: Vec<String>,
    meta: serde_json::Value,
    files: Vec<FileEntry>,
}

impl Manifest {
    fn info(&self) -> SnapshotInfo {
        SnapshotInfo {
            id: self.id.clone(),
            created_ms: self.created_ms,
            label: self.label.clone(),
            reason: self.reason,
            scope: self.scope,
            file_count: self.file_count,
            total_bytes: self.total_bytes,
            worlds: self.worlds.clone(),
            meta: self.meta.clone(),
        }
    }
}

// ---------------------------------------------------------------------------
// Per-instance locking
// ---------------------------------------------------------------------------

/// One async mutex per instance so two operations on the same store never
/// write manifests or delete objects at the same time. Different instances
/// still run in parallel.
static INSTANCE_LOCKS: LazyLock<StdMutex<HashMap<String, Arc<AsyncMutex<()>>>>> =
    LazyLock::new(|| StdMutex::new(HashMap::new()));

fn instance_lock(instance_id: &str) -> Arc<AsyncMutex<()>> {
    // A poisoned map lock only means another thread panicked while looking up
    // a mutex; the map itself is still usable.
    let mut map = INSTANCE_LOCKS.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    map.entry(instance_id.to_string())
        .or_insert_with(|| Arc::new(AsyncMutex::new(())))
        .clone()
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const BUFFER_SIZE: usize = 64 * 1024;

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn modified_ms(meta: &fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn join_error(err: tokio::task::JoinError) -> AppError {
    AppError::message(format!("Time Machine task failed: {err}"))
}

fn snapshots_dir(store_dir: &Path, instance_id: &str) -> PathBuf {
    store_dir.join(instance_id).join("snapshots")
}

fn objects_dir(store_dir: &Path, instance_id: &str) -> PathBuf {
    store_dir.join(instance_id).join("objects")
}

fn manifest_file(store_dir: &Path, instance_id: &str, snapshot_id: &str) -> PathBuf {
    snapshots_dir(store_dir, instance_id).join(format!("{snapshot_id}.json"))
}

fn object_path(store_dir: &Path, instance_id: &str, hash: &str) -> PathBuf {
    objects_dir(store_dir, instance_id).join(&hash[..2]).join(hash)
}

/// Instance and snapshot ids become folder/file names, so they must be one
/// plain name and never climb out of the store folder.
fn validate_name(value: &str, what: &str) -> Result<(), AppError> {
    if value.is_empty()
        || value == "."
        || value == ".."
        || value.contains('/')
        || value.contains('\\')
        || value.contains(':')
        || value.contains('\0')
    {
        return Err(AppError::message(format!("Invalid {what}: {value}")));
    }
    Ok(())
}

fn validate_instance_id(instance_id: &str) -> Result<(), AppError> {
    validate_name(instance_id, "instance id")
}

fn validate_snapshot_id(snapshot_id: &str) -> Result<(), AppError> {
    validate_name(snapshot_id, "snapshot id")
}

/// Manifest paths are relative and only use normal folder names.
fn validate_relative_path(path: &str) -> Result<(), AppError> {
    if path.is_empty() || path.starts_with('/') || path.contains('\\') {
        return Err(AppError::message(format!("Snapshot contains an unsafe path: {path}")));
    }
    for component in Path::new(path).components() {
        if !matches!(component, Component::Normal(_)) {
            return Err(AppError::message(format!("Snapshot contains an unsafe path: {path}")));
        }
    }
    Ok(())
}

fn validate_hash(hash: &str) -> Result<(), AppError> {
    if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(AppError::message("Snapshot contains an invalid file hash"));
    }
    Ok(())
}

/// True for symlinks, junctions and any other Windows reparse point. We check
/// the attribute directly on Windows so NTFS junctions are caught too.
fn is_link(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return true;
        }
    }
    false
}

/// A temporary name next to `path` (same folder, so a rename is instant).
fn temp_sibling(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "tmp".to_string());
    path.with_file_name(format!(".{name}.{}.tmp", uuid::Uuid::new_v4().simple()))
}

/// Renames a temporary file over its destination. Windows refuses to rename
/// onto an existing file, so the old file is removed first in that case.
fn rename_replace(tmp: &Path, dest: &Path) -> io::Result<()> {
    match fs::rename(tmp, dest) {
        Ok(()) => Ok(()),
        Err(first) => {
            if dest.exists() {
                fs::remove_file(dest)?;
                fs::rename(tmp, dest)
            } else {
                Err(first)
            }
        }
    }
}

/// Deletes a path without ever following a junction or symlink: a link is
/// removed itself, the folder it points to is left alone.
fn remove_path_nofollow(path: &Path) -> io::Result<()> {
    let meta = match fs::symlink_metadata(path) {
        Ok(meta) => meta,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err),
    };
    if is_link(&meta) {
        // A link to a folder must be removed with remove_dir, a link to a file
        // with remove_file. Ask the target which kind it is (without touching
        // it) and try the matching call first.
        let points_to_dir = meta.is_dir()
            || fs::metadata(path).map(|target| target.is_dir()).unwrap_or(false);
        if points_to_dir {
            fs::remove_dir(path).or_else(|first| fs::remove_file(path).map_err(|_| first))
        } else {
            fs::remove_file(path).or_else(|first| fs::remove_dir(path).map_err(|_| first))
        }
    } else if meta.is_dir() {
        for entry in fs::read_dir(path)? {
            let entry = entry?;
            remove_path_nofollow(&entry.path())?;
        }
        fs::remove_dir(path)
    } else {
        fs::remove_file(path)
    }
}

fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        let _ = write!(out, "{byte:02x}");
    }
    out
}

/// Hashes a file by streaming it in small chunks, so big worlds never sit in
/// memory all at once.
fn hash_file(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; BUFFER_SIZE];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hex(&hasher.finalize()))
}

fn copy_stream(source: &Path, dest: &Path) -> io::Result<()> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut input = File::open(source)?;
    let mut output = File::create(dest)?;
    io::copy(&mut input, &mut output)?;
    output.flush()?;
    Ok(())
}

/// Copies a file into the object store unless a file with that hash is already
/// there. `objects_root` is `<store>/<instance>/objects`.
fn store_object(objects_root: &Path, source: &Path, hash: &str) -> Result<(), AppError> {
    let dest = objects_root.join(&hash[..2]).join(hash);
    if dest.is_file() {
        return Ok(());
    }
    let tmp = temp_sibling(&dest);
    if let Err(err) = copy_stream(source, &tmp) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    match fs::rename(&tmp, &dest) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            if dest.is_file() { Ok(()) } else { Err(err.into()) }
        }
    }
}

// ---------------------------------------------------------------------------
// Manifests
// ---------------------------------------------------------------------------

/// Loads every readable manifest for an instance, newest first. A manifest
/// that cannot be read is skipped with a warning, never treated as an error.
fn load_manifests(store_dir: &Path, instance_id: &str) -> Vec<Manifest> {
    let dir = snapshots_dir(store_dir, instance_id);
    let entries = match fs::read_dir(&dir) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Vec::new(),
        Err(err) => {
            tracing::warn!("Could not open Time Machine snapshots folder {}: {err}", dir.display());
            return Vec::new();
        }
    };
    let mut manifests = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let parsed = fs::read(&path)
            .map_err(AppError::from)
            .and_then(|bytes| serde_json::from_slice::<Manifest>(&bytes).map_err(AppError::from));
        match parsed {
            Ok(manifest) => manifests.push(manifest),
            Err(err) => {
                tracing::warn!("Skipping unreadable Time Machine snapshot {}: {err}", path.display());
            }
        }
    }
    manifests.sort_by(|a, b| b.created_ms.cmp(&a.created_ms).then_with(|| b.id.cmp(&a.id)));
    manifests
}

/// Reads one manifest. `Ok(None)` means the snapshot does not exist.
fn read_manifest(store_dir: &Path, instance_id: &str, snapshot_id: &str) -> Result<Option<Manifest>, AppError> {
    let path = manifest_file(store_dir, instance_id, snapshot_id);
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(err.into()),
    };
    let manifest: Manifest = serde_json::from_slice(&bytes)
        .map_err(|err| AppError::message(format!("Snapshot '{snapshot_id}' is damaged and cannot be read: {err}")))?;
    Ok(Some(manifest))
}

fn write_manifest_sync(path: &Path, manifest: &Manifest) -> Result<(), AppError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let bytes = serde_json::to_vec(manifest)?;
    let tmp = temp_sibling(path);
    fs::write(&tmp, &bytes)?;
    if let Err(err) = rename_replace(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    Ok(())
}

/// Writes a manifest through a temporary file and a rename, so a crash can
/// never leave half a JSON file behind.
async fn write_manifest_async(store_dir: &Path, instance_id: &str, manifest: &Manifest) -> Result<(), AppError> {
    let path = manifest_file(store_dir, instance_id, &manifest.id);
    let dir = snapshots_dir(store_dir, instance_id);
    tokio::fs::create_dir_all(&dir).await?;
    let bytes = serde_json::to_vec(manifest)?;
    let tmp = temp_sibling(&path);
    tokio::fs::write(&tmp, &bytes).await?;
    if let Err(err) = tokio::fs::rename(&tmp, &path).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(err.into());
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Capturing the game folder
// ---------------------------------------------------------------------------

struct CapturedFile {
    /// Path relative to the game folder, with `/` separators.
    rel: String,
    source: PathBuf,
    size: u64,
    modified_ms: i64,
    world: Option<String>,
}

/// Walks one folder without following links. `rel_prefix` is the path of
/// `dir` relative to the game folder (for example `mods`).
fn walk_tree(dir: &Path, rel_prefix: &str, world: Option<&str>, out: &mut Vec<CapturedFile>) -> Result<(), AppError> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err.into()),
    };
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let rel = format!("{rel_prefix}/{name}");
        let path = entry.path();
        let meta = fs::symlink_metadata(&path)?;
        if is_link(&meta) {
            // Never follow junctions or symlinks, wherever they appear.
            continue;
        }
        if meta.is_dir() {
            walk_tree(&path, &rel, world, out)?;
        } else if meta.is_file() {
            out.push(CapturedFile {
                rel,
                source: path,
                size: meta.len(),
                modified_ms: modified_ms(&meta),
                world: world.map(|w| w.to_string()),
            });
        }
    }
    Ok(())
}

fn capture_base(game_dir: &Path) -> Result<Vec<CapturedFile>, AppError> {
    let mut out = Vec::new();
    for name in ["mods", "config"] {
        let root = game_dir.join(name);
        match fs::symlink_metadata(&root) {
            Ok(meta) => {
                if !is_link(&meta) && meta.is_dir() {
                    walk_tree(&root, name, None, &mut out)?;
                }
            }
            Err(err) if err.kind() == io::ErrorKind::NotFound => {}
            Err(err) => return Err(err.into()),
        }
    }
    let options = game_dir.join("options.txt");
    match fs::symlink_metadata(&options) {
        Ok(meta) => {
            if !is_link(&meta) && meta.is_file() {
                out.push(CapturedFile {
                    rel: "options.txt".to_string(),
                    source: options,
                    size: meta.len(),
                    modified_ms: modified_ms(&meta),
                    world: None,
                });
            }
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => return Err(err.into()),
    }
    Ok(out)
}

/// Names of the world folders under `saves/`, skipping links.
fn list_worlds(game_dir: &Path) -> Result<Vec<String>, AppError> {
    let saves = game_dir.join("saves");
    let entries = match fs::read_dir(&saves) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(err) => return Err(err.into()),
    };
    let mut worlds = Vec::new();
    for entry in entries {
        let entry = entry?;
        let meta = fs::symlink_metadata(entry.path())?;
        if !is_link(&meta) && meta.is_dir() {
            worlds.push(entry.file_name().to_string_lossy().into_owned());
        }
    }
    worlds.sort();
    Ok(worlds)
}

fn capture_world(game_dir: &Path, world: &str) -> Result<Vec<CapturedFile>, AppError> {
    let mut out = Vec::new();
    let dir = game_dir.join("saves").join(world);
    let prefix = format!("saves/{world}");
    walk_tree(&dir, &prefix, Some(world), &mut out)?;
    Ok(out)
}

/// A world counts as changed when its file list, sizes or modified times
/// differ from the newest earlier snapshot that included that world. A world
/// with no earlier snapshot always counts as changed.
fn world_changed(current: &[CapturedFile], world: &str, previous: &[Manifest]) -> bool {
    let Some(prev) = previous.iter().find(|m| m.worlds.iter().any(|w| w == world)) else {
        return true;
    };
    let mut before: Vec<(&str, u64, i64)> = prev
        .files
        .iter()
        .filter(|f| f.world.as_deref() == Some(world))
        .map(|f| (f.path.as_str(), f.size, f.modified_ms))
        .collect();
    before.sort();
    let mut now: Vec<(&str, u64, i64)> = current
        .iter()
        .map(|f| (f.rel.as_str(), f.size, f.modified_ms))
        .collect();
    now.sort();
    now != before
}

/// Collects the files a new snapshot should cover and copies any new contents
/// into the object store. Runs on a blocking thread.
fn capture_all(
    store_dir: &Path,
    game_dir: &Path,
    instance_id: &str,
    scope: Scope,
) -> Result<(Vec<FileEntry>, Vec<String>, u64), AppError> {
    let mut files = capture_base(game_dir)?;
    let mut worlds = Vec::new();

    if matches!(scope, Scope::PlusWorlds | Scope::Everything) {
        let previous = if scope == Scope::PlusWorlds {
            load_manifests(store_dir, instance_id)
        } else {
            Vec::new()
        };
        for world in list_worlds(game_dir)? {
            let captured = capture_world(game_dir, &world)?;
            let include = match scope {
                Scope::Everything => true,
                Scope::PlusWorlds => world_changed(&captured, &world, &previous),
                Scope::ModsAndConfigs => false,
            };
            if include {
                worlds.push(world);
                files.extend(captured);
            }
        }
    }

    // A stable order makes manifests easier to read and compare.
    files.sort_by(|a, b| a.rel.cmp(&b.rel));

    let objects_root = objects_dir(store_dir, instance_id);
    let mut entries = Vec::with_capacity(files.len());
    let mut total_bytes = 0u64;
    for file in files {
        let hash = hash_file(&file.source)?;
        store_object(&objects_root, &file.source, &hash)?;
        total_bytes += file.size;
        entries.push(FileEntry {
            path: file.rel,
            sha256: hash,
            size: file.size,
            modified_ms: file.modified_ms,
            world: file.world,
        });
    }
    Ok((entries, worlds, total_bytes))
}

// ---------------------------------------------------------------------------
// Restoring
// ---------------------------------------------------------------------------

/// Copies a stored object to `dest` through a temporary file in the same
/// folder, then renames it into place.
fn write_from_object(store_dir: &Path, instance_id: &str, hash: &str, dest: &Path) -> Result<(), AppError> {
    validate_hash(hash)?;
    let source = object_path(store_dir, instance_id, hash);
    if !source.is_file() {
        return Err(AppError::message(format!("Time Machine is missing a stored file ({hash})")));
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = temp_sibling(dest);
    if let Err(err) = copy_stream(&source, &tmp) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    // The destination may currently be a link or a folder; remove it safely.
    if let Err(err) = remove_path_nofollow(dest) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    if let Err(err) = fs::rename(&tmp, dest) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    Ok(())
}

/// Removes files and links that are not in the snapshot, then drops folders
/// that become empty and hold nothing the snapshot wants.
fn prune_extras(dir: &Path, prefix: &str, desired: &HashMap<&str, &FileEntry>) -> Result<(), AppError> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err.into()),
    };
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let rel = if prefix.is_empty() { name } else { format!("{prefix}/{name}") };
        let path = entry.path();
        let meta = fs::symlink_metadata(&path)?;
        if is_link(&meta) {
            // A link added after the snapshot is removed itself; its target is
            // never touched.
            remove_path_nofollow(&path)?;
        } else if meta.is_dir() {
            prune_extras(&path, &rel, desired)?;
            let wanted = desired.keys().any(|key| key.starts_with(&format!("{rel}/")));
            if !wanted {
                // Every file below was either extra or a link, so the folder
                // should be empty now.
                let _ = fs::remove_dir(&path);
            }
        } else if !desired.contains_key(rel.as_str()) {
            fs::remove_file(&path)?;
        }
    }
    Ok(())
}

/// Makes `game_dir/<name>` (`mods` or `config`) match the snapshot exactly.
fn restore_directory(
    store_dir: &Path,
    instance_id: &str,
    game_dir: &Path,
    name: &str,
    entries: &[FileEntry],
) -> Result<(), AppError> {
    let root = game_dir.join(name);
    match fs::symlink_metadata(&root) {
        Ok(meta) => {
            if is_link(&meta) {
                return Err(AppError::message(format!(
                    "Time Machine will not change '{name}' because it is a link"
                )));
            }
            if !meta.is_dir() {
                remove_path_nofollow(&root)?;
                fs::create_dir_all(&root)?;
            }
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => fs::create_dir_all(&root)?,
        Err(err) => return Err(err.into()),
    }

    let prefix = format!("{name}/");
    let mut desired: HashMap<&str, &FileEntry> = HashMap::new();
    for entry in entries {
        if let Some(rel) = entry.path.strip_prefix(&prefix) {
            desired.insert(rel, entry);
        }
    }

    prune_extras(&root, "", &desired)?;

    for (rel, entry) in &desired {
        let dest = root.join(rel);
        let needs_write = match fs::symlink_metadata(&dest) {
            Ok(meta) => {
                if is_link(&meta) || !meta.is_file() {
                    true
                } else {
                    // Same content already in place: leave the file (and its
                    // modified time) alone.
                    hash_file(&dest)? != entry.sha256
                }
            }
            Err(err) if err.kind() == io::ErrorKind::NotFound => true,
            Err(err) => return Err(err.into()),
        };
        if needs_write {
            write_from_object(store_dir, instance_id, &entry.sha256, &dest)?;
        }
    }
    Ok(())
}

fn restore_options(
    store_dir: &Path,
    instance_id: &str,
    game_dir: &Path,
    desired: Option<&FileEntry>,
) -> Result<(), AppError> {
    let dest = game_dir.join("options.txt");
    match desired {
        Some(entry) => {
            let needs_write = match fs::symlink_metadata(&dest) {
                Ok(meta) => {
                    if is_link(&meta) || !meta.is_file() {
                        true
                    } else {
                        hash_file(&dest)? != entry.sha256
                    }
                }
                Err(err) if err.kind() == io::ErrorKind::NotFound => true,
                Err(err) => return Err(err.into()),
            };
            if needs_write {
                write_from_object(store_dir, instance_id, &entry.sha256, &dest)?;
            }
        }
        None => remove_path_nofollow(&dest)?,
    }
    Ok(())
}

/// Replaces one world folder with exactly the files the snapshot recorded.
fn restore_world(
    store_dir: &Path,
    instance_id: &str,
    game_dir: &Path,
    world: &str,
    entries: &[FileEntry],
) -> Result<(), AppError> {
    validate_name(world, "world name")?;
    let saves = game_dir.join("saves");
    match fs::symlink_metadata(&saves) {
        Ok(meta) => {
            if is_link(&meta) {
                return Err(AppError::message("Time Machine will not change 'saves' because it is a link"));
            }
            if !meta.is_dir() {
                remove_path_nofollow(&saves)?;
                fs::create_dir_all(&saves)?;
            }
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => fs::create_dir_all(&saves)?,
        Err(err) => return Err(err.into()),
    }

    let world_dir = saves.join(world);
    remove_path_nofollow(&world_dir)?;
    fs::create_dir_all(&world_dir)?;

    let prefix = format!("saves/{world}/");
    for entry in entries {
        let rel = entry.path.strip_prefix(&prefix).ok_or_else(|| {
            AppError::message(format!("Snapshot has a file outside its world folder: {}", entry.path))
        })?;
        let dest = world_dir.join(rel);
        write_from_object(store_dir, instance_id, &entry.sha256, &dest)?;
    }
    Ok(())
}

/// Makes the game folder match a snapshot. Runs on a blocking thread. If any
/// step fails the error is returned; the safety snapshot taken before this
/// call is the way back.
fn restore_sync(store_dir: &Path, game_dir: &Path, instance_id: &str, target: &Manifest) -> Result<(), AppError> {
    for entry in &target.files {
        validate_relative_path(&entry.path)?;
        validate_hash(&entry.sha256)?;
    }
    if !game_dir.exists() {
        fs::create_dir_all(game_dir)?;
    }

    let base: Vec<&FileEntry> = target.files.iter().filter(|f| f.world.is_none()).collect();
    let mods: Vec<FileEntry> = base
        .iter()
        .filter(|f| f.path.starts_with("mods/"))
        .map(|f| (*f).clone())
        .collect();
    let config: Vec<FileEntry> = base
        .iter()
        .filter(|f| f.path.starts_with("config/"))
        .map(|f| (*f).clone())
        .collect();
    let options = base.iter().find(|f| f.path == "options.txt").copied();

    restore_directory(store_dir, instance_id, game_dir, "mods", &mods)?;
    restore_directory(store_dir, instance_id, game_dir, "config", &config)?;
    restore_options(store_dir, instance_id, game_dir, options)?;

    let mut worlds = target.worlds.clone();
    worlds.sort();
    worlds.dedup();
    for world in &worlds {
        let entries: Vec<FileEntry> = target
            .files
            .iter()
            .filter(|f| f.world.as_deref() == Some(world.as_str()))
            .cloned()
            .collect();
        restore_world(store_dir, instance_id, game_dir, world, &entries)?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Garbage collection and pruning
// ---------------------------------------------------------------------------

/// Deletes every stored object that no manifest references, then removes any
/// prefix folder left empty.
fn gc_objects(store_dir: &Path, instance_id: &str, manifests: &[Manifest]) -> Result<(), AppError> {
    let mut referenced: HashSet<&str> = HashSet::new();
    for manifest in manifests {
        for file in &manifest.files {
            referenced.insert(file.sha256.as_str());
        }
    }
    let objects = objects_dir(store_dir, instance_id);
    let prefixes = match fs::read_dir(&objects) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err.into()),
    };
    for prefix in prefixes {
        let prefix = prefix?;
        if !prefix.file_type()?.is_dir() {
            continue;
        }
        let mut empty = true;
        for file in fs::read_dir(prefix.path())? {
            let file = file?;
            let name = file.file_name().to_string_lossy().into_owned();
            if referenced.contains(name.as_str()) {
                empty = false;
            } else {
                fs::remove_file(file.path())?;
            }
        }
        if empty {
            let _ = fs::remove_dir(prefix.path());
        }
    }
    Ok(())
}

fn prune_sync(store_dir: &Path, instance_id: &str, retention: &Retention) -> Result<(), AppError> {
    let manifests = load_manifests(store_dir, instance_id);

    // 1. Oldest snapshots beyond max_snapshots are deleted outright.
    let mut kept: Vec<Manifest> = Vec::new();
    for (index, manifest) in manifests.into_iter().enumerate() {
        if index >= retention.max_snapshots {
            let _ = fs::remove_file(manifest_file(store_dir, instance_id, &manifest.id));
        } else {
            kept.push(manifest);
        }
    }

    // 2. For each world, only the newest snapshots_per_world snapshots keep
    //    that world. `kept` is already newest first.
    let mut world_counts: HashMap<String, usize> = HashMap::new();
    let mut remaining: Vec<Manifest> = Vec::new();
    for mut manifest in kept {
        let mut new_worlds = Vec::new();
        let mut dropped_worlds: HashSet<String> = HashSet::new();
        let mut seen = HashSet::new();
        for world in &manifest.worlds {
            if !seen.insert(world.clone()) {
                continue;
            }
            let count = world_counts.get(world).copied().unwrap_or(0);
            if count < retention.snapshots_per_world {
                world_counts.insert(world.clone(), count + 1);
                new_worlds.push(world.clone());
            } else {
                dropped_worlds.insert(world.clone());
            }
        }

        let before_files = manifest.files.len();
        let before_worlds = manifest.worlds.clone();
        if !dropped_worlds.is_empty() {
            manifest
                .files
                .retain(|file| file.world.as_ref().is_none_or(|w| !dropped_worlds.contains(w)));
        }
        manifest.worlds = new_worlds;
        let changed = manifest.files.len() != before_files || manifest.worlds != before_worlds;
        if changed {
            manifest.file_count = manifest.files.len() as u32;
            manifest.total_bytes = manifest.files.iter().map(|f| f.size).sum();
        }

        // 3. A snapshot with no files left is deleted.
        let path = manifest_file(store_dir, instance_id, &manifest.id);
        if manifest.files.is_empty() {
            let _ = fs::remove_file(&path);
            continue;
        }
        if changed {
            write_manifest_sync(&path, &manifest)?;
        }
        remaining.push(manifest);
    }

    // 4. Delete objects no remaining manifest references.
    gc_objects(store_dir, instance_id, &remaining)
}

fn objects_size(dir: &Path) -> io::Result<u64> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(0),
        Err(err) => return Err(err),
    };
    let mut total = 0u64;
    for entry in entries {
        let entry = entry?;
        let meta = entry.metadata()?;
        if meta.is_dir() {
            total += objects_size(&entry.path())?;
        } else if meta.is_file() {
            total += meta.len();
        }
    }
    Ok(total)
}

// ---------------------------------------------------------------------------
// Creating one snapshot (the caller already holds the instance lock)
// ---------------------------------------------------------------------------

async fn create_locked(
    store_dir: &Path,
    game_dir: &Path,
    instance_id: &str,
    scope: Scope,
    reason: SnapshotReason,
    label: &str,
    meta: serde_json::Value,
) -> Result<SnapshotInfo, AppError> {
    let store = store_dir.to_path_buf();
    let instance = instance_id.to_string();
    let (load_store, load_instance) = (store.clone(), instance.clone());
    let existing = tokio::task::spawn_blocking(move || load_manifests(&load_store, &load_instance))
        .await
        .map_err(join_error)?;

    // Keep ids strictly increasing even when two snapshots are created in the
    // same millisecond, so "newest first" is always well defined.
    let mut created_ms = now_ms();
    if let Some(max) = existing.iter().map(|m| m.created_ms).max() {
        if created_ms <= max {
            created_ms = max.saturating_add(1);
        }
    }

    let (capture_store, capture_game, capture_instance) =
        (store.clone(), game_dir.to_path_buf(), instance.clone());
    let (entries, worlds, total_bytes) = tokio::task::spawn_blocking(move || {
        capture_all(&capture_store, &capture_game, &capture_instance, scope)
    })
    .await
    .map_err(join_error)??;

    let snapshots = snapshots_dir(&store, &instance);
    tokio::fs::create_dir_all(&snapshots).await?;
    let id = loop {
        let suffix: String = uuid::Uuid::new_v4().simple().to_string().chars().take(4).collect();
        let candidate = format!("{created_ms}-{suffix}");
        let exists = tokio::fs::try_exists(manifest_file(&store, &instance, &candidate))
            .await
            .unwrap_or(false);
        if !exists {
            break candidate;
        }
    };

    let manifest = Manifest {
        id: id.clone(),
        created_ms,
        label: label.to_string(),
        reason,
        scope,
        file_count: entries.len() as u32,
        total_bytes,
        worlds,
        meta,
        files: entries,
    };
    write_manifest_async(&store, &instance, &manifest).await?;
    Ok(manifest.info())
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/// `store_dir` is `paths::time_machine_dir()`; `game_dir` is `instance::minecraft_dir(..)`.
pub async fn create(
    store_dir: &Path,
    game_dir: &Path,
    instance_id: &str,
    scope: Scope,
    reason: SnapshotReason,
    label: &str,
    meta: serde_json::Value,
) -> Result<SnapshotInfo, AppError> {
    validate_instance_id(instance_id)?;
    let lock = instance_lock(instance_id);
    let _guard = lock.lock().await;
    create_locked(store_dir, game_dir, instance_id, scope, reason, label, meta).await
}

/// Newest first.
pub async fn list(store_dir: &Path, instance_id: &str) -> Result<Vec<SnapshotInfo>, AppError> {
    validate_instance_id(instance_id)?;
    let lock = instance_lock(instance_id);
    let _guard = lock.lock().await;
    let (store, instance) = (store_dir.to_path_buf(), instance_id.to_string());
    let manifests = tokio::task::spawn_blocking(move || load_manifests(&store, &instance))
        .await
        .map_err(join_error)?;
    Ok(manifests.iter().map(Manifest::info).collect())
}

/// Makes a `BeforeRestore` snapshot first, then restores. Returns the restored snapshot.
pub async fn restore(
    store_dir: &Path,
    game_dir: &Path,
    instance_id: &str,
    snapshot_id: &str,
) -> Result<SnapshotInfo, AppError> {
    validate_instance_id(instance_id)?;
    validate_snapshot_id(snapshot_id)?;
    let lock = instance_lock(instance_id);
    let _guard = lock.lock().await;

    let (load_store, load_instance, load_id) =
        (store_dir.to_path_buf(), instance_id.to_string(), snapshot_id.to_string());
    let target = tokio::task::spawn_blocking(move || read_manifest(&load_store, &load_instance, &load_id))
        .await
        .map_err(join_error)??;
    let Some(target) = target else {
        return Err(AppError::message(format!("Snapshot '{snapshot_id}' was not found")));
    };

    // Safety snapshot first, using the same scope as the snapshot we restore.
    create_locked(
        store_dir,
        game_dir,
        instance_id,
        target.scope,
        SnapshotReason::BeforeRestore,
        "Before restore",
        serde_json::Value::Null,
    )
    .await?;

    let (store, game, instance) =
        (store_dir.to_path_buf(), game_dir.to_path_buf(), instance_id.to_string());
    let to_restore = target.clone();
    tokio::task::spawn_blocking(move || restore_sync(&store, &game, &instance, &to_restore))
        .await
        .map_err(join_error)??;

    Ok(target.info())
}

pub async fn delete(store_dir: &Path, instance_id: &str, snapshot_id: &str) -> Result<(), AppError> {
    validate_instance_id(instance_id)?;
    validate_snapshot_id(snapshot_id)?;
    let lock = instance_lock(instance_id);
    let _guard = lock.lock().await;

    let path = manifest_file(store_dir, instance_id, snapshot_id);
    let exists = tokio::fs::try_exists(&path).await.unwrap_or(false);
    if !exists {
        return Err(AppError::message(format!("Snapshot '{snapshot_id}' was not found")));
    }
    tokio::fs::remove_file(&path).await?;

    // Drop objects that only this snapshot used, so disk space comes back now
    // instead of waiting for the next prune.
    let (store, instance) = (store_dir.to_path_buf(), instance_id.to_string());
    tokio::task::spawn_blocking(move || {
        let remaining = load_manifests(&store, &instance);
        gc_objects(&store, &instance, &remaining)
    })
    .await
    .map_err(join_error)??;
    Ok(())
}

/// Real disk used by this instance's snapshots (each stored file counted once).
pub async fn usage_bytes(store_dir: &Path, instance_id: &str) -> Result<u64, AppError> {
    validate_instance_id(instance_id)?;
    let lock = instance_lock(instance_id);
    let _guard = lock.lock().await;
    let objects = objects_dir(store_dir, instance_id);
    tokio::task::spawn_blocking(move || objects_size(&objects))
        .await
        .map_err(join_error)?
        .map_err(AppError::from)
}

pub async fn prune(store_dir: &Path, instance_id: &str, retention: &Retention) -> Result<(), AppError> {
    validate_instance_id(instance_id)?;
    let lock = instance_lock(instance_id);
    let _guard = lock.lock().await;
    let (store, instance, retention) = (
        store_dir.to_path_buf(),
        instance_id.to_string(),
        *retention,
    );
    tokio::task::spawn_blocking(move || prune_sync(&store, &instance, &retention))
        .await
        .map_err(join_error)??;
    Ok(())
}

#[cfg(test)]
mod tests;
