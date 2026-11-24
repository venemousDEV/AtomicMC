//! Parallel download engine with SHA-1 verification and progress reporting.
//!
//! The engine takes a list of [`DownloadJob`]s (url, destination, optional
//! expected SHA-1 and size) and runs them with [`download`]:
//!
//! - files download several at a time (`DownloadOptions::parallel`, default 8);
//! - every file is retried up to `max_retries` times (default 3) with growing
//!   delays between attempts (250 ms, 500 ms, 1 s, ...);
//! - data is streamed into a `<name>.part` file first and only renamed over
//!   the real destination once every check passed, so a failed download never
//!   leaves a half-written file behind;
//! - files that already exist on disk with the right SHA-1 are skipped;
//! - bytes and files finished are reported through one callback, and a
//!   [`CancelToken`] cleanly stops everything between network chunks.
//!
//! This module knows nothing about launcher data folders — callers pass
//! absolute destination paths, which keeps it reusable (libraries, assets,
//! runtimes, later maybe mods).

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use sha1::{Digest, Sha1};
use sha2::Sha512;
use tokio::io::AsyncWriteExt;
use tokio::sync::Semaphore;

use crate::error::AppError;

/// Default number of files downloaded at the same time.
const DEFAULT_PARALLEL: usize = 8;
/// Default amount of times one failed file download is retried.
const DEFAULT_MAX_RETRIES: u32 = 3;
/// Wait time before the first retry; doubles with every further attempt.
const FIRST_BACKOFF_MS: u64 = 250;
/// Minimum time between progress callbacks. The final snapshot is always sent.
const PROGRESS_INTERVAL: Duration = Duration::from_millis(100);

/// One file to download: from `url` into `destination` (an absolute file
/// path). `sha1` (hex, case-insensitive) and `size` are optional checks —
/// a file already on disk is only skipped when the checks pass.
#[derive(Debug, Clone, PartialEq)]
pub struct DownloadJob {
    /// Where the file comes from.
    pub url: String,
    /// Absolute path the finished file should end up at.
    pub destination: PathBuf,
    /// Expected SHA-1, lowercase hex; `None` disables SHA-1 checking.
    pub sha1: Option<String>,
    /// Expected SHA-512, lowercase hex; used when no SHA-1 is given
    /// (Modrinth reports both hashes for its files, sha1 first).
    pub sha512: Option<String>,
    /// Expected size in bytes; `None` disables the size check.
    pub size: Option<u64>,
}

/// Tuning knobs for one `download` run (`parallel: 8`, `max_retries: 3`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DownloadOptions {
    /// Maximum number of files downloading at the same time.
    pub parallel: usize,
    /// How many times a failing file download is retried.
    pub max_retries: u32,
}

impl Default for DownloadOptions {
    fn default() -> Self {
        Self {
            parallel: DEFAULT_PARALLEL,
            max_retries: DEFAULT_MAX_RETRIES,
        }
    }
}

/// A snapshot of download progress, passed to the callback.
///
/// `current_file` is the file that *most recently started* — with parallel
/// downloads several run at once, so this is only "the latest".
#[derive(Debug, Clone, PartialEq)]
pub struct DownloadProgress {
    /// Files finished (or skipped) so far.
    pub files_done: u32,
    /// Total file count of the run.
    pub files_total: u32,
    /// Bytes received so far (skipped valid files count too).
    pub bytes_done: u64,
    /// Total expected bytes; jobs without a size are added once they finish.
    pub bytes_total: u64,
    /// File name of the most recently started download, if any.
    pub current_file: Option<String>,
}

/// Receives every progress snapshot. Send an event to the frontend here.
pub type ProgressCallback = Arc<dyn Fn(&DownloadProgress) + Send + Sync>;

/// Cheap-to-clone cancel flag, shared between the UI and the engine workers.
#[derive(Debug, Clone, Default)]
pub struct CancelToken(Arc<AtomicBool>);

impl CancelToken {
    /// Creates a token that is not cancelled yet.
    pub fn new() -> Self {
        Self(Arc::new(AtomicBool::new(false)))
    }

    /// Marks everything running with this token as cancelled.
    pub fn cancel(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    /// Whether `cancel` was called.
    pub fn is_cancelled(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }
}

/// The one ways progress observers get events: counters live in atomics on
/// a shared value so parallel workers can update them without locks.
struct SharedProgress {
    files_done: AtomicU32,
    files_total: u32,
    bytes_done: AtomicU64,
    bytes_total: AtomicU64,
    /// Only a Mutex because `current_file` changes rarely and needs a String.
    current_file: Mutex<Option<String>>,
    /// Last time a progress snapshot was sent to the callback.
    last_emit: Mutex<Instant>,
    callback: Option<ProgressCallback>,
}

impl SharedProgress {
    /// Builds a snapshot and hands it to the callback, if one was given.
    fn emit(&self) {
        self.emit_if_due(false);
    }

