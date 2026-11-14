//! Instance icons.
//!
//! `instance.icon` holds one of three things:
//!
//! - `""` — no icon chosen, the frontend shows its default picture;
//! - a **built-in key** (e.g. `"grass"`) — the frontend draws that icon
//!   itself, nothing is stored here;
//! - `"custom"` — the user uploaded an image, which lives next to
//!   `instance.json` as `icon.png` / `icon.jpg` / ... (exactly one file).
//!
//! Like the rest of `instance::`, the functions take the `instances/` folder
//! as an argument so tests can use temporary directories.

use std::path::Path;

use tokio::fs;

use crate::error::AppError;

use super::{get, instance_dir, update, validate_id};

/// File name stem of the custom icon inside the instance folder.
const CUSTOM_ICON_STEM: &str = "icon";
/// Image formats a custom icon may use.
const CUSTOM_ICON_EXTS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp"];
/// Custom icons are thumbnails; anything past 2 MB is unreasonable.
const MAX_ICON_BYTES: u64 = 2 * 1024 * 1024;

/// The value stored in `instance.icon` for an uploaded image.
pub const CUSTOM: &str = "custom";

/// Copies a picked image file into the instance folder and marks the
/// instance to use it as its icon. Any previous custom icon is removed.
pub async fn set_custom(
    instances_dir: &Path,
    id: &str,
    source: &Path,
) -> Result<super::Instance, AppError> {
    validate_id(id)?;

    // Only known image extensions are accepted (checked by ending, not
    // content — a wrongly-named file just shows as a broken thumbnail).
    let ext = source
        .extension()
        .map(|extension| extension.to_string_lossy().to_lowercase())
        .filter(|extension| CUSTOM_ICON_EXTS.contains(&extension.as_str()))
        .ok_or_else(|| {
            AppError::message(format!(
                "'{}' is not a supported image (use png, jpg, gif or webp)",
                source.display()
            ))
        })?;

    let metadata = fs::metadata(source)
        .await
        .map_err(|_| AppError::message(format!("Could not read '{}'", source.display())))?;
    if !metadata.is_file() {
        return Err(AppError::message("Please pick an image file"));
    }
    if metadata.len() > MAX_ICON_BYTES {
        return Err(AppError::message(
            "The image is too large (the limit is 2 MB)",
        ));
    }

    let dir = instance_dir(instances_dir, id);
    // Exactly one custom icon file may exist: delete the old one first when
    // it had a different extension (icon.png -> icon.jpg).
    for other in CUSTOM_ICON_EXTS {
        if *other != ext {
            let old = dir.join(format!("{CUSTOM_ICON_STEM}.{other}"));
            // The old icon may simply not exist; only a real failure is
            // worth a log line.
            if let Err(error) = fs::remove_file(&old).await
                && error.kind() != std::io::ErrorKind::NotFound
            {
                tracing::warn!("could not remove the old icon {}: {error}", old.display());
            }
        }
    }
    fs::create_dir_all(&dir).await?;
    fs::copy(source, dir.join(format!("{CUSTOM_ICON_STEM}.{ext}"))).await?;

    let mut instance = get(instances_dir, id).await?;
    instance.icon = CUSTOM.to_string();
    update(instances_dir, &instance).await
}

/// Returns the custom icon as a `data:` URL the frontend can show in an
/// `<img>`, or `None` when the instance does not use a custom icon (or its
/// file is missing).
pub async fn read(instances_dir: &Path, id: &str) -> Result<Option<String>, AppError> {
    let instance = get(instances_dir, id).await?;
    if instance.icon != CUSTOM {
        return Ok(None);
    }
    for ext in CUSTOM_ICON_EXTS {
        if let Ok(bytes) =
            fs::read(instance_dir(instances_dir, id).join(format!("{CUSTOM_ICON_STEM}.{ext}")))
                .await
        {
            let mime = match *ext {
                "png" => "image/png",
                "jpg" | "jpeg" => "image/jpeg",
                "gif" => "image/gif",
                _ => "image/webp",
            };
            use base64::Engine as _;
            let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
            return Ok(Some(format!("data:{mime};base64,{encoded}")));
        }
    }
    // `icon` says "custom" but no icon file exists (e.g. hand-edited json):
    // treat it as "no icon" instead of failing the whole listing.
    tracing::warn!("instance {id} has no custom icon file although instance.json says 'custom'");
    Ok(None)
}

