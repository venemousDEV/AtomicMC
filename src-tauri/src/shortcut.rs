//! Desktop shortcuts that launch one instance without opening the launcher.
//!
//! A shortcut runs the current launcher executable with `--launch <id>`.
//! When the app starts with that flag it stays hidden, starts the game and
//! exits once the game ends. This module holds the pure argument/file-name
//! helpers and writes the Windows `.lnk` file with the `mslnk` crate.

use std::path::{Path, PathBuf};

use mslnk::ShellLink;

use crate::error::AppError;
use crate::instance::Instance;

/// Windows forbids these characters in file names.
const ILLEGAL_FILE_NAME_CHARS: &[char] = &['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
/// Longest shortcut file name we create, including the `.lnk` ending.
const MAX_FILE_NAME_CHARS: usize = 60;
/// Extension every Windows shortcut file has.
const SHORTCUT_EXTENSION: &str = ".lnk";
/// Fallback name when the instance name has no usable characters left.
const FALLBACK_NAME: &str = "Minecraft instance";

/// Returns the instance id from `--launch <id>` or `--launch=<id>`, when the
/// id is a valid UUID.
pub fn parse_launch_arg(args: &[String]) -> Option<String> {
    for (index, arg) in args.iter().enumerate() {
        let raw = if arg == "--launch" {
            args.get(index + 1)?
        } else if let Some(value) = arg.strip_prefix("--launch=") {
            value
        } else {
            continue;
        };
        return uuid::Uuid::parse_str(raw.trim())
            .ok()
            .map(|id| id.to_string());
    }
    None
}

/// Turns an instance name into a safe Windows shortcut file name ending in
/// `.lnk`.
pub fn shortcut_file_name(instance_name: &str) -> String {
    let cleaned: String = instance_name
        .chars()
        .filter(|character| !character.is_control() && !ILLEGAL_FILE_NAME_CHARS.contains(character))
        .collect();
    let trimmed =
        cleaned.trim_matches(|character: char| character == '.' || character.is_whitespace());
    let base_limit = MAX_FILE_NAME_CHARS - SHORTCUT_EXTENSION.len();
    let truncated: String = trimmed.chars().take(base_limit).collect();
    let base =
        truncated.trim_matches(|character: char| character == '.' || character.is_whitespace());
    let name = if base.is_empty() { FALLBACK_NAME } else { base };
    format!("{name}{SHORTCUT_EXTENSION}")
}

/// Creates a desktop shortcut for `instance` inside `folder`.
pub async fn create(instance: &Instance, folder: &Path) -> Result<PathBuf, AppError> {
    let id = instance.id.clone();
    let name = instance.name.clone();
    let folder = folder.to_path_buf();
    tokio::task::spawn_blocking(move || create_blocking(&id, &name, &folder))
        .await
        .map_err(|error| {
            AppError::message(format!("Could not create the desktop shortcut: {error}"))
        })?
}

/// Writes the `.lnk` file on a blocking thread (the shortcut library uses
/// plain synchronous file APIs).
fn create_blocking(id: &str, name: &str, folder: &Path) -> Result<PathBuf, AppError> {
    let target = std::env::current_exe()?;
    let path = folder.join(shortcut_file_name(name));

    let mut link = ShellLink::new(&target).map_err(shortcut_error)?;
    // The shortcut starts the launcher with this instance's id; the app then
    // stays hidden and launches the game directly.
    link.set_arguments(Some(format!("--launch {id}")));
    link.set_name(Some(name.to_string()));
    // Use the launcher's own icon (index 0 in the link header).
    link.set_icon_location(Some(target.to_string_lossy().into_owned()));
    link.create_lnk(&path).map_err(shortcut_error)?;
    tracing::info!("Created desktop shortcut {}", path.display());
    Ok(path)
}

/// Converts a shortcut-file write error into a readable launcher error.
fn shortcut_error(error: mslnk::MSLinkError) -> AppError {
    AppError::message(format!("Could not create the desktop shortcut: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_launch_arg_accepts_both_forms() {
        let id = "b50ad385-829d-3141-a216-7e7d7539ba7f";
        let spaced = vec!["--launch".to_string(), id.to_string()];
        assert_eq!(parse_launch_arg(&spaced).as_deref(), Some(id));

        let joined = vec![format!("--launch={id}")];
        assert_eq!(parse_launch_arg(&joined).as_deref(), Some(id));

        let with_exe = vec![
            "atomicmc.exe".to_string(),
            "--launch".to_string(),
            id.to_string(),
        ];
        assert_eq!(parse_launch_arg(&with_exe).as_deref(), Some(id));
    }

    #[test]
    fn parse_launch_arg_rejects_a_non_uuid() {
        assert_eq!(
            parse_launch_arg(&["--launch".to_string(), "not-a-uuid".to_string()]),
            None
        );
        assert_eq!(parse_launch_arg(&["--launch=not-a-uuid".to_string()]), None);
        assert_eq!(parse_launch_arg(&["--launch".to_string()]), None);
        assert_eq!(parse_launch_arg(&["--launch=".to_string()]), None);
    }

    #[test]
    fn parse_launch_arg_returns_none_without_the_flag() {
        assert_eq!(parse_launch_arg(&[]), None);
        assert_eq!(
            parse_launch_arg(&[
                "atomicmc.exe".to_string(),
                "--version".to_string(),
                "b50ad385-829d-3141-a216-7e7d7539ba7f".to_string(),
            ]),
            None
        );
    }

    #[test]
    fn shortcut_file_name_strips_illegal_characters() {
        assert_eq!(
            shortcut_file_name(r#"  My: best<game>? "Test"/\|*.  "#),
            "My bestgame Test.lnk"
        );
        assert_eq!(shortcut_file_name("...My Instance. . "), "My Instance.lnk");

        let long = "a".repeat(100);
        let file = shortcut_file_name(&long);
        assert!(file.ends_with(".lnk"));
        assert!(file.chars().count() <= 60);
    }

    #[test]
    fn shortcut_file_name_falls_back_when_empty() {
        assert_eq!(shortcut_file_name(""), "Minecraft instance.lnk");
        assert_eq!(shortcut_file_name("  :*?.  "), "Minecraft instance.lnk");
        assert_eq!(shortcut_file_name("..."), "Minecraft instance.lnk");
    }
}