    /// Sends a snapshot immediately, ignoring the normal event interval.
    fn emit_now(&self) {
        self.emit_if_due(true);
    }

    /// Sends a snapshot when the progress interval has elapsed.
    fn emit_if_due(&self, force: bool) {
        self.emit_if_due_at(force, Instant::now());
    }

    /// Sends a snapshot at a specific instant, so the timing rule is
    /// deterministic in tests.
    fn emit_if_due_at(&self, force: bool, now: Instant) {
        let should_emit = {
            let mut last_emit = self
                .last_emit
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if force || now.duration_since(*last_emit) >= PROGRESS_INTERVAL {
                *last_emit = now;
                true
            } else {
                false
            }
        };
        if !should_emit {
            return;
        }
        let Some(callback) = &self.callback else {
            return;
        };
        let snapshot = DownloadProgress {
            files_done: self.files_done.load(Ordering::SeqCst),
            files_total: self.files_total,
            bytes_done: self.bytes_done.load(Ordering::SeqCst),
            bytes_total: self.bytes_total.load(Ordering::SeqCst),
            // A poisoned lock would mean a worker panicked; still report.
            current_file: self
                .current_file
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .clone(),
        };
        callback(&snapshot);
    }

    /// Reports bytes received by a file download (chunk-sized steps).
    fn report_bytes(&self, count: u64) {
        self.bytes_done.fetch_add(count, Ordering::SeqCst);
        self.emit();
    }

    /// Removes bytes from a failed attempt so retries do not inflate the
    /// final total.
    fn rollback_bytes(&self, count: u64) {
        if count == 0 {
            return;
        }
        let _ = self
            .bytes_done
            .try_update(Ordering::SeqCst, Ordering::SeqCst, |current| {
                Some(current.saturating_sub(count))
            });
        self.emit();
    }

    /// Adds to the expected total, used when "unknown size" jobs finish.
    fn report_total_bytes(&self, count: u64) {
        self.bytes_total.fetch_add(count, Ordering::SeqCst);
    }

    /// Marks a file as started (the "current file" in progress events).
    fn report_started(&self, name: Option<String>) {
        *self
            .current_file
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = name;
        self.emit();
    }

    /// Marks one file as finished or skipped.
    fn report_file_done(&self) {
        self.files_done.fetch_add(1, Ordering::SeqCst);
        self.emit();
    }
}

/// Tracks the bytes reported by one download attempt. If the attempt fails,
/// its bytes are removed from the shared total when this guard is dropped.
struct AttemptProgress<'a> {
    shared: &'a SharedProgress,
    bytes: u64,
    committed: bool,
}

impl<'a> AttemptProgress<'a> {
    /// Starts tracking one attempt.
    fn new(shared: &'a SharedProgress) -> Self {
        Self {
            shared,
            bytes: 0,
            committed: false,
        }
    }

    /// Reports newly written bytes to the shared progress.
    fn report_bytes(&mut self, count: u64) {
        self.shared.report_bytes(count);
        self.bytes += count;
    }

    /// Keeps the reported bytes because the file was committed successfully.
    fn commit(&mut self) {
        self.committed = true;
    }
}

impl Drop for AttemptProgress<'_> {
    fn drop(&mut self) {
        if !self.committed {
            self.shared.rollback_bytes(self.bytes);
        }
    }
}

/// Runs all jobs with parallelism and retries:
/// - `Ok(())` when every file downloaded (or a valid copy was skipped);
/// - "Download was cancelled" if the token was triggered;
/// - otherwise "N of M downloads failed: <first errors>".
///   A failing job never stops the other jobs.
pub async fn download(
    client: &reqwest::Client,
    jobs: Vec<DownloadJob>,
    options: DownloadOptions,
    cancel: &CancelToken,
    on_progress: Option<ProgressCallback>,
) -> Result<(), AppError> {
    let total = u32::try_from(jobs.len()).unwrap_or(u32::MAX);
    // Expected bytes: everything a job announced its size for up front.
    let bytes_total: u64 = jobs.iter().filter_map(|job| job.size).sum();

    let shared = Arc::new(SharedProgress {
        files_done: AtomicU32::new(0),
        files_total: total,
        bytes_done: AtomicU64::new(0),
        bytes_total: AtomicU64::new(bytes_total),
        current_file: Mutex::new(None),
        last_emit: Mutex::new(Instant::now()),
        callback: on_progress,
    });

    // The semaphore hands out "download slots": only `parallel` workers run
    // at once; the remaining jobs wait for a free slot.
    let slots = Arc::new(Semaphore::new(options.parallel.max(1)));
    let mut handles = Vec::with_capacity(jobs.len());
    for job in jobs {
        // The permit is moved into the worker and released when it ends.
        let permit = slots
            .clone()
            .acquire_owned()
            .await
            .map_err(|error| AppError::message(format!("download slots broke: {error}")))?;
        let worker = tokio::spawn(run_job(
            client.clone(),
            job,
            shared.clone(),
            cancel.clone(),
            options,
            permit,
        ));
        handles.push(worker);
    }

    // Wait for every worker and collect errors for the summary.
    let mut errors: Vec<String> = Vec::new();
    for handle in handles {
        match handle.await {
            Ok(Ok(())) => {}
            Ok(Err(error)) => errors.push(error.to_string()),
            Err(join_error) => errors.push(format!("download worker crashed: {join_error}")),
        }
    }

    // The throttled stream may have skipped the last chunk. Always send one
    // final snapshot so the UI reaches the exact byte/file totals.
    shared.emit_now();

    if cancel.is_cancelled() {
        return Err(AppError::message("Download was cancelled"));
    }
    if let Some(first) = errors.first() {
        return Err(AppError::message(format!(
            "{} of {total} downloads failed: {first}",
            errors.len()
        )));
    }
    Ok(())
}