/// Removes the custom icon (if any) and resets the instance to the default.
pub async fn clear(instances_dir: &Path, id: &str) -> Result<super::Instance, AppError> {
    validate_id(id)?;
    for ext in CUSTOM_ICON_EXTS {
        let old = instance_dir(instances_dir, id).join(format!("{CUSTOM_ICON_STEM}.{ext}"));
        // The file may simply not exist; only a real failure is worth a
        // log line.
        if let Err(error) = fs::remove_file(&old).await
            && error.kind() != std::io::ErrorKind::NotFound
        {
            tracing::warn!("could not remove the icon {}: {error}", old.display());
        }
    }
    let mut instance = get(instances_dir, id).await?;
    instance.icon = String::new();
    update(instances_dir, &instance).await
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Creates an empty temporary `instances/` folder for one test.
    async fn temp_instances_dir() -> (tempfile::TempDir, std::path::PathBuf) {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let dir = temp.path().join("instances");
        tokio::fs::create_dir_all(&dir)
            .await
            .expect("instances dir should be created");
        (temp, dir)
    }

    #[tokio::test]
    async fn custom_icon_is_copied_and_served_as_data_url() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = super::super::create(&dir, "Pictured", "1.21.4", None, None)
            .await
            .expect("instance should be created");

        // A little "image" the user picked.
        let source = _temp.path().join("my picture.png");
        tokio::fs::write(&source, b"png-bytes")
            .await
            .expect("source should be written");

        let updated = set_custom(&dir, &instance.id, &source)
            .await
            .expect("set_custom should succeed");
        assert_eq!(updated.icon, CUSTOM);

        // The copy exists inside the instance folder...
        let stored = instance_dir(&dir, &instance.id).join("icon.png");
        assert_eq!(
            tokio::fs::read(&stored).await.expect("icon.png exists"),
            b"png-bytes".to_vec()
        );
        // ...and `read` serves it back as a data URL.
        let url = read(&dir, &instance.id)
            .await
            .expect("read should succeed")
            .expect("custom icon should be found");
        assert_eq!(url, "data:image/png;base64,cG5nLWJ5dGVz");
    }

    #[tokio::test]
    async fn custom_icon_replaces_a_previous_one() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = super::super::create(&dir, "Swapped", "1.21.4", None, None)
            .await
            .expect("instance should be created");

        let png = _temp.path().join("a.png");
        tokio::fs::write(&png, b"png").await.expect("png written");
        let jpg = _temp.path().join("b.jpg");
        tokio::fs::write(&jpg, b"jpg").await.expect("jpg written");

        set_custom(&dir, &instance.id, &png).await.expect("png ok");
        set_custom(&dir, &instance.id, &jpg).await.expect("jpg ok");

        // Only the newest custom icon file remains.
        let instance_dir = instance_dir(&dir, &instance.id);
        assert!(instance_dir.join("icon.jpg").is_file());
        assert!(!instance_dir.join("icon.png").exists());
    }

    #[tokio::test]
    async fn unsupported_or_too_large_images_are_refused() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = super::super::create(&dir, "Strict", "1.21.4", None, None)
            .await
            .expect("instance should be created");

        // A text file with an image extension is fine for the extension
        // check, but a text extension is refused.
        let txt = _temp.path().join("notes.txt");
        tokio::fs::write(&txt, b"hello").await.expect("txt written");
        assert!(set_custom(&dir, &instance.id, &txt).await.is_err());

        // A file over the 2 MB limit is refused and nothing is stored.
        let big = _temp.path().join("big.png");
        tokio::fs::write(&big, vec![0u8; 3 * 1024 * 1024])
            .await
            .expect("big file written");
        assert!(set_custom(&dir, &instance.id, &big).await.is_err());
        assert!(
            !instance_dir(&dir, &instance.id).join("icon.png").exists(),
            "the refused file must not be copied"
        );
    }

    #[tokio::test]
    async fn clear_removes_the_file_and_resets_the_field() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = super::super::create(&dir, "Cleared", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        let source = _temp.path().join("pic.png");
        tokio::fs::write(&source, b"png")
            .await
            .expect("png written");
        set_custom(&dir, &instance.id, &source).await.expect("ok");

        let cleared = clear(&dir, &instance.id)
            .await
            .expect("clear should succeed");
        assert_eq!(cleared.icon, "");
        assert!(!instance_dir(&dir, &instance.id).join("icon.png").exists());

        // Clearing again (no icon at all) is not an error.
        let again = clear(&dir, &instance.id)
            .await
            .expect("second clear is fine");
        assert_eq!(again.icon, "");
    }

    #[tokio::test]
    async fn read_returns_none_for_non_custom_icons() {
        let (_temp, dir) = temp_instances_dir().await;
        let instance = super::super::create(&dir, "Plain", "1.21.4", None, None)
            .await
            .expect("instance should be created");

        // No icon at all...
        assert_eq!(read(&dir, &instance.id).await.expect("ok"), None);

        // ...and a built-in key instead of a custom image.
        let mut built_in = instance.clone();
        built_in.icon = "grass".to_string();
        super::super::update(&dir, &built_in).await.expect("ok");
        assert_eq!(read(&dir, &instance.id).await.expect("ok"), None);
    }
}
