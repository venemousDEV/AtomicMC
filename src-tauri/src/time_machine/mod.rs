//! Time Machine: automatic, deduplicated snapshots of one instance's game folder.
//! Stub written by Track A. Track B replaces the `unimplemented!()` bodies and may
//! add private sub-modules, but must keep every public item below exactly as written.

// The stub bodies do not read their arguments yet; remove this line together
// with the `unimplemented!()` calls.
#![allow(unused_variables)]

use std::path::Path;

use serde::{Deserialize, Serialize};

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
    unimplemented!()
}

/// Newest first.
pub async fn list(store_dir: &Path, instance_id: &str) -> Result<Vec<SnapshotInfo>, AppError> {
    unimplemented!()
}

/// Makes a `BeforeRestore` snapshot first, then restores. Returns the restored snapshot.
pub async fn restore(
    store_dir: &Path,
    game_dir: &Path,
    instance_id: &str,
    snapshot_id: &str,
) -> Result<SnapshotInfo, AppError> {
    unimplemented!()
}

pub async fn delete(store_dir: &Path, instance_id: &str, snapshot_id: &str) -> Result<(), AppError> {
    unimplemented!()
}

/// Real disk used by this instance's snapshots (each stored file counted once).
pub async fn usage_bytes(store_dir: &Path, instance_id: &str) -> Result<u64, AppError> {
    unimplemented!()
}

pub async fn prune(store_dir: &Path, instance_id: &str, retention: &Retention) -> Result<(), AppError> {
    unimplemented!()
}
