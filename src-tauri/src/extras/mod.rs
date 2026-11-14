//! Instance content management ("extras"): worlds, screenshots, the
//! multiplayer server list and resource/shader pack enable state.
//!
//! Like `instance::`, every storage function takes the `instances/` folder as
//! an argument so unit tests can use temporary directories while the Tauri
//! commands pass the real one from `paths`.

pub mod packs;
pub mod screenshots;
pub mod servers;
pub mod worlds;

use std::path::{Path, PathBuf};

use crate::error::AppError;

/// Checks one file or folder name that came from the frontend before it is
/// joined into a path. Names must be simple (no slashes, `..`, reserved
/// Windows characters or control characters), which makes them safe to join.
pub(crate) fn validate_name(name: &str) -> Result<(), AppError> {
    let invalid = name.is_empty()
        || name.starts_with('.')
        || name.contains(['/', '\\', '<', '>', ':', '"', '|', '?', '*'])
        || name.contains("..")
        || name.chars().any(|c| c.is_control());
    if invalid {
        return Err(AppError::message(format!(
            "'{name}' is not a valid file or folder name"
        )));
    }
    Ok(())
}

/// Resolves a `/`-separated sub path (e.g. `minecraft/saves`) inside one
/// instance's folder. The id must be a real UUID and every component a simple
/// name, and the target must exist. An empty sub path is the instance folder.
pub(crate) fn resolve_instance_path(
    instances_dir: &Path,
    id: &str,
    sub_path: &str,
) -> Result<PathBuf, AppError> {
    crate::instance::validate_id(id)?;
    let mut path = crate::instance::instance_dir(instances_dir, id);
    for component in sub_path
        .split('/')
        .filter(|component| !component.is_empty())
    {
        validate_name(component)?;
        path = path.join(component);
    }
    if !path.exists() {
        return Err(AppError::message(format!(
            "'{sub_path}' does not exist in this instance"
        )));
    }
    Ok(path)
}

/// Total size of a directory's files, in bytes (recursively). Files that
/// vanish while walking are counted as 0 instead of failing the listing.
pub(crate) async fn dir_size(dir: &Path) -> u64 {
    let mut total = 0u64;
    let Ok(mut entries) = tokio::fs::read_dir(dir).await else {
        return 0;
    };
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        if entry.file_type().await.map(|t| t.is_dir()).unwrap_or(false) {
            // `Box::pin` keeps the recursive future on the heap so its size
            // stays finite (same trick as the instance folder copy).
            total += Box::pin(dir_size(&path)).await;
        } else if let Ok(metadata) = entry.metadata().await {
            total += metadata.len();
        }
    }
    total
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn simple_names_are_accepted() {
        for name in ["New World", "saves", "screenshot_1.png", "a.b.c"] {
            validate_name(name).expect("a simple name is accepted");
        }
    }

    #[test]
    fn path_shaped_names_are_rejected() {
        for name in ["", "..", "../evil", "a/b", "a\\b", "C:", "x\n", ".hidden"] {
            assert!(validate_name(name).is_err(), "'{name}' should be rejected");
        }
    }

    #[tokio::test]
    async fn resolve_instance_path_builds_and_checks() {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");

        // An existing folder inside the instance resolves.
        let minecraft = resolve_instance_path(&instances, &instance.id, "minecraft")
            .expect("minecraft folder should resolve");
        assert_eq!(
            minecraft,
            crate::instance::minecraft_dir(&instances, &instance.id)
        );

        // A missing or path-shaped target is refused.
        assert!(resolve_instance_path(&instances, &instance.id, "minecraft/nope").is_err());
        assert!(resolve_instance_path(&instances, &instance.id, "minecraft/../evil").is_err());
        // A non-UUID id is refused.
        assert!(resolve_instance_path(&instances, "../evil", "minecraft").is_err());
    }
}
