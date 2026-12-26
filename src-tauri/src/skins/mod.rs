//! Local skin library: PNG skins stored in one folder with a small index file.

use std::io;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::error::AppError;

const INDEX_FILE: &str = "skins.json";
const MAX_SKIN_BYTES: u64 = 1024 * 1024;
const PNG_SIGNATURE: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
const NOT_A_PNG: &str = "That file is not a PNG image";
const WRONG_SIZE: &str = "Skins must be PNG files of 64x64 or 64x32 pixels";
const TOO_LARGE: &str = "That file is too large to be a skin";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SkinModel {
    Classic,
    Slim,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkinEntry {
    pub id: String,
    pub name: String,
    pub model: SkinModel,
    pub added_ms: i64,
}

/// Width and height from a PNG's header. Errors if the bytes are not a PNG.
pub fn png_dimensions(bytes: &[u8]) -> Result<(u32, u32), AppError> {
    // A PNG starts with its 8-byte signature, then a chunk header (length and
    // the letters "IHDR"), and the width and height sit at bytes 16..24.
    if bytes.len() < 24 || bytes[..8] != PNG_SIGNATURE || &bytes[12..16] != b"IHDR" {
        return Err(AppError::message(NOT_A_PNG));
    }
    let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    Ok((width, height))
}

/// `dir` is `paths::skins_dir()`.
pub async fn import(dir: &Path, source_png: &Path, name: &str, model: SkinModel) -> Result<SkinEntry, AppError> {
    let name = clean_name(name)?;

    // Check the size before reading, so a huge file is never loaded into memory.
    let meta = tokio::fs::metadata(source_png).await?;
    if meta.len() > MAX_SKIN_BYTES {
        return Err(AppError::message(TOO_LARGE));
    }
    let bytes = tokio::fs::read(source_png).await?;
    if bytes.len() as u64 > MAX_SKIN_BYTES {
        return Err(AppError::message(TOO_LARGE));
    }
    let (width, height) = png_dimensions(&bytes)?;
    if !((width == 64 && height == 64) || (width == 64 && height == 32)) {
        return Err(AppError::message(WRONG_SIZE));
    }

    // Read the index first: if it is broken we stop here and never touch it.
    let mut entries = load_index(dir).await?;

    let entry = SkinEntry {
        id: uuid::Uuid::new_v4().to_string(),
        name,
        model,
        added_ms: now_ms(),
    };

    tokio::fs::create_dir_all(dir).await?;
    let dest = png_path(dir, &entry.id);
    tokio::fs::write(&dest, &bytes).await?;

    entries.push(entry.clone());
    if let Err(err) = save_index(dir, &entries).await {
        // Do not leave a stray PNG behind when the index could not be saved.
        let _ = tokio::fs::remove_file(&dest).await;
        return Err(err);
    }
    Ok(entry)
}

/// Newest first.
pub async fn list(dir: &Path) -> Result<Vec<SkinEntry>, AppError> {
    let entries = load_index(dir).await?;
    let mut ordered: Vec<(usize, SkinEntry)> = entries.into_iter().enumerate().collect();
    // Newest first. When two imports share the same millisecond, the one
    // later in the index (imported last) counts as newer.
    ordered.sort_by(|(ia, a), (ib, b)| b.added_ms.cmp(&a.added_ms).then_with(|| ib.cmp(ia)));
    Ok(ordered.into_iter().map(|(_, entry)| entry).collect())
}

/// One skin's index entry (name and model) by id.
pub async fn get(dir: &Path, id: &str) -> Result<SkinEntry, AppError> {
    let entries = load_index(dir).await?;
    let index = find_entry(&entries, id)?;
    Ok(entries[index].clone())
}

pub async fn rename(dir: &Path, id: &str, name: &str) -> Result<SkinEntry, AppError> {
    let name = clean_name(name)?;
    let mut entries = load_index(dir).await?;
    let index = find_entry(&entries, id)?;
    entries[index].name = name;
    let updated = entries[index].clone();
    save_index(dir, &entries).await?;
    Ok(updated)
}

pub async fn set_model(dir: &Path, id: &str, model: SkinModel) -> Result<SkinEntry, AppError> {
    let mut entries = load_index(dir).await?;
    let index = find_entry(&entries, id)?;
    entries[index].model = model;
    let updated = entries[index].clone();
    save_index(dir, &entries).await?;
    Ok(updated)
}

pub async fn delete(dir: &Path, id: &str) -> Result<(), AppError> {
    let mut entries = load_index(dir).await?;
    let index = find_entry(&entries, id)?;
    let entry = entries.remove(index);
    // Remove the PNG first; if that fails we keep the index entry so the list
    // still matches the folder.
    match tokio::fs::remove_file(png_path(dir, &entry.id)).await {
        Ok(()) => {}
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => return Err(err.into()),
    }
    save_index(dir, &entries).await?;
    Ok(())
}

pub async fn read_png(dir: &Path, id: &str) -> Result<Vec<u8>, AppError> {
    let entries = load_index(dir).await?;
    let index = find_entry(&entries, id)?;
    let entry = &entries[index];
    match tokio::fs::read(png_path(dir, &entry.id)).await {
        Ok(bytes) => Ok(bytes),
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            Err(AppError::message(format!("The image file for skin '{}' is missing", entry.name)))
        }
        Err(err) => Err(err.into()),
    }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn clean_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    let length = trimmed.chars().count();
    if length == 0 || length > 32 {
        return Err(AppError::message("Skin names must be 1 to 32 characters"));
    }
    Ok(trimmed.to_string())
}