/// Downloads one file, retrying `options.max_retries` times with growing
/// delays. The semaphore permit is held while running, which is how the
/// parallelism limit is enforced.
async fn run_job(
    client: reqwest::Client,
    job: DownloadJob,
    shared: Arc<SharedProgress>,
    cancel: CancelToken,
    options: DownloadOptions,
    // Kept alive for the job's lifetime to hold the download slot.
    _permit: tokio::sync::OwnedSemaphorePermit,
) -> Result<(), AppError> {
    let name = job
        .destination
        .file_name()
        .map(|name| name.to_string_lossy().into_owned());

    let mut last_error = String::from("unknown error");
    for attempt in 0..=options.max_retries {
        if cancel.is_cancelled() {
            return Err(AppError::message("Download was cancelled"));
        }
        if attempt > 0 {
            // Backoff: the 2nd attempt waits 250 ms, the 3rd 500 ms, etc.
            tokio::time::sleep(Duration::from_millis(FIRST_BACKOFF_MS << (attempt - 1))).await;
        }
        match download_once(&client, &job, &shared, &cancel).await {
            Ok(()) => {
                shared.report_file_done();
                return Ok(());
            }
            Err(_error) if cancel.is_cancelled() => {
                // The user cancelled: stop retrying, surface the cancel.
                return Err(AppError::message("Download was cancelled"));
            }
            Err(error) => {
                tracing::warn!(
                    "Download of '{}' failed (attempt {}): {error}",
                    job.url,
                    attempt + 1
                );
                last_error = error.to_string();
            }
        }
    }

    Err(AppError::message(format!(
        "'{}' failed after {} attempt(s): {last_error}",
        name.unwrap_or_else(|| job.url.clone()),
        options.max_retries + 1
    )))
}

