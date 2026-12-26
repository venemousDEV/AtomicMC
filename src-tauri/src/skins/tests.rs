use super::*;
use std::fs;
use std::path::PathBuf;

use tempfile::{TempDir, tempdir};

/// Builds the smallest PNG-looking header the tests need: the 8-byte
/// signature, an IHDR chunk header, the width and height, and a few trailing
/// bytes so the array is at least 24 bytes long.
fn fake_png(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = Vec::new();
    bytes.extend_from_slice(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]);
    bytes.extend_from_slice(&13u32.to_be_bytes());
    bytes.extend_from_slice(b"IHDR");
    bytes.extend_from_slice(&width.to_be_bytes());
    bytes.extend_from_slice(&height.to_be_bytes());
    // Bit depth, colour type, compression, filter, interlace + fake CRC.
    bytes.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    bytes
}

fn write_source(temp: &TempDir, name: &str, bytes: &[u8]) -> PathBuf {
    let path = temp.path().join(name);
    fs::write(&path, bytes).unwrap();
    path
}

fn library(temp: &TempDir) -> PathBuf {
    temp.path().join("skins")
}

#[test]
fn png_dimensions_reads_64x64_and_64x32() {
    assert_eq!(png_dimensions(&fake_png(64, 64)).unwrap(), (64, 64));
    assert_eq!(png_dimensions(&fake_png(64, 32)).unwrap(), (64, 32));
}

#[test]
fn png_dimensions_rejects_non_png_bytes() {
    assert!(png_dimensions(b"not a png at all").is_err());
    assert!(png_dimensions(&[]).is_err());
    let mut wrong_signature = fake_png(64, 64);
    wrong_signature[1] = b'X';
    assert!(png_dimensions(&wrong_signature).is_err());
    // Long enough to have dimensions, but cut off before byte 24.
    assert!(png_dimensions(&fake_png(64, 64)[..20]).is_err());
}

#[tokio::test]
async fn import_rejects_128x128_with_the_plain_message() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let source = write_source(&temp, "big.png", &fake_png(128, 128));

    let err = import(&dir, &source, "Big", SkinModel::Classic).await.unwrap_err();
    assert_eq!(err.to_string(), "Skins must be PNG files of 64x64 or 64x32 pixels");

    // Other sizes that are not one of the two skin layouts are rejected too.
    let odd = write_source(&temp, "odd.png", &fake_png(64, 33));
    let err = import(&dir, &odd, "Odd", SkinModel::Classic).await.unwrap_err();
    assert_eq!(err.to_string(), "Skins must be PNG files of 64x64 or 64x32 pixels");

    // A non-PNG file gets the other plain message.
    let text = write_source(&temp, "text.png", b"hello, I am not a png");
    let err = import(&dir, &text, "Text", SkinModel::Classic).await.unwrap_err();
    assert_eq!(err.to_string(), "That file is not a PNG image");
}

#[tokio::test]
async fn import_rejects_a_file_over_one_mib() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let mut bytes = fake_png(64, 64);
    bytes.resize(1024 * 1024 + 1, 0);
    let source = write_source(&temp, "huge.png", &bytes);

    let err = import(&dir, &source, "Huge", SkinModel::Classic).await.unwrap_err();
    assert_eq!(err.to_string(), "That file is too large to be a skin");
    assert!(!dir.join("skins.json").exists());
}

#[tokio::test]
async fn import_rejects_an_empty_or_too_long_name() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let source = write_source(&temp, "skin.png", &fake_png(64, 64));

    assert!(import(&dir, &source, "", SkinModel::Classic).await.is_err());
    assert!(import(&dir, &source, "    ", SkinModel::Classic).await.is_err());
    let too_long = "a".repeat(33);
    assert!(import(&dir, &source, &too_long, SkinModel::Classic).await.is_err());

    // The limit itself (32 characters) is accepted, and names are trimmed.
    let longest = "b".repeat(32);
    let entry = import(&dir, &source, &longest, SkinModel::Classic).await.unwrap();
    assert_eq!(entry.name, longest);
    let padded = import(&dir, &source, "  My Skin  ", SkinModel::Slim).await.unwrap();
    assert_eq!(padded.name, "My Skin");
    assert_eq!(list(&dir).await.unwrap().len(), 2);
}

