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
//!   [`CancelToken`] cleanly stops everything between network chunks;
//! - a job with an expected hash tries the configured mirrors first and
//!   falls back to the original address when a mirror fails or serves wrong
//!   bytes ([`mirror_candidates`]);
//! - a job with a known size of at least `multipart_min_bytes` (default
//!   8 MiB) is downloaded in parts with HTTP `Range` requests when the server
//!   supports them; multi-part downloads never resume;
//! - a single-stream download continues from an existing `<name>.part` file
//!   when the server honours `Range`, and restarts once from zero when the
//!   resumed file fails its hash check;
//! - in offline mode a file that is already valid on disk is used as-is and
//!   nothing is requested from the network.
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
use tokio::io::{AsyncSeekExt, AsyncWriteExt};
use tokio::sync::Semaphore;

use crate::config::MirrorRule;
use crate::error::AppError;

/// Default number of files downloaded at the same time.
const DEFAULT_PARALLEL: usize = 8;
/// Default amount of times one failed file download is retried.
const DEFAULT_MAX_RETRIES: u32 = 3;
/// Wait time before the first retry; doubles with every further attempt.
const FIRST_BACKOFF_MS: u64 = 250;
/// Minimum time between progress callbacks. The final snapshot is always sent.
const PROGRESS_INTERVAL: Duration = Duration::from_millis(100);
/// Files at least this large are downloaded in parts when possible.
const DEFAULT_MULTIPART_MIN_BYTES: u64 = 8 * 1024 * 1024;
/// How many range requests one multi-part download sends.
const DEFAULT_MULTIPART_PARTS: usize = 4;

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
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DownloadOptions {
    /// Maximum number of files downloading at the same time.
    pub parallel: usize,
    /// How many times a failing file download is retried.
    pub max_retries: u32,
    /// Smallest known file size that is downloaded in parts.
    pub multipart_min_bytes: u64,
    /// How many `Range` requests a multi-part download sends.
    pub multipart_parts: usize,
    /// Mirror rules tried before the original address (only for jobs with a
    /// hash to verify against). Defaults to the launcher's saved mirrors.
    pub mirrors: Vec<MirrorRule>,
}

impl Default for DownloadOptions {
    fn default() -> Self {
        Self {
            parallel: DEFAULT_PARALLEL,
            max_retries: DEFAULT_MAX_RETRIES,
            multipart_min_bytes: DEFAULT_MULTIPART_MIN_BYTES,
            multipart_parts: DEFAULT_MULTIPART_PARTS,
            mirrors: crate::http::mirrors(),
        }
    }
}