/// One download attempt: serve an already-valid file (skip) or stream the
/// body into `<name>.part` and only rename it after every check passed.
async fn download_once(
    client: &reqwest::Client,
    job: &DownloadJob,
    shared: &SharedProgress,
    cancel: &CancelToken,
) -> Result<(), AppError> {
    let destination = job.destination.clone();

    // Make sure the destination folder exists (e.g. `libraries/net/...`).
    if let Some(parent) = destination.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    // Skip when the file on disk is already correct.
    if valid_existing(job).await {
        let len = tokio::fs::metadata(&destination)
            .await
            .map(|metadata| metadata.len())
            .unwrap_or(0);
        // Its bytes were never part of the "unknown size" total — add them.
        if job.size.is_none() {
            shared.report_total_bytes(len);
        }
        shared.report_bytes(len);
        tracing::info!("Skipping existing valid file {}", destination.display());
        return Ok(());
    }

    // Bytes reported by this attempt are rolled back automatically if any
    // later step fails and the file is tried again.
    let mut attempt = AttemptProgress::new(shared);

    shared.report_started(
        destination
            .file_name()
            .map(|name| name.to_string_lossy().into_owned()),
    );

    let partial = part_path(&destination);
    let mut response =
        client.get(&job.url).send().await.map_err(|error| {
            AppError::message(format!("request to {} failed: {error}", job.url))
        })?;
    let status = response.status();
    if !status.is_success() {
        return Err(AppError::message(format!("server returned HTTP {status}")));
    }

    // Stream the body into `<name>.part`. The file is hashed afterwards (on
    // the blocking thread pool), so no CPU-heavy work happens in this task.
    let mut file = tokio::fs::File::create(&partial).await?;
    let mut received: u64 = 0;
    loop {
        let chunk = match response.chunk().await {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break, // end of the response body
            Err(error) => {
                cleanup_partial(&partial).await;
                return Err(AppError::message(format!(
                    "reading {} failed: {error}",
                    job.url
                )));
            }
        };
        if cancel.is_cancelled() {
            cleanup_partial(&partial).await;
            return Err(AppError::message("Download was cancelled"));
        }
        received += chunk.len() as u64;
        if let Err(error) = file.write_all(&chunk).await {
            cleanup_partial(&partial).await;
            return Err(AppError::Io(error));
        }
        attempt.report_bytes(chunk.len() as u64);
    }
    if let Err(error) = file.flush().await {
        cleanup_partial(&partial).await;
        return Err(AppError::Io(error));
    }
    drop(file); // close the file before moving it

    // Verify the checksums BEFORE the rename so a wrong hash can never leave
    // the "good" file name on disk.
    if let Some(expected) = &job.sha1 {
        let actual = file_sha1(&partial).await?;
        if !actual.eq_ignore_ascii_case(expected) {
            cleanup_partial(&partial).await;
            return Err(AppError::message(format!(
                "SHA-1 mismatch for {}: expected {expected}, got {actual}",
                destination.display()
            )));
        }
    }
    if let Some(expected) = &job.sha512 {
        let actual = file_sha512(&partial).await?;
        if !actual.eq_ignore_ascii_case(expected) {
            cleanup_partial(&partial).await;
            return Err(AppError::message(format!(
                "SHA-512 mismatch for {}: expected {expected}, got {actual}",
                destination.display()
            )));
        }
    }
    if let Some(expected_size) = job.size
        && received != expected_size
    {
        cleanup_partial(&partial).await;
        return Err(AppError::message(format!(
            "size mismatch for {}: expected {expected_size} bytes, got {received}",
            destination.display()
        )));
    }

    // Every check passed: move the .part file to its final name.
    tokio::fs::rename(&partial, &destination).await?;
    // A size we did not know up front is now known — count it in the total
    // so `bytes_total` stays consistent with `bytes_done`.
    if job.size.is_none() {
        shared.report_total_bytes(received);
    }
    attempt.commit();
    tracing::info!("Downloaded {} ({} bytes)", destination.display(), received);
    Ok(())
}

/// Whether `job.destination` already contains the expected content.
/// Rule: with a SHA-1, the hash must match; without one, the announced size
/// (if any) must match the file length. Unreadable files never count as valid.
async fn valid_existing(job: &DownloadJob) -> bool {
    let is_file = tokio::fs::metadata(&job.destination)
        .await
        .map(|metadata| metadata.is_file())
        .unwrap_or(false);
    if !is_file {
        return false;
    }
    if let Some(expected) = &job.sha1 {
        return match file_sha1(&job.destination).await {
            Ok(actual) => actual.eq_ignore_ascii_case(expected),
            // A file we cannot hash (e.g. locked) is not "valid".
            Err(_) => false,
        };
    }
    // No SHA-1 but a SHA-512: compare that instead (same rules).
    if let Some(expected) = &job.sha512 {
        return match file_sha512(&job.destination).await {
            Ok(actual) => actual.eq_ignore_ascii_case(expected),
            Err(_) => false,
        };
    }
    match job.size {
        Some(expected_size) => {
            let length = tokio::fs::metadata(&job.destination)
                .await
                .map(|metadata| metadata.len())
                .unwrap_or(0);
            length == expected_size
        }
        // Nothing to compare against: always redownload.
        None => false,
    }
}

/// Computes the SHA-1 of a file on disk (streamed in chunks, so even the
/// ~25 MB client jar never sits fully in memory). Public because the install
/// phase verifies files the same way the downloader does.
///
/// Reading and hashing a file is slow disk and CPU work, so it runs on the
/// blocking thread pool and never stalls the async runtime.
pub async fn file_sha1(path: &Path) -> Result<String, AppError> {
    hash_file(path.to_path_buf(), FileHash::Sha1).await
}

/// Computes the SHA-512 of a file on disk (streamed like [`file_sha1`]).
/// Used to re-check files whose jobs only carry a SHA-512 hash.
pub async fn file_sha512(path: &Path) -> Result<String, AppError> {
    hash_file(path.to_path_buf(), FileHash::Sha512).await
}

/// Which hash function a file check uses.
#[derive(Debug, Clone, Copy)]
enum FileHash {
    Sha1,
    Sha512,
}

/// Hashes a file on the blocking thread pool and returns the hex digest.
async fn hash_file(path: PathBuf, kind: FileHash) -> Result<String, AppError> {
    tokio::task::spawn_blocking(move || hash_file_blocking(path, kind))
        .await
        .map_err(|error| AppError::message(format!("the hashing task failed: {error}")))?
}