#[tokio::test]
async fn import_copies_the_file_and_writes_the_index() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let bytes = fake_png(64, 64);
    let source = write_source(&temp, "source.png", &bytes);

    let entry = import(&dir, &source, "  Steve  ", SkinModel::Slim).await.unwrap();

    assert!(uuid::Uuid::parse_str(&entry.id).is_ok());
    assert_eq!(entry.name, "Steve");
    assert_eq!(entry.model, SkinModel::Slim);
    assert!(entry.added_ms > 0);

    let stored = dir.join(format!("{}.png", entry.id));
    assert_eq!(fs::read(&stored).unwrap(), bytes);
    // Copy, not move: the source file is still there.
    assert!(source.exists());

    let index_text = fs::read_to_string(dir.join("skins.json")).unwrap();
    let index: Vec<SkinEntry> = serde_json::from_str(&index_text).unwrap();
    assert_eq!(index, vec![entry.clone()]);

    // Changing the source later does not change the stored copy.
    fs::write(&source, fake_png(64, 32)).unwrap();
    assert_eq!(read_png(&dir, &entry.id).await.unwrap(), bytes);
}

#[tokio::test]
async fn list_is_newest_first() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let source64 = write_source(&temp, "a.png", &fake_png(64, 64));
    let source32 = write_source(&temp, "b.png", &fake_png(64, 32));

    let first = import(&dir, &source64, "First", SkinModel::Classic).await.unwrap();
    let second = import(&dir, &source32, "Second", SkinModel::Slim).await.unwrap();
    let third = import(&dir, &source64, "Third", SkinModel::Classic).await.unwrap();

    let all = list(&dir).await.unwrap();
    let names: Vec<&str> = all.iter().map(|e| e.name.as_str()).collect();
    assert_eq!(names, vec!["Third", "Second", "First"]);
    let ids: Vec<&str> = all.iter().map(|e| e.id.as_str()).collect();
    assert_eq!(ids, vec![third.id.as_str(), second.id.as_str(), first.id.as_str()]);
    assert!(all[0].added_ms >= all[1].added_ms);
    assert!(all[1].added_ms >= all[2].added_ms);
}

#[tokio::test]
async fn rename_and_set_model_update_the_entry() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let source = write_source(&temp, "a.png", &fake_png(64, 64));
    let first = import(&dir, &source, "First", SkinModel::Classic).await.unwrap();
    let second = import(&dir, &source, "Second", SkinModel::Classic).await.unwrap();

    let renamed = rename(&dir, &first.id, "  New Name ").await.unwrap();
    assert_eq!(renamed.id, first.id);
    assert_eq!(renamed.name, "New Name");
    assert_eq!(renamed.added_ms, first.added_ms);
    assert_eq!(renamed.model, SkinModel::Classic);

    let changed = set_model(&dir, &first.id, SkinModel::Slim).await.unwrap();
    assert_eq!(changed.model, SkinModel::Slim);
    assert_eq!(changed.name, "New Name");

    // Bad names are rejected and leave the entry alone.
    assert!(rename(&dir, &first.id, "").await.is_err());
    assert!(rename(&dir, &first.id, &"x".repeat(33)).await.is_err());

    // Both changes are saved in the index.
    let all = list(&dir).await.unwrap();
    assert_eq!(all.len(), 2);
    let one = all.iter().find(|e| e.id == first.id).unwrap();
    let two = all.iter().find(|e| e.id == second.id).unwrap();
    assert_eq!(one.name, "New Name");
    assert_eq!(one.model, SkinModel::Slim);
    assert_eq!(two.name, "Second");
    assert_eq!(two.model, SkinModel::Classic);
}

