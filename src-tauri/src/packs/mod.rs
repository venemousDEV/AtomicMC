//! Modpack and instance import/export.
//!
//! Three archive formats are understood on import:
//!
//! - **Modrinth `.mrpack`** — `modrinth.index.json` plus an `overrides/`
//!   folder. The index lists every file to download (with hashes and URLs);
//!   overrides carry everything else (configs, `options.txt`, ...).
//! - **Prism/MultiMC instance zip** — `mmc-pack.json` + `instance.cfg` +
//!   the whole game directory under `minecraft/` (Prism) or `.minecraft/`
//!   (MultiMC). Nothing is downloaded: the zip *is* the game folder.
//! - **AtomicMC export zip** — this launcher's own export format
//!   (`instance.json` + the game directory under `minecraft/`), so an
//!   exported instance can be imported again.
//!
//! Two formats are written on export:
//!
//! - a plain zip (the AtomicMC format above), and
//! - a Modrinth `.mrpack`, where every installed mod/resource pack/shader
//!   is matched against Modrinth by its SHA-1 so other launchers can
//!   download the file from Modrinth's CDN; files Modrinth does not know go
//!   into the pack's `overrides/` folder.
//!
//! The actual import/export work lives in [`import`] and [`export`]; the
//! format structs and parsers live in [`models`].

pub mod export;
pub mod import;
pub mod models;

pub use export::{export_mrpack, export_zip};
pub use import::{PackKind, import};

/// Progress stage used while a pack's own files (mods and overrides) are
/// being fetched — emitted as "install-progress" like the install stages.
pub const PACK_FILES_STAGE: &str = "pack-files";

/// Progress stage used while hashing and writing an export.
pub const EXPORT_STAGE: &str = "export";

use std::path::PathBuf;

/// Turns a zip entry name or pack file path into a safe *relative* path,
/// or `None` when it is unsafe to write. Rejects absolute paths, `..`,
/// backslashes and characters Windows does not allow in file names, so a
/// malicious pack cannot write outside the instance's game directory.
pub(crate) fn safe_rel_path(name: &str) -> Option<PathBuf> {
    if name.is_empty() || name.starts_with('/') || name.contains('\\') {
        return None;
    }
    // Windows reserves these characters in file names (':' alone would be
    // read as an alternate data stream, so it is blocked too).
    const INVALID_CHARS: &[char] = &[':', '<', '>', '"', '|', '?', '*'];
    let mut path = PathBuf::new();
    for part in name.split('/') {
        match part {
            // Skip empty segments (double slashes) and "this folder" dots.
            "" | "." => continue,
            // Climbing out of the game directory is never allowed.
            ".." => return None,
            part => {
                if part.chars().any(|c| INVALID_CHARS.contains(&c)) {
                    return None;
                }
                path.push(part);
            }
        }
    }
    if path.as_os_str().is_empty() {
        None
    } else {
        Some(path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normal_paths_are_kept() {
        assert_eq!(
            safe_rel_path("mods/fabric-api.jar").map(|path| path.to_string_lossy().into_owned()),
            Some("mods\\fabric-api.jar".to_string())
        );
        // Empty segments and "." are harmless noise.
        assert_eq!(
            safe_rel_path("a//b/./c.txt").map(|path| path.to_string_lossy().into_owned()),
            Some("a\\b\\c.txt".to_string())
        );
    }

    #[test]
    fn unsafe_paths_are_refused() {
        // Escapes, absolute paths, backslashes and Windows-invalid chars.
        for evil in [
            "../evil.jar",
            "mods/../../evil.jar",
            "/absolute/path.jar",
            "mods\\fabric.jar",
            "C:/evil.jar",
            "config/a:b.txt",
        ] {
            assert!(safe_rel_path(evil).is_none(), "'{evil}' must be refused");
        }
        // Empty input has nothing to write.
        assert!(safe_rel_path("").is_none());
        assert!(safe_rel_path("///").is_none());
    }
}