/// Reads a file in chunks and hashes it. Runs on the blocking thread pool.
fn hash_file_blocking(path: PathBuf, kind: FileHash) -> Result<String, AppError> {
    use std::io::Read;

    let mut file = std::fs::File::open(&path)?;
    let mut buffer = vec![0u8; 64 * 1024];
    match kind {
        FileHash::Sha1 => {
            let mut hasher = Sha1::new();
            loop {
                let read = file.read(&mut buffer)?;
                if read == 0 {
                    break;
                }
                hasher.update(&buffer[..read]);
            }
            Ok(to_hex(&hasher.finalize()))
        }
        FileHash::Sha512 => {
            let mut hasher = Sha512::new();
            loop {
                let read = file.read(&mut buffer)?;
                if read == 0 {
                    break;
                }
                hasher.update(&buffer[..read]);
            }
            Ok(to_hex(&hasher.finalize()))
        }
    }
}

/// The `.part` path for a destination: `file.jar` → `file.jar.part`.
fn part_path(destination: &Path) -> PathBuf {
    let mut name = destination
        .file_name()
        .map(|name| name.to_os_string())
        .unwrap_or_default();
    name.push(".part");
    destination.with_file_name(name)
}

/// Deletes a `.part` file, treating "not there any more" as success.
async fn remove_partial(partial: &Path) -> Result<(), AppError> {
    match tokio::fs::remove_file(partial).await {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(AppError::Io(error)),
    }
}

/// Removes the `.part` file of a failed download. This runs on the error
/// paths, where the original error is the interesting one — so a failure
/// here is logged instead of replacing it.
async fn cleanup_partial(partial: &Path) {
    if let Err(error) = remove_partial(partial).await {
        tracing::warn!(
            "could not remove the partial download {}: {error}",
            partial.display()
        );
    }
}