#[tokio::test]
async fn delete_removes_the_file_and_the_entry() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let source = write_source(&temp, "a.png", &fake_png(64, 64));
    let first = import(&dir, &source, "First", SkinModel::Classic).await.unwrap();
    let second = import(&dir, &source, "Second", SkinModel::Classic).await.unwrap();

    delete(&dir, &first.id).await.unwrap();

    assert!(!dir.join(format!("{}.png", first.id)).exists());
    assert!(dir.join(format!("{}.png", second.id)).exists());
    let all = list(&dir).await.unwrap();
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].id, second.id);
    // The source file outside the library is untouched.
    assert!(source.exists());
}

#[tokio::test]
async fn read_png_returns_the_stored_bytes() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let bytes = fake_png(64, 32);
    let source = write_source(&temp, "a.png", &bytes);
    let entry = import(&dir, &source, "Skin", SkinModel::Slim).await.unwrap();

    assert_eq!(read_png(&dir, &entry.id).await.unwrap(), bytes);
}

#[tokio::test]
async fn unknown_id_is_a_plain_error() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let source = write_source(&temp, "a.png", &fake_png(64, 64));
    let kept = import(&dir, &source, "Kept", SkinModel::Classic).await.unwrap();
    let missing = uuid::Uuid::new_v4().to_string();

    for result in [
        rename(&dir, &missing, "Nope").await.err(),
        set_model(&dir, &missing, SkinModel::Slim).await.err(),
        delete(&dir, &missing).await.err(),
        read_png(&dir, &missing).await.err(),
    ] {
        let err = result.expect("an unknown id must be an error");
        let text = err.to_string();
        assert!(text.contains("not found"), "error should be plain: {text}");
        assert!(!text.contains("File system error"), "error should be plain: {text}");
    }

    // Odd ids are rejected as unknown instead of reaching the filesystem.
    assert!(read_png(&dir, "../skins.json").await.is_err());
    assert!(delete(&dir, "..").await.is_err());

    // The real skin is still intact.
    let all = list(&dir).await.unwrap();
    assert_eq!(all, vec![kept]);
}

#[tokio::test]
async fn a_missing_index_means_an_empty_library() {
    let temp = tempdir().unwrap();

    // A folder that does not exist yet.
    let missing_dir = temp.path().join("not-there");
    assert!(list(&missing_dir).await.unwrap().is_empty());

    // A folder that exists but has no index file yet.
    let empty_dir = temp.path().join("empty");
    fs::create_dir_all(&empty_dir).unwrap();
    assert!(list(&empty_dir).await.unwrap().is_empty());
}

#[tokio::test]
async fn a_broken_index_is_an_error_that_keeps_the_pngs() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let bytes = fake_png(64, 64);
    let source = write_source(&temp, "a.png", &bytes);
    let entry = import(&dir, &source, "Kept", SkinModel::Classic).await.unwrap();
    let stored = dir.join(format!("{}.png", entry.id));

    fs::write(dir.join("skins.json"), b"{ this is not valid json").unwrap();

    assert!(list(&dir).await.is_err());
    assert!(rename(&dir, &entry.id, "New").await.is_err());
    assert!(set_model(&dir, &entry.id, SkinModel::Slim).await.is_err());
    assert!(delete(&dir, &entry.id).await.is_err());
    // Importing must not overwrite the broken index or drop existing skins.
    assert!(import(&dir, &source, "Another", SkinModel::Classic).await.is_err());

    // The PNG must never have been deleted or changed behind the owner's back.
    assert!(stored.exists());
    assert_eq!(fs::read(&stored).unwrap(), bytes);
    let index_text = fs::read_to_string(dir.join("skins.json")).unwrap();
    assert_eq!(index_text, "{ this is not valid json");
}

#[tokio::test]
async fn get_returns_one_entry_and_plain_errors_for_unknown_ids() {
    let temp = tempdir().unwrap();
    let dir = library(&temp);
    let source = write_source(&temp, "a.png", &fake_png(64, 64));
    let entry = import(&dir, &source, "Hero", SkinModel::Slim).await.unwrap();

    let found = get(&dir, &entry.id).await.unwrap();
    assert_eq!(found, entry);
    assert_eq!(found.model, SkinModel::Slim);

    assert!(get(&dir, "missing-id").await.is_err());
    assert!(get(&dir, "../escape").await.is_err());
}
