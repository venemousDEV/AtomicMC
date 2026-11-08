//! The single error type used across the launcher.
//!
//! Every fallible operation (reading files, downloading, launching) returns
//! `Result<T, AppError>`. Tauri commands can return `AppError` directly, in
//! which case the frontend receives its message as a readable string.

/// All errors the launcher can produce, with a human-readable message.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    /// Something went wrong with the filesystem (create/read/write a file).
    #[error("File system error: {0}")]
    Io(std::io::Error),

    /// An HTTP request failed (downloading manifests, versions, ...).
    #[error("Network error: {0}")]
    Http(reqwest::Error),

    // `#[from]` auto-generates the From implementations listed at the bottom
    // of this file, so `?` works on `reqwest` and `serde_json` errors too.
    /// A response could not be parsed as JSON.
    #[error("Invalid JSON: {0}")]
    Json(#[from] serde_json::Error),

    /// Catch-all for errors that only need a message (bad input, etc.).
    #[error("{0}")]
    Message(String),
}

impl AppError {
    /// Creates an error from a plain message.
    pub fn message(text: impl Into<String>) -> Self {
        AppError::Message(text.into())
    }
}

// Turn `std::io::Error` into `AppError` automatically, so we can use `?`
// on file operations without writing `.map_err(...)` everywhere.
impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        AppError::Io(err)
    }
}

// Same for `reqwest::Error` (the JSON one comes from the `#[from]` above).
impl From<reqwest::Error> for AppError {
    fn from(err: reqwest::Error) -> Self {
        AppError::Http(err)
    }
}

// Tauri turns command errors into values the JS frontend receives. The
// simplest serializable shape is a plain string containing the message.
impl serde::Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn io_error_becomes_readable_message() {
        let err: AppError = std::io::Error::new(std::io::ErrorKind::NotFound, "no file").into();
        assert_eq!(err.to_string(), "File system error: no file");
    }

    #[test]
    fn message_error_keeps_text() {
        let err = AppError::message("bad username");
        assert_eq!(err.to_string(), "bad username");
    }
}