/// Encodes bytes as lowercase hex, the format Mojang uses in its metadata.
fn to_hex(bytes: &[u8]) -> String {
    const HEX_DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut hex = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        hex.push(HEX_DIGITS[(byte >> 4) as usize] as char);
        hex.push(HEX_DIGITS[(byte & 0x0f) as usize] as char);
    }
    hex
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;
    use std::net::SocketAddr;
    use std::time::Duration;

    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    use super::*;

    /// Body the mock servers serve; the expected hash is derived from it.
    const FILE_BODY: &[u8] = b"the quick brown fox jumps over the lazy dog";
    /// A different body for the checksum-mismatch test.
    const OTHER_BODY: &[u8] = b"a completely different download payload";
    /// Mock-server callback used by the download tests.
    type TestResponder = Arc<dyn Fn(&str) -> (u16, Vec<u8>) + Send + Sync>;

    /// SHA-1 of `bytes` as the engine would compare it (lowercase hex).
    fn sha1_of(bytes: &[u8]) -> String {
        to_hex(&Sha1::digest(bytes))
    }

    /// Progress snapshots collected by a callback, shared for inspection.
    #[derive(Clone, Default)]
    struct ProgressLog(Arc<Mutex<Vec<DownloadProgress>>>);

    impl ProgressLog {
        /// The most recent snapshot (there is always at least one event).
        fn last(&self) -> DownloadProgress {
            self.0
                .lock()
                .expect("progress lock")
                .last()
                .cloned()
                .expect("at least one progress event was emitted")
        }
    }

    #[test]
    fn progress_callbacks_are_throttled_but_the_final_snapshot_is_forced() {
        use std::sync::atomic::AtomicUsize;

        let calls = Arc::new(AtomicUsize::new(0));
        let callback_calls = calls.clone();
        let now = Instant::now();
        let shared = SharedProgress {
            files_done: AtomicU32::new(0),
            files_total: 1,
            bytes_done: AtomicU64::new(0),
            bytes_total: AtomicU64::new(100),
            current_file: Mutex::new(None),
            last_emit: Mutex::new(now),
            callback: Some(Arc::new(move |_| {
                callback_calls.fetch_add(1, Ordering::SeqCst);
            })),
        };

        shared.emit_if_due_at(false, now);
        shared.emit_if_due_at(false, now + Duration::from_millis(99));
        assert_eq!(calls.load(Ordering::SeqCst), 0);

        shared.emit_if_due_at(false, now + PROGRESS_INTERVAL);
        assert_eq!(calls.load(Ordering::SeqCst), 1);

        shared.emit_if_due_at(true, now + PROGRESS_INTERVAL + Duration::from_millis(1));
        assert_eq!(calls.load(Ordering::SeqCst), 2);
    }

    /// A callback that appends every snapshot to a `ProgressLog`.
    fn logging_callback(log: &ProgressLog) -> ProgressCallback {
        let log = log.clone();
        Arc::new(move |event: &DownloadProgress| {
            log.0.lock().expect("progress lock").push(event.clone());
        })
    }

    /**
     * Tiny in-process HTTP server for the tests: `responder(path)` decides
     * the HTTP status and body per GET, every request is counted by path.
     * Takes an owned listener so drip tests can serve custom headers.
     */
    async fn spawn_server(
        responder: TestResponder,
    ) -> (SocketAddr, Arc<Mutex<HashMap<String, u32>>>) {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("test server should bind");
        let address = listener.local_addr().expect("bound address");
        let hits: Arc<Mutex<HashMap<String, u32>>> = Arc::default();
        let listener_hits = hits.clone();

        tokio::spawn(async move {
            loop {
                let (socket, _) = match listener.accept().await {
                    Ok(accepted) => accepted,
                    Err(_) => break, // listener dropped at test end
                };
                let responder = responder.clone();
                let hits = listener_hits.clone();
                tokio::spawn(async move {
                    handle_connection(socket, responder, hits).await;
                });
            }
        });

        (address, hits)
    }

    /// Reads one HTTP request off the socket, counts it, and answers once.
    async fn handle_connection(
        mut socket: tokio::net::TcpStream,
        responder: TestResponder,
        hits: Arc<Mutex<HashMap<String, u32>>>,
    ) {
        // A request ends with "\r\n\r\n"; read until we saw it.
        let mut request: Vec<u8> = Vec::new();
        let mut buffer = [0u8; 1024];
        loop {
            let read = socket.read(&mut buffer).await.unwrap_or(0);
            if read == 0 {
                break;
            }
            request.extend_from_slice(&buffer[..read]);
            if request.windows(4).any(|window| window == b"\r\n\r\n") {
                break;
            }
        }
        let path = request_path(&request);
        *hits
            .lock()
            .expect("hits lock")
            .entry(path.clone())
            .or_insert(0) += 1;

        let (code, body) = responder(&path);
        let reason = if code == 200 {
            "OK"
        } else {
            "Internal Server Error"
        };
        let head = format!(
            "HTTP/1.1 {code} {reason}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        );
        let _ = socket.write_all(head.as_bytes()).await;
        let _ = socket.write_all(&body).await;
    }

    /// Extracts `/some/path` from "GET /some/path HTTP/1.1\r\n...".
    fn request_path(request: &[u8]) -> String {
        let text = String::from_utf8_lossy(request);
        let (_, rest) = text.split_once(' ').unwrap_or(("", ""));
        let (path, _) = rest.split_once(' ').unwrap_or(("", ""));
        path.to_string()
    }

    /// Body for all paths except `/error`, which always answers HTTP 500.
    fn honest_responder() -> TestResponder {
        Arc::new(|path: &str| {
            if path.starts_with("/error") {
                (500, Vec::new())
            } else {
                (200, FILE_BODY.to_vec())
            }
        })
    }

    /// Prepares a job against the test server, writing to `out/<filename>`
    /// in the temp dir (a folder that does not exist yet).
    fn job_for(
        address: SocketAddr,
        temp: &tempfile::TempDir,
        filename: &str,
        sha1: Option<String>,
        size: Option<u64>,
    ) -> DownloadJob {
        DownloadJob {
            url: format!("http://{address}/file/{filename}"),
            destination: temp.path().join("out").join(filename),
            sha1,
            sha512: None,
            size,
        }
    }

    #[tokio::test]
    async fn downloaded_files_pass_their_sha1_check() {
        let (address, hits) = spawn_server(honest_responder()).await;
        let temp = tempfile::tempdir().expect("temp dir");

        // One job with a lowercase hash and size, one uppercase and no size.
        let job_a = job_for(
            address,
            &temp,
            "a.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );
        let job_b = job_for(
            address,
            &temp,
            "b.bin",
            Some(sha1_of(FILE_BODY).to_uppercase()),
            None,
        );

        let progress = ProgressLog::default();
        download(
            &reqwest::Client::new(),
            vec![job_a.clone(), job_b.clone()],
            DownloadOptions {
                parallel: 8,
                max_retries: 0,
            },
            &CancelToken::new(),
            Some(logging_callback(&progress)),
        )
        .await
        .expect("download should succeed");

        // Correct content landed on disk, in a folder that did not exist.
        let written = tokio::fs::read(&job_a.destination)
            .await
            .expect("file exists");
        assert_eq!(written, FILE_BODY);
        assert_eq!(
            tokio::fs::read(&job_b.destination)
                .await
                .expect("b file exists")
                .len(),
            FILE_BODY.len()
        );

        // The final progress snapshot reflects everything: both files, all
        // bytes, a sensible current file. The unknown-size job's bytes were
        // added to the total once it finished.
        let final_progress = progress.last();
        assert_eq!(final_progress.files_done, 2);
        assert_eq!(final_progress.files_total, 2);
        assert_eq!(final_progress.bytes_done, 2 * FILE_BODY.len() as u64);
        assert_eq!(final_progress.bytes_total, 2 * FILE_BODY.len() as u64);
        assert!(
            final_progress
                .current_file
                .as_deref()
                .is_some_and(|name| name == "a.bin" || name == "b.bin")
        );

        // The server saw exactly one request per file — no retry storms.
        let counts = hits.lock().expect("hits lock");
        assert_eq!(counts["/file/a.bin"], 1);
        assert_eq!(counts["/file/b.bin"], 1);
    }

    #[tokio::test]
    async fn sha512_only_jobs_are_verified() {
        let (address, _hits) = spawn_server(honest_responder()).await;
        let temp = tempfile::tempdir().expect("temp dir");
        let good = DownloadJob {
            url: format!("http://{address}/file/good512.bin"),
            destination: temp.path().join("out").join("good512.bin"),
            sha1: None,
            sha512: Some(to_hex(&Sha512::digest(FILE_BODY))),
            size: None,
        };
        let bad = DownloadJob {
            url: format!("http://{address}/file/bad512.bin"),
            destination: temp.path().join("out").join("bad512.bin"),
            sha1: None,
            // SHA-512 of a different body → mismatch.
            sha512: Some(to_hex(&Sha512::digest(OTHER_BODY))),
            size: None,
        };

        // The correct hash downloads and lands on disk untouched.
        download(
            &reqwest::Client::new(),
            vec![good.clone()],
            DownloadOptions {
                parallel: 8,
                max_retries: 0,
            },
            &CancelToken::new(),
            None,
        )
        .await
        .expect("a matching SHA-512 should succeed");
        let written = tokio::fs::read(&good.destination)
            .await
            .expect("file exists");
        assert_eq!(written, FILE_BODY);

        // The wrong hash fails and cleans up after itself.
        let error = download(
            &reqwest::Client::new(),
            vec![bad.clone()],
            DownloadOptions {
                parallel: 8,
                max_retries: 0,
            },
            &CancelToken::new(),
            None,
        )
        .await
        .expect_err("a wrong SHA-512 must fail the download");
        assert!(
            error.to_string().contains("SHA-512 mismatch"),
            "error should name the problem: {error}"
        );
        assert!(!bad.destination.exists());
    }

    #[tokio::test]
    async fn wrong_sha1_fails_and_leaves_no_file() {
        let (address, _hits) = spawn_server(honest_responder()).await;
        let temp = tempfile::tempdir().expect("temp dir");

        // The wrong hash makes every attempt fail; give up after one.
        let job = job_for(
            address,
            &temp,
            "broken.bin",
            Some(sha1_of(OTHER_BODY)),
            None,
        );

        let result = download(
            &reqwest::Client::new(),
            vec![job.clone()],
            DownloadOptions {
                parallel: 8,
                max_retries: 0,
            },
            &CancelToken::new(),
            None,
        )
        .await;

        let error = result.expect_err("a wrong hash must fail the download");
        assert!(
            error.to_string().contains("SHA-1 mismatch"),
            "error should name the problem: {error}"
        );
        // No half-written destination, no .part file left behind.
        assert!(!job.destination.exists(), "nothing should be written");
        assert!(
            !part_path(&job.destination).exists(),
            "the .part file should be cleaned up"
        );
    }

    #[tokio::test]
    async fn valid_existing_files_are_skipped() {
        let (address, hits) = spawn_server(honest_responder()).await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "already.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );

        // Pretend a previous run downloaded this file correctly.
        tokio::fs::create_dir_all(job.destination.parent().expect("parent"))
            .await
            .unwrap();
        tokio::fs::write(&job.destination, FILE_BODY).await.unwrap();

        let progress = ProgressLog::default();
        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            DownloadOptions {
                parallel: 8,
                max_retries: 0,
            },
            &CancelToken::new(),
            Some(logging_callback(&progress)),
        )
        .await
        .expect("download should succeed");

        // The server was never asked for this file: "skip" means no request
        // happened at all, so the hit map has no entry for it.
        assert_eq!(
            hits.lock().expect("hits lock").get("/file/already.bin"),
            None
        );
        // But the progress counters still include the skipped file.
        let final_progress = progress.last();
        assert_eq!(final_progress.files_done, 1);
        assert_eq!(final_progress.files_total, 1);
        assert_eq!(final_progress.bytes_done, FILE_BODY.len() as u64);
    }

    #[tokio::test]
    async fn invalid_existing_files_are_redownloaded() {
        let (address, hits) = spawn_server(honest_responder()).await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "corrupt.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );

        // A broken file on disk: same size, wrong content.
        tokio::fs::create_dir_all(job.destination.parent().expect("parent"))
            .await
            .unwrap();
        tokio::fs::write(&job.destination, b"xxxyyyzzz")
            .await
            .unwrap();

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            DownloadOptions {
                parallel: 8,
                max_retries: 0,
            },
            &CancelToken::new(),
            None,
        )
        .await
        .expect("download should succeed");

        // The file was re-fetched once and now holds the real content.
        assert_eq!(hits.lock().expect("hits lock")["/file/corrupt.bin"], 1);
        let written = tokio::fs::read(&job.destination)
            .await
            .expect("file exists");
        assert_eq!(written, FILE_BODY);
    }

    #[tokio::test]
    async fn a_retry_does_not_leave_phantom_bytes_in_the_total() {
        use std::sync::atomic::AtomicUsize;

        let attempts = Arc::new(AtomicUsize::new(0));
        let responder_attempts = attempts.clone();
        let responder: TestResponder = Arc::new(move |path: &str| {
            if path.contains("/retry.bin") {
                let attempt = responder_attempts.fetch_add(1, Ordering::SeqCst);
                if attempt == 0 {
                    (200, OTHER_BODY.to_vec())
                } else {
                    (200, FILE_BODY.to_vec())
                }
            } else {
                (200, FILE_BODY.to_vec())
            }
        });
        let (address, hits) = spawn_server(responder).await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "retry.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );

        let progress = ProgressLog::default();
        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            DownloadOptions {
                parallel: 1,
                max_retries: 1,
            },
            &CancelToken::new(),
            Some(logging_callback(&progress)),
        )
        .await
        .expect("the second attempt should succeed");

        let final_progress = progress.last();
        assert_eq!(final_progress.bytes_done, FILE_BODY.len() as u64);
        assert_eq!(final_progress.bytes_total, FILE_BODY.len() as u64);
        assert_eq!(hits.lock().expect("hits lock")["/file/retry.bin"], 2);
    }

    #[tokio::test]
    async fn server_errors_are_retried_then_reported() {
        // Responder that fails exactly the path the test downloads, so the
        // test is independent of how other paths are served.
        let responder: TestResponder = Arc::new(|path| {
            if path.contains("/doomed") {
                (500, Vec::new())
            } else {
                (200, FILE_BODY.to_vec())
            }
        });
        let (address, hits) = spawn_server(responder).await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(address, &temp, "doomed.bin", None, None);

        let result = download(
            &reqwest::Client::new(),
            vec![job],
            // Retry twice → 3 attempts in total, each answered with HTTP 500.
            DownloadOptions {
                parallel: 8,
                max_retries: 2,
            },
            &CancelToken::new(),
            None,
        )
        .await;

        let error = result.expect_err("an always-failing server must fail the run");
        assert!(
            error.to_string().contains("attempt(s)"),
            "error should mention the attempts: {error}"
        );
        // Backoff sleeps happen between attempts; the server saw all of them.
        assert_eq!(hits.lock().expect("hits lock")["/file/doomed.bin"], 3);
    }

    #[tokio::test]
    async fn cancel_stops_a_slow_download() {
        // Drip server: hands out 10-byte chunks with a delay, always slow.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("drip server should bind");
        let address = listener.local_addr().expect("drip address");
        let total_chunks = 40u32;
        let chunk_delay = Duration::from_millis(25);
        let chunk = b"0123456789";
        tokio::spawn(async move {
            while let Ok((mut socket, _)) = listener.accept().await {
                // Headers promise 400 bytes, but we send them very slowly.
                let head = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    chunk.len() as u32 * total_chunks
                );
                if socket.write_all(head.as_bytes()).await.is_err() {
                    continue;
                }
                for _ in 0..total_chunks {
                    tokio::time::sleep(chunk_delay).await;
                    if socket.write_all(chunk).await.is_err() {
                        break;
                    }
                }
            }
        });

        let temp = tempfile::tempdir().expect("temp dir");
        // No hash and no size: only the streaming itself can be cancelled.
        let job = DownloadJob {
            url: format!("http://{address}/drip.bin"),
            destination: temp.path().join("out").join("drip.bin"),
            sha1: None,
            sha512: None,
            size: None,
        };

        let cancel = CancelToken::new();
        let run = tokio::spawn({
            let client = reqwest::Client::new();
            let job = job.clone();
            let cancel = cancel.clone();
            async move {
                download(
                    &client,
                    vec![job],
                    DownloadOptions::default(),
                    &cancel,
                    None,
                )
                .await
            }
        });

        // Let a bit of the download stream through, then cancel it.
        tokio::time::sleep(Duration::from_millis(150)).await;
        cancel.cancel();

        let error = run
            .await
            .expect("task should join")
            .expect_err("a cancelled download must return an error");
        assert!(
            error.to_string().contains("cancelled"),
            "error should say it was cancelled: {error}"
        );
        // After the clean-up, neither the destination nor a .part file exists.
        assert!(!job.destination.exists());
        assert!(!part_path(&job.destination).exists());
    }
}
