//! Local skin library: PNG skins stored in one folder with a small index file.
//! Stub written by Track A. Track B fills in the bodies and keeps the signatures.

// The stub bodies do not read their arguments yet; remove this line together
// with the `unimplemented!()` calls.
#![allow(unused_variables)]

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::AppError;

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
    unimplemented!()
}

/// `dir` is `paths::skins_dir()`.
pub async fn import(dir: &Path, source_png: &Path, name: &str, model: SkinModel) -> Result<SkinEntry, AppError> {
    unimplemented!()
}

/// Newest first.
pub async fn list(dir: &Path) -> Result<Vec<SkinEntry>, AppError> {
    unimplemented!()
}

pub async fn rename(dir: &Path, id: &str, name: &str) -> Result<SkinEntry, AppError> {
    unimplemented!()
}

pub async fn set_model(dir: &Path, id: &str, model: SkinModel) -> Result<SkinEntry, AppError> {
    unimplemented!()
}

pub async fn delete(dir: &Path, id: &str) -> Result<(), AppError> {
    unimplemented!()
}

pub async fn read_png(dir: &Path, id: &str) -> Result<Vec<u8>, AppError> {
    unimplemented!()
}