/// Rewrites `url` with every matching mirror rule, in rule order, and puts
/// the original address last. A rule matches when the URL starts with its
/// `from` text; the matched start is replaced with the rule's `to` text.
pub fn mirror_candidates(url: &str, rules: &[MirrorRule]) -> Vec<String> {
    let mut candidates = Vec::new();
    for rule in rules {
        if rule.from.is_empty() || !url.starts_with(&rule.from) {
            continue;
        }
        let rewritten = format!("{}{}", rule.to, &url[rule.from.len()..]);
        if rewritten != url && !candidates.contains(&rewritten) {
            candidates.push(rewritten);
        }
    }
    candidates.push(url.to_string());
    candidates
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

    // In tests the HTTP settings are process-wide while tests run in
    // parallel: take the shared gate so this run cannot overlap a test that
    // switched offline mode on (see `http` test helpers).
    #[cfg(test)]
    let _test_gate = crate::http::test_read_guard().await;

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
            options.clone(),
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

    // Offline mode is not retried: a valid existing file succeeds, anything
    // else fails once with the plain "Offline mode" message.
    if crate::http::is_offline() {
        return match download_once(&client, &job, &shared, &cancel, &options).await {
            Ok(()) => {
                shared.report_file_done();
                Ok(())
            }
            Err(error) => Err(error),
        };
    }

    let mut last_error = String::from("unknown error");
    for attempt in 0..=options.max_retries {
        if cancel.is_cancelled() {
            return Err(AppError::message("Download was cancelled"));
        }
        if attempt > 0 {
            // Backoff: the 2nd attempt waits 250 ms, the 3rd 500 ms, etc.
            tokio::time::sleep(Duration::from_millis(FIRST_BACKOFF_MS << (attempt - 1))).await;
        }
        match download_once(&client, &job, &shared, &cancel, &options).await {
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

/// Why one URL attempt failed, and what to do about it.
struct AttemptFailure {
    error: AppError,
    /// The download was appended to an existing `.part` file.
    resumed: bool,
    /// The final hash did not match the expected value.
    hash_failed: bool,
}

impl AttemptFailure {
    /// A plain failure with no retry hint.
    fn plain(error: AppError) -> Self {
        Self {
            error,
            resumed: false,
            hash_failed: false,
        }
    }
}

/// One download attempt: serve an already-valid file (skip) or stream the
/// body into `<name>.part` and only rename it after every check passed.
async fn download_once(
    client: &reqwest::Client,
    job: &DownloadJob,
    shared: &SharedProgress,
    cancel: &CancelToken,
    options: &DownloadOptions,
) -> Result<(), AppError> {
    let destination = job.destination.clone();

    // Make sure the destination folder exists (e.g. `libraries/net/...`).
    if let Some(parent) = destination.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    // Skip when the file on disk is already correct. This runs before the
    // offline check so offline mode can use every valid cached file.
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

    if crate::http::is_offline() {
        let name = destination
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| job.url.clone());
        return Err(AppError::message(format!(
            "Offline mode is on: {name} has not been downloaded yet"
        )));
    }

    shared.report_started(
        destination
            .file_name()
            .map(|name| name.to_string_lossy().into_owned()),
    );

    let partial = part_path(&destination);

    // Mirrors are only trustworthy for files with a hash: the hash is the
    // only way to notice a mirror that served wrong bytes.
    let candidates = if job.sha1.is_some() || job.sha512.is_some() {
        mirror_candidates(&job.url, &options.mirrors)
    } else {
        vec![job.url.clone()]
    };

    let mut last_error: Option<AppError> = None;
    for url in &candidates {
        // A leftover `.part` may be resumed on the first try; a hash failure
        // after resuming is retried once from zero.
        let mut allow_resume = true;
        loop {
            if cancel.is_cancelled() {
                cleanup_partial(&partial).await;
                return Err(AppError::message("Download was cancelled"));
            }
            match try_url(
                client,
                job,
                url,
                &partial,
                shared,
                cancel,
                options,
                allow_resume,
            )
            .await
            {
                Ok(()) => return Ok(()),
                Err(failure) => {
                    cleanup_partial(&partial).await;
                    if cancel.is_cancelled() {
                        return Err(AppError::message("Download was cancelled"));
                    }
                    if allow_resume && failure.hash_failed && failure.resumed {
                        // The old partial bytes were probably from another
                        // file: start this URL again from zero, once.
                        allow_resume = false;
                        continue;
                    }
                    last_error = Some(failure.error);
                    break;
                }
            }
        }
    }

    Err(last_error.unwrap_or_else(|| AppError::message("Download failed")))
}

/// Tries one URL: streams into the `.part` file (multi-part when possible),
/// checks every expected hash and size, and moves it to the destination.
#[allow(clippy::too_many_arguments)]
async fn try_url(
    client: &reqwest::Client,
    job: &DownloadJob,
    url: &str,
    partial: &Path,
    shared: &SharedProgress,
    cancel: &CancelToken,
    options: &DownloadOptions,
    allow_resume: bool,
) -> Result<(), AttemptFailure> {
    // Bytes reported by this attempt are rolled back automatically if any
    // later step fails and the file is tried again.
    let mut attempt = AttemptProgress::new(shared);
    let mut received: u64 = 0;
    let mut resumed = false;

    // Multi-part downloads never resume: they always start a fresh file.
    let wants_multipart = job
        .size
        .is_some_and(|size| size >= options.multipart_min_bytes && options.multipart_parts > 1);
    if wants_multipart {
        let multipart = fetch_multipart(
            client,
            url,
            partial,
            cancel,
            options,
            &mut attempt,
            &mut received,
        )
        .await
        .map_err(AttemptFailure::plain)?;
        if !multipart {
            // The server ignored Range: use one normal stream.
            fetch_single_stream(
                client,
                url,
                partial,
                cancel,
                &mut attempt,
                &mut received,
                &mut resumed,
                allow_resume,
            )
            .await
            .map_err(AttemptFailure::plain)?;
        }
    } else {
        fetch_single_stream(
            client,
            url,
            partial,
            cancel,
            &mut attempt,
            &mut received,
            &mut resumed,
            allow_resume,
        )
        .await
        .map_err(AttemptFailure::plain)?;
    }

    // Verify the checksums BEFORE the rename so a wrong hash can never leave
    // the "good" file name on disk.
    if let Some(expected) = &job.sha1 {
        let actual = file_sha1(partial).await.map_err(AttemptFailure::plain)?;
        if !actual.eq_ignore_ascii_case(expected) {
            return Err(AttemptFailure {
                error: AppError::message(format!(
                    "SHA-1 mismatch for {}: expected {expected}, got {actual}",
                    job.destination.display()
                )),
                resumed,
                hash_failed: true,
            });
        }
    }
    if let Some(expected) = &job.sha512 {
        let actual = file_sha512(partial).await.map_err(AttemptFailure::plain)?;
        if !actual.eq_ignore_ascii_case(expected) {
            return Err(AttemptFailure {
                error: AppError::message(format!(
                    "SHA-512 mismatch for {}: expected {expected}, got {actual}",
                    job.destination.display()
                )),
                resumed,
                hash_failed: true,
            });
        }
    }
    if let Some(expected_size) = job.size
        && received != expected_size
    {
        return Err(AttemptFailure::plain(AppError::message(format!(
            "size mismatch for {}: expected {expected_size} bytes, got {received}",
            job.destination.display()
        ))));
    }

    // Every check passed: move the .part file to its final name.
    tokio::fs::rename(partial, &job.destination)
        .await
        .map_err(|error| AttemptFailure::plain(AppError::Io(error)))?;
    // A size we did not know up front is now known — count it in the total
    // so `bytes_total` stays consistent with `bytes_done`.
    if job.size.is_none() {
        shared.report_total_bytes(received);
    }
    attempt.commit();
    tracing::info!(
        "Downloaded {} ({} bytes)",
        job.destination.display(),
        received
    );
    Ok(())
}

/// Downloads `url` in ranges when the server supports them. Returns `true`
/// when the file was downloaded in parts, `false` when the server ignored
/// the probe and the caller should use the single-stream path.
async fn fetch_multipart(
    client: &reqwest::Client,
    url: &str,
    partial: &Path,
    cancel: &CancelToken,
    options: &DownloadOptions,
    attempt: &mut AttemptProgress<'_>,
    received: &mut u64,
) -> Result<bool, AppError> {
    // Probe with one byte to learn the real size and whether ranges work.
    let probe = client
        .get(url)
        .header(reqwest::header::RANGE, "bytes=0-0")
        .send()
        .await
        .map_err(|error| AppError::message(format!("request to {url} failed: {error}")))?;
    if probe.status() != reqwest::StatusCode::PARTIAL_CONTENT {
        return Ok(false);
    }
    let total = probe
        .headers()
        .get(reqwest::header::CONTENT_RANGE)
        .and_then(|value| value.to_str().ok())
        .and_then(content_range_total);
    let Some(total) = total else {
        return Ok(false);
    };
    if total == 0 {
        return Ok(false);
    }

    let parts = options.multipart_parts as u64;
    let mut file = tokio::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(partial)
        .await?;
    // Pre-size the file so each range can be written at its own offset.
    file.set_len(total).await?;
    let mut done: u64 = 0;
    for index in 0..parts {
        let start = total * index / parts;
        let end_exclusive = total * (index + 1) / parts;
        if start >= end_exclusive {
            continue;
        }
        let end = end_exclusive - 1;
        if cancel.is_cancelled() {
            return Err(AppError::message("Download was cancelled"));
        }
        let mut response = client
            .get(url)
            .header(reqwest::header::RANGE, format!("bytes={start}-{end}"))
            .send()
            .await
            .map_err(|error| AppError::message(format!("request to {url} failed: {error}")))?;
        if response.status() != reqwest::StatusCode::PARTIAL_CONTENT {
            return Err(AppError::message(format!(
                "server stopped answering ranges for {url} (HTTP {})",
                response.status()
            )));
        }
        file.seek(std::io::SeekFrom::Start(start)).await?;
        loop {
            let chunk = match response.chunk().await {
                Ok(Some(chunk)) => chunk,
                Ok(None) => break,
                Err(error) => {
                    return Err(AppError::message(format!("reading {url} failed: {error}")));
                }
            };
            if cancel.is_cancelled() {
                return Err(AppError::message("Download was cancelled"));
            }
            file.write_all(&chunk).await?;
            done += chunk.len() as u64;
            attempt.report_bytes(chunk.len() as u64);
        }
        // Flush before seeking, so buffered bytes land at this part's offset.
        file.flush().await?;
    }
    drop(file);
    *received = done;
    Ok(true)
}

/// Streams `url` into the `.part` file, optionally continuing a leftover
/// partial file from its length (single-stream resume only).
#[allow(clippy::too_many_arguments)]
async fn fetch_single_stream(
    client: &reqwest::Client,
    url: &str,
    partial: &Path,
    cancel: &CancelToken,
    attempt: &mut AttemptProgress<'_>,
    received: &mut u64,
    resumed: &mut bool,
    allow_resume: bool,
) -> Result<(), AppError> {
    // A leftover `.part` file is only useful when it has some bytes in it.
    let existing_len = if allow_resume {
        tokio::fs::metadata(partial)
            .await
            .map(|metadata| {
                if metadata.is_file() {
                    metadata.len()
                } else {
                    0
                }
            })
            .unwrap_or(0)
    } else {
        0
    };

    let mut response = None;
    let mut append = false;
    let mut start_from: u64 = 0;

    if existing_len > 0 {
        let ranged = client
            .get(url)
            .header(reqwest::header::RANGE, format!("bytes={existing_len}-"))
            .send()
            .await
            .map_err(|error| AppError::message(format!("request to {url} failed: {error}")))?;
        let status = ranged.status();
        if status == reqwest::StatusCode::PARTIAL_CONTENT {
            response = Some(ranged);
            append = true;
            start_from = existing_len;
        } else if status.is_success() {
            // Server ignored Range: the fresh body starts at byte zero.
            response = Some(ranged);
        } else if status == reqwest::StatusCode::RANGE_NOT_SATISFIABLE {
            // The partial file is longer than the real file: start over.
            cleanup_partial(partial).await;
        } else {
            return Err(AppError::message(format!("server returned HTTP {status}")));
        }
    }

    let mut response = match response {
        Some(response) => response,
        None => {
            let fresh =
                client.get(url).send().await.map_err(|error| {
                    AppError::message(format!("request to {url} failed: {error}"))
                })?;
            let status = fresh.status();
            if !status.is_success() {
                return Err(AppError::message(format!("server returned HTTP {status}")));
            }
            fresh
        }
    };

    let mut file = if append {
        tokio::fs::OpenOptions::new()
            .append(true)
            .open(partial)
            .await?
    } else {
        tokio::fs::File::create(partial).await?
    };
    *resumed = append;
    *received = start_from;
    if append {
        // Bytes already in the part file count toward this run's progress.
        attempt.report_bytes(start_from);
    }

    loop {
        let chunk = match response.chunk().await {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break, // end of the response body
            Err(error) => {
                return Err(AppError::message(format!("reading {url} failed: {error}")));
            }
        };
        if cancel.is_cancelled() {
            return Err(AppError::message("Download was cancelled"));
        }
        *received += chunk.len() as u64;
        file.write_all(&chunk).await?;
        attempt.report_bytes(chunk.len() as u64);
    }
    file.flush().await?;
    drop(file); // close the file before hashing and moving it
    Ok(())
}

/// Reads the total file size out of a `Content-Range` header such as
/// `bytes 0-0/12345`. Returns `None` for unknown totals (`*`) and junk.
fn content_range_total(header: &str) -> Option<u64> {
    let (_, total) = header.rsplit_once('/')?;
    total.trim().parse().ok()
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

    use crate::config::MirrorRule;

    /// Body the mock servers serve; the expected hash is derived from it.
    const FILE_BODY: &[u8] = b"the quick brown fox jumps over the lazy dog";
    /// A different body for the checksum-mismatch test.
    const OTHER_BODY: &[u8] = b"a completely different download payload";
    /// Mock-server callback used by the download tests: receives the request
    /// path and its `Range` header (if any), returns status and full body.
    type TestResponder = Arc<dyn Fn(&str, Option<&str>) -> (u16, Vec<u8>) + Send + Sync>;

    /// Records the `Range` header of every request a mock server received.
    #[derive(Clone, Default)]
    struct RangeLog(Arc<Mutex<Vec<Option<String>>>>);

    impl RangeLog {
        /// Every recorded `Range` header, in request order.
        fn entries(&self) -> Vec<Option<String>> {
            self.0.lock().expect("range log lock").clone()
        }
    }

    /// Download options for tests with every knob pinned and no global
    /// mirrors, so one test's settings never leak into another.
    fn plain_options(parallel: usize, max_retries: u32) -> DownloadOptions {
        DownloadOptions {
            parallel,
            max_retries,
            multipart_min_bytes: 8 * 1024 * 1024,
            multipart_parts: 4,
            mirrors: Vec::new(),
        }
    }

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
        spawn_server_mode(responder, true).await
    }

    /// Same as [`spawn_server`], with a switch for servers that ignore
    /// `Range` (to exercise the single-stream fallback).
    async fn spawn_server_mode(
        responder: TestResponder,
        honor_range: bool,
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
                    handle_connection(socket, responder, hits, honor_range).await;
                });
            }
        });

        (address, hits)
    }

    /// Reads one HTTP request off the socket, counts it, and answers once.
    /// When `honor_range` is on it answers `Range` headers with `206`.
    async fn handle_connection(
        mut socket: tokio::net::TcpStream,
        responder: TestResponder,
        hits: Arc<Mutex<HashMap<String, u32>>>,
        honor_range: bool,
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
        let range = request_range(&request);
        *hits
            .lock()
            .expect("hits lock")
            .entry(path.clone())
            .or_insert(0) += 1;

        let (mut code, mut body) = responder(&path, range.as_deref());
        let mut content_range: Option<String> = None;
        if honor_range && code == 200 {
            if let Some(header) = range.as_deref() {
                match parse_byte_range(header, body.len() as u64) {
                    Some((start, end)) => {
                        let total = body.len();
                        content_range = Some(format!("bytes {start}-{end}/{total}"));
                        body = body[start as usize..=end as usize].to_vec();
                        code = 206;
                    }
                    None => {
                        // Bytes past the end: the real HTTP answer is 416.
                        let total = body.len();
                        let head = format!(
                            "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{total}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                        );
                        let _ = socket.write_all(head.as_bytes()).await;
                        return;
                    }
                }
            }
        }
        let reason = match code {
            200 => "OK",
            206 => "Partial Content",
            416 => "Range Not Satisfiable",
            _ => "Internal Server Error",
        };
        let mut head = format!(
            "HTTP/1.1 {code} {reason}\r\nContent-Length: {}\r\n",
            body.len()
        );
        if let Some(content_range) = content_range {
            head.push_str(&format!("Content-Range: {content_range}\r\n"));
        }
        head.push_str("Connection: close\r\n\r\n");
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

    /// Extracts the `Range` header value (e.g. `bytes=0-0`) from a request.
    fn request_range(request: &[u8]) -> Option<String> {
        let text = String::from_utf8_lossy(request);
        text.split("\r\n").find_map(|line| {
            let (name, value) = line.split_once(':')?;
            name.trim()
                .eq_ignore_ascii_case("range")
                .then(|| value.trim().to_string())
        })
    }

    /// Parses `bytes=start-end` (or `bytes=start-`) against a body length.
    /// Returns inclusive `(start, end)` or `None` when unsatisfiable.
    fn parse_byte_range(header: &str, total: u64) -> Option<(u64, u64)> {
        let spec = header.strip_prefix("bytes=")?;
        let (start, end) = spec.split_once('-')?;
        let start: u64 = start.parse().ok()?;
        if start >= total {
            return None;
        }
        let end = if end.is_empty() {
            total - 1
        } else {
            end.parse::<u64>().ok()?.min(total - 1)
        };
        (end >= start).then_some((start, end))
    }

    /// Body for all paths except `/error`, which always answers HTTP 500.
    fn honest_responder() -> TestResponder {
        Arc::new(|path: &str, _range: Option<&str>| {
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
            plain_options(8, 0),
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
            plain_options(8, 0),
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
            plain_options(8, 0),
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
            plain_options(8, 0),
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
            plain_options(8, 0),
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
            plain_options(8, 0),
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
        let responder: TestResponder = Arc::new(move |path: &str, _range: Option<&str>| {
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
            plain_options(1, 1),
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
        let responder: TestResponder = Arc::new(|path, _range| {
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
            plain_options(8, 2),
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

    #[test]
    fn mirror_candidates_puts_mirrors_first_then_the_original() {
        let rules = vec![
            MirrorRule {
                from: "https://cdn.modrinth.com".to_string(),
                to: "https://mirror.one".to_string(),
            },
            MirrorRule {
                from: "https://cdn.modrinth.com/data".to_string(),
                to: "https://mirror.two/data".to_string(),
            },
        ];
        let url = "https://cdn.modrinth.com/data/abc/mod.jar";
        assert_eq!(
            mirror_candidates(url, &rules),
            vec![
                "https://mirror.one/data/abc/mod.jar".to_string(),
                "https://mirror.two/data/abc/mod.jar".to_string(),
                url.to_string(),
            ]
        );
    }

    #[test]
    fn mirror_candidates_without_matching_rule_is_just_the_original() {
        let rules = vec![MirrorRule {
            from: "https://other.example".to_string(),
            to: "https://mirror.example".to_string(),
        }];
        let url = "https://cdn.modrinth.com/data/abc/mod.jar";
        assert_eq!(mirror_candidates(url, &rules), vec![url.to_string()]);
    }

    #[tokio::test]
    async fn mirrors_are_ignored_for_jobs_without_an_expected_hash() {
        let (address, hits) = spawn_server(Arc::new(|path: &str, _range: Option<&str>| {
            if path.starts_with("/mirror") {
                (200, OTHER_BODY.to_vec())
            } else {
                (200, FILE_BODY.to_vec())
            }
        }))
        .await;
        let temp = tempfile::tempdir().expect("temp dir");
        // No hash: the mirror must not be tried even though one matches.
        let job = job_for(
            address,
            &temp,
            "plain.bin",
            None,
            Some(FILE_BODY.len() as u64),
        );
        let options = DownloadOptions {
            mirrors: vec![MirrorRule {
                from: format!("http://{address}/file"),
                to: format!("http://{address}/mirror"),
            }],
            ..plain_options(8, 0)
        };

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            options,
            &CancelToken::new(),
            None,
        )
        .await
        .expect("download should succeed");

        let counts = hits.lock().expect("hits lock");
        assert_eq!(
            counts.get("/mirror/plain.bin"),
            None,
            "mirror must be ignored without a hash"
        );
        assert_eq!(counts["/file/plain.bin"], 1);
    }

    #[tokio::test]
    async fn bad_mirror_bytes_fall_back_to_the_original_url() {
        let (address, hits) = spawn_server(Arc::new(|path: &str, _range: Option<&str>| {
            if path.starts_with("/mirror") {
                (200, OTHER_BODY.to_vec())
            } else {
                (200, FILE_BODY.to_vec())
            }
        }))
        .await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "mod.jar",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );
        let options = DownloadOptions {
            mirrors: vec![MirrorRule {
                from: format!("http://{address}/file"),
                to: format!("http://{address}/mirror"),
            }],
            ..plain_options(8, 0)
        };

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            options,
            &CancelToken::new(),
            None,
        )
        .await
        .expect("the original URL should succeed after a bad mirror");

        assert_eq!(
            tokio::fs::read(&job.destination)
                .await
                .expect("file exists"),
            FILE_BODY
        );
        let counts = hits.lock().expect("hits lock");
        assert_eq!(counts.get("/mirror/mod.jar"), Some(&1));
        assert_eq!(counts["/file/mod.jar"], 1);
    }

    /// A deterministic 64 KiB body whose bytes vary, for multi-part tests.
    fn big_body() -> Vec<u8> {
        (0..64 * 1024).map(|index| (index % 251) as u8).collect()
    }

    #[tokio::test]
    async fn large_file_downloads_in_parts_and_matches_hash() {
        let body = big_body();
        let served = body.clone();
        let ranged = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let ranged_for_responder = ranged.clone();
        let (address, _hits) = spawn_server(Arc::new(move |_path: &str, range: Option<&str>| {
            if range.is_some() {
                ranged_for_responder.fetch_add(1, Ordering::SeqCst);
            }
            (200, served.clone())
        }))
        .await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = DownloadJob {
            url: format!("http://{address}/file/big.bin"),
            destination: temp.path().join("out").join("big.bin"),
            sha1: Some(sha1_of(&body)),
            sha512: None,
            size: Some(body.len() as u64),
        };
        let options = DownloadOptions {
            multipart_min_bytes: 16 * 1024,
            multipart_parts: 4,
            ..plain_options(1, 0)
        };

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            options,
            &CancelToken::new(),
            None,
        )
        .await
        .expect("multi-part download should succeed");

        assert_eq!(
            tokio::fs::read(&job.destination)
                .await
                .expect("file exists"),
            body
        );
        assert!(
            ranged.load(Ordering::SeqCst) > 1,
            "expected the probe and part requests to use Range"
        );
    }

    #[tokio::test]
    async fn server_without_range_support_still_downloads_as_one_stream() {
        let body = big_body();
        let served = body.clone();
        let ranged = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let ranged_for_responder = ranged.clone();
        let (address, _hits) = spawn_server_mode(
            Arc::new(move |_path: &str, range: Option<&str>| {
                if range.is_some() {
                    ranged_for_responder.fetch_add(1, Ordering::SeqCst);
                }
                (200, served.clone())
            }),
            false,
        )
        .await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = DownloadJob {
            url: format!("http://{address}/file/big.bin"),
            destination: temp.path().join("out").join("big.bin"),
            sha1: Some(sha1_of(&body)),
            sha512: None,
            size: Some(body.len() as u64),
        };
        let options = DownloadOptions {
            multipart_min_bytes: 16 * 1024,
            multipart_parts: 4,
            ..plain_options(1, 0)
        };

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            options,
            &CancelToken::new(),
            None,
        )
        .await
        .expect("fallback to one stream should succeed");

        assert_eq!(
            tokio::fs::read(&job.destination)
                .await
                .expect("file exists"),
            body
        );
        assert_eq!(
            ranged.load(Ordering::SeqCst),
            1,
            "only the probe should have asked for a range"
        );
    }

    #[tokio::test]
    async fn partial_file_resumes_from_its_length() {
        let ranges = RangeLog::default();
        let log_for_responder = ranges.clone();
        let (address, hits) = spawn_server(Arc::new(move |_path: &str, range: Option<&str>| {
            log_for_responder
                .0
                .lock()
                .expect("range log lock")
                .push(range.map(str::to_string));
            (200, FILE_BODY.to_vec())
        }))
        .await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "resume.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );
        let partial = part_path(&job.destination);
        tokio::fs::create_dir_all(partial.parent().expect("parent"))
            .await
            .expect("out dir");
        let first_half = &FILE_BODY[..FILE_BODY.len() / 2];
        tokio::fs::write(&partial, first_half)
            .await
            .expect("partial written");

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            plain_options(1, 0),
            &CancelToken::new(),
            None,
        )
        .await
        .expect("resumed download should succeed");

        assert_eq!(
            tokio::fs::read(&job.destination)
                .await
                .expect("file exists"),
            FILE_BODY
        );
        assert_eq!(
            ranges.entries(),
            vec![Some(format!("bytes={}-", first_half.len()))]
        );
        assert_eq!(hits.lock().expect("hits lock")["/file/resume.bin"], 1);
    }

    #[tokio::test]
    async fn resume_with_wrong_bytes_restarts_once_and_succeeds() {
        let ranges = RangeLog::default();
        let log_for_responder = ranges.clone();
        let (address, _hits) = spawn_server(Arc::new(move |_path: &str, range: Option<&str>| {
            log_for_responder
                .0
                .lock()
                .expect("range log lock")
                .push(range.map(str::to_string));
            (200, FILE_BODY.to_vec())
        }))
        .await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "stale.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );
        let partial = part_path(&job.destination);
        tokio::fs::create_dir_all(partial.parent().expect("parent"))
            .await
            .expect("out dir");
        // A part left over from a different file: resuming makes the hash fail.
        let wrong = b"not the start of the file at all";
        tokio::fs::write(&partial, wrong)
            .await
            .expect("partial written");

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            plain_options(1, 0),
            &CancelToken::new(),
            None,
        )
        .await
        .expect("a clean restart should succeed");

        assert_eq!(
            tokio::fs::read(&job.destination)
                .await
                .expect("file exists"),
            FILE_BODY
        );
        let seen = ranges.entries();
        assert_eq!(
            seen,
            vec![Some(format!("bytes={}-", wrong.len())), None],
            "one resumed attempt followed by one clean download"
        );
    }

    #[tokio::test]
    async fn offline_mode_skips_files_that_are_already_valid() {
        let (address, hits) = spawn_server(honest_responder()).await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "cached.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );
        tokio::fs::create_dir_all(job.destination.parent().expect("parent"))
            .await
            .expect("out dir");
        tokio::fs::write(&job.destination, FILE_BODY)
            .await
            .expect("valid file");

        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });

        download(
            &reqwest::Client::new(),
            vec![job.clone()],
            plain_options(8, 0),
            &CancelToken::new(),
            None,
        )
        .await
        .expect("a valid file satisfies offline mode");

        assert_eq!(
            hits.lock().expect("hits lock").get("/file/cached.bin"),
            None,
            "offline mode must not make a request"
        );
    }

    #[tokio::test]
    async fn offline_mode_errors_for_a_missing_file() {
        let (address, hits) = spawn_server(honest_responder()).await;
        let temp = tempfile::tempdir().expect("temp dir");
        let job = job_for(
            address,
            &temp,
            "missing.bin",
            Some(sha1_of(FILE_BODY)),
            Some(FILE_BODY.len() as u64),
        );

        let _settings = crate::http::lock_settings_for_test().await;
        crate::http::configure(&crate::config::LauncherConfig {
            offline_mode: true,
            ..Default::default()
        });

        let error = download(
            &reqwest::Client::new(),
            vec![job.clone()],
            plain_options(8, 0),
            &CancelToken::new(),
            None,
        )
        .await
        .expect_err("a missing file must fail in offline mode");

        assert!(
            error.to_string().contains("Offline mode"),
            "error should mention offline mode: {error}"
        );
        assert_eq!(
            hits.lock().expect("hits lock").get("/file/missing.bin"),
            None,
            "offline mode must not make a request"
        );
        assert!(!job.destination.exists());
    }
}
