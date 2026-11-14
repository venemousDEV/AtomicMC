//! Screenshots of one instance: the game saves them into
//! `minecraft/screenshots/` as .png/.jpg files.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::Serialize;
use tokio::fs;

use crate::error::AppError;
use crate::extras::validate_name;
use crate::instance;

/// One screenshot found in the instance's screenshots folder.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Screenshot {
    /// File name (e.g. "2026-11-14_10.30.00.png").
    pub name: String,
    /// File size, in bytes.
    pub size: u64,
    /// Modification time, ms since the Unix epoch (0 when unknown).
    pub modified: i64,
}

/// The screenshots folder of one instance.
fn screenshots_dir(instances_dir: &Path, id: &str) -> PathBuf {
    instance::minecraft_dir(instances_dir, id).join("screenshots")
}

/// Is the name an image the gallery can show?
fn is_image(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.ends_with(".png") || lower.ends_with(".jpg") || lower.ends_with(".jpeg")
}

/// Modification time as ms since the Unix epoch (0 when unknown).
fn modified_millis(metadata: &std::fs::Metadata) -> i64 {
    metadata
        .modified()
        .ok()
        .and_then(|time| {
            time.duration_since(SystemTime::UNIX_EPOCH)
                .ok()
                .map(|d| d.as_millis() as i64)
        })
        .unwrap_or(0)
}

/// Lists the instance's screenshots (images only), newest first. A missing
/// folder simply means an empty list.
pub async fn list(instances_dir: &Path, id: &str) -> Result<Vec<Screenshot>, AppError> {
    instance::validate_id(id)?;
    let dir = screenshots_dir(instances_dir, id);
    let mut shots = Vec::new();
    let Ok(mut entries) = fs::read_dir(&dir).await else {
        return Ok(shots);
    };
    while let Some(entry) = entries.next_entry().await? {
        let metadata = fs::metadata(entry.path()).await?;
        if !metadata.is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if !is_image(&name) {
            continue;
        }
        shots.push(Screenshot {
            name,
            size: metadata.len(),
            modified: modified_millis(&metadata),
        });
    }
    // Newest first. Screenshots taken in the same millisecond have the same
    // time, so the name decides their order — that keeps the list stable
    // instead of depending on the order the folder was read in.
    shots.sort_by(|a, b| {
        b.modified
            .cmp(&a.modified)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(shots)
}

/// Returns one screenshot as a `data:` URL the frontend can show in an
/// `<img>`. Base64 inflates the size by about a third, which is fine for a
/// gallery of a few pictures.
pub async fn read(instances_dir: &Path, id: &str, name: &str) -> Result<String, AppError> {
    instance::validate_id(id)?;
    validate_name(name)?;
    if !is_image(name) {
        return Err(AppError::message(format!(
            "'{name}' is not a supported screenshot format (png/jpg)"
        )));
    }
    let bytes = fs::read(screenshots_dir(instances_dir, id).join(name))
        .await
        .map_err(|_| AppError::message("That screenshot does not exist"))?;
    let mime = if name.to_lowercase().ends_with(".png") {
        "image/png"
    } else {
        "image/jpeg"
    };
    use base64::Engine as _;
    let encoded = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:{mime};base64,{encoded}"))
}

/// Deletes one screenshot for good.
pub async fn delete(instances_dir: &Path, id: &str, name: &str) -> Result<(), AppError> {
    instance::validate_id(id)?;
    validate_name(name)?;
    if !is_image(name) {
        return Err(AppError::message(format!(
            "'{name}' is not a supported screenshot format (png/jpg)"
        )));
    }
    let path = screenshots_dir(instances_dir, id).join(name);
    // The async file system is used here so the check cannot block the UI.
    let is_file = fs::metadata(&path)
        .await
        .map(|metadata| metadata.is_file())
        .unwrap_or(false);
    if !is_file {
        return Err(AppError::message("That screenshot does not exist"));
    }
    fs::remove_file(path).await?;
    tracing::info!("Deleted screenshot '{name}'");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Creates an instance and two fake screenshots for one test.
    async fn temp_instance_with_shots() -> (tempfile::TempDir, PathBuf, String) {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        let dir = screenshots_dir(&instances, &instance.id);
        fs::create_dir_all(&dir).await.unwrap();
        fs::write(dir.join("first.png"), [1u8, 2, 3]).await.unwrap();
        fs::write(dir.join("second.jpg"), [4u8, 5, 6])
            .await
            .unwrap();
        (temp, instances, instance.id)
    }

    #[tokio::test]
    async fn list_finds_images_only() {
        let (_temp, instances, id) = temp_instance_with_shots().await;
        // A text file and a subfolder are not screenshots.
        fs::write(screenshots_dir(&instances, &id).join("notes.txt"), "x")
            .await
            .unwrap();
        fs::create_dir_all(screenshots_dir(&instances, &id).join("subdir"))
            .await
            .unwrap();

        let shots = list(&instances, &id).await.expect("list should succeed");
        let names: Vec<&str> = shots.iter().map(|s| s.name.as_str()).collect();
        // Only the two images are listed (the text file and the folder are not).
        assert_eq!(names.len(), 2);
        assert!(names.contains(&"first.png"));
        assert!(names.contains(&"second.jpg"));
        // The newest screenshot comes first. The two files are written within
        // the same millisecond most of the time, so the exact order depends
        // on the file system — only the order itself is checked here.
        assert!(
            shots
                .windows(2)
                .all(|pair| pair[0].modified >= pair[1].modified),
            "the screenshots must be sorted newest first"
        );
        assert_eq!(shots[0].size, 3);
    }

    #[tokio::test]
    async fn read_returns_a_data_url() {
        let (_temp, instances, id) = temp_instance_with_shots().await;
        let url = read(&instances, &id, "first.png")
            .await
            .expect("read should succeed");
        assert_eq!(url, "data:image/png;base64,AQID");
        let url = read(&instances, &id, "second.jpg")
            .await
            .expect("read should succeed");
        assert_eq!(url, "data:image/jpeg;base64,BAUG");
    }

    #[tokio::test]
    async fn read_rejects_bad_names() {
        let (_temp, instances, id) = temp_instance_with_shots().await;
        assert!(read(&instances, &id, "notes.txt").await.is_err());
        assert!(read(&instances, &id, "../instance.json").await.is_err());
        assert!(read(&instances, &id, "missing.png").await.is_err());
    }

    #[tokio::test]
    async fn delete_removes_the_file() {
        let (_temp, instances, id) = temp_instance_with_shots().await;
        delete(&instances, &id, "first.png")
            .await
            .expect("delete should succeed");
        assert!(!screenshots_dir(&instances, &id).join("first.png").exists());
        assert!(delete(&instances, &id, "first.png").await.is_err());
    }
}