fn png_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.png"))
}

/// Finds an entry by id. Ids become file names, so a weird id (with slashes
/// or dots) is treated as an unknown skin rather than a path.
fn find_entry(entries: &[SkinEntry], id: &str) -> Result<usize, AppError> {
    let looks_like_id = !id.is_empty()
        && id.len() <= 64
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    if looks_like_id {
        if let Some(index) = entries.iter().position(|entry| entry.id == id) {
            return Ok(index);
        }
    }
    Err(AppError::message(format!("Skin '{id}' was not found")))
}

/// Reads the index. A missing file means an empty library; a file that cannot
/// be parsed is an error, so broken JSON never gets overwritten or wiped.
async fn load_index(dir: &Path) -> Result<Vec<SkinEntry>, AppError> {
    let path = dir.join(INDEX_FILE);
    match tokio::fs::read(&path).await {
        Ok(bytes) => {
            let entries: Vec<SkinEntry> = serde_json::from_slice(&bytes).map_err(|err| {
                AppError::message(format!("The skin library index cannot be read: {err}"))
            })?;
            Ok(entries)
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(err) => Err(err.into()),
    }
}

/// Writes the index through a temporary file and a rename, so a crash never
/// leaves a half-written `skins.json`.
async fn save_index(dir: &Path, entries: &[SkinEntry]) -> Result<(), AppError> {
    tokio::fs::create_dir_all(dir).await?;
    let path = dir.join(INDEX_FILE);
    let bytes = serde_json::to_vec_pretty(entries)?;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| INDEX_FILE.to_string());
    let tmp = dir.join(format!(".{name}.{}.tmp", uuid::Uuid::new_v4().simple()));

    tokio::fs::write(&tmp, &bytes).await?;
    if let Err(err) = rename_replace(&tmp, &path).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(err);
    }
    Ok(())
}

/// Renames over an existing file. On Windows a plain rename fails when the
/// destination exists, so the old file is removed and the rename tried again.
async fn rename_replace(tmp: &Path, dest: &Path) -> Result<(), AppError> {
    match tokio::fs::rename(tmp, dest).await {
        Ok(()) => Ok(()),
        Err(first) => {
            if tokio::fs::try_exists(dest).await.unwrap_or(false) {
                tokio::fs::remove_file(dest).await?;
                tokio::fs::rename(tmp, dest).await?;
                Ok(())
            } else {
                Err(first.into())
            }
        }
    }
}

#[cfg(test)]
mod tests;
