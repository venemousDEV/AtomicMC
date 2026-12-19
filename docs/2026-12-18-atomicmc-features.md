# AtomicMC Features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. If your tool has no such skill, work through the tasks in order and tick the `- [ ]` boxes as you go. Steps use checkbox syntax for tracking.

**Goal:** Add Time Machine, Crash Doctor, a local skin library, Ely.by accounts, cross-instance sharing, desktop shortcuts and a sturdier download engine to AtomicMC.

**Architecture:** Two agents work in parallel on disjoint files. Track B writes two pure Rust engines (`time_machine`, `skins`) against signatures fixed by stub files that Track A creates first. Track A does everything else and wires the engines in after Track B's branch is merged.

**Tech Stack:** Tauri 2, Rust (edition 2024), tokio, reqwest, React 19, TypeScript, Tailwind v4, shadcn/Radix. Windows only.

**Spec:** `docs/superpowers/specs/2026-12-18-atomicmc-features-design.md`

Based on repo commit `62823eb` (Dec 18 2026). If the local copy is ahead of that commit, **trust the local files over the paths in this plan** and say so in the final report.

## Global Constraints

- Windows 10/11 only. Offline accounts must keep working everywhere; no feature may require a login or the network unless its task says so.
- Everything is free: no paid services, no servers of our own.
- Rust conventions already in the repo stay: errors are `AppError`; async file work uses `tokio::fs`; `paths.rs` helpers are pure and never touch the disk; storage functions take explicit paths (so tests use `tempfile`); JSON is camelCase; comments explain *why* in plain words (the owner is a beginner).
- Tests: `cargo test` from `src-tauri/` must pass after every task. The frontend has no test runner: `npm run build` must pass after every UI task, and each UI task ends with a manual checklist for the owner.
- UI follows `DESIGN.md`: solid surfaces (no blur, glass, gradients, decorative shadows), Figtree, 4/8 spacing grid, existing tokens and components, motion tokens only, states for every list (loading after 100 ms, empty, no results, error with Reload and Copy error details). Text goes through `src/i18n/en.ts`; commands go through typed wrappers in `src/lib/*.ts`.
- `DESIGN.md` scope rules ("frontend only", "no new dependency", "never edit src-tauri or src/lib or src/i18n") belong to the earlier UI rebuild and are **lifted for this plan**. New dependencies are allowed only where a task names them.
- Never touch user data outside the paths a task manages. Snapshot, restore and sharing code must never follow a junction or symlink when it deletes, copies or walks a folder.
- Snapshot and sharing failures must never block the action the user asked for (launch, install, delete); log them and warn.

## Review Focus

Failure modes the spec implies but a happy-path test would miss. Each has a test in the task named in brackets.

1. Two running instances share the same `saves` folder, which corrupts worlds. Launch must refuse with a plain message. [A7]
2. Delete, duplicate or snapshot walks into a junction and destroys or copies the shared folder. [A7, B1]
3. Snapshot or restore while the game is running or a file is locked must not corrupt anything; restore is refused with a clear message. [A9, B1]
4. A mirror returns wrong bytes, or a server ignores `Range`: the download must fall back to the original URL or to a single stream and still pass its hash check. [A2]
5. Offline mode with everything already downloaded must launch without waiting on network timeouts. [A2]

## How the two agents work

- **Agent A = opencode.** Runs Track A.
- **Agent B = the second agent.** Runs Track B only: tasks B1 and B2. It may create and edit **only** files inside `src-tauri/src/time_machine/` and `src-tauri/src/skins/`. It must not edit `lib.rs`, `commands.rs`, `Cargo.toml`, `paths.rs`, any frontend file, or any other file, and must not add dependencies. It keeps every public signature in the two stub files exactly as written.
- **Separate folders, separate branches** (so they never overwrite each other and `cargo` never locks one build folder):
  1. Agent A finishes Task A1 and commits on `main`.
  2. The owner runs, from the repo root: `git worktree add ..\AtomicMC-agentb -b agent-b`
  3. Agent B works in `..\AtomicMC-agentb` and commits on `agent-b`.
  4. When B1 and B2 are done, the owner runs in the main folder: `git merge agent-b`. The files are disjoint, so this should be conflict-free.
  5. Agent A then does A9, A10 and A11.
- Order for Agent A: A1, A2, A3, A4, A5, A6, A7, A8, then merge, then A9, A10, A11, A12.

## Rules for every agent

- One task at a time, in order. Commit after each task: `git commit -m "A4: crash doctor engine"`. Tick the task's boxes in this file.
- Write the failing test first, see it fail, then implement. A task is done only when its verification command passes.
- If a step cannot be done as written (a crate will not compile, a URL does not answer), **stop and report** what you saw. Do not improvise around it silently.
- If you run out of context, the owner will say "continue": re-read this file, find the first unticked task, and carry on from there.

---

## Track A (opencode)

### Task A1: Stubs, paths, config fields, dependencies

**Files:**
- Create: `src-tauri/src/time_machine/mod.rs`, `src-tauri/src/skins/mod.rs` (contents below)
- Modify: `src-tauri/src/lib.rs` (add `pub mod time_machine;` and `pub mod skins;`), `src-tauri/src/paths.rs`, `src-tauri/src/config.rs`, `src-tauri/src/instance/mod.rs`, `src-tauri/Cargo.toml`, `src/lib/config.ts` (types only)

**Interfaces:**
- Produces in `paths.rs`: `time_machine_dir()` (folder `timemachine`), `skins_dir()` (`skins`), `shared_dir()` (`shared`), `tools_dir()` (`tools`), `sync_file()` (file `sync.json`), `skin_assignments_file()` (file `skin_assignments.json`), all `Result<PathBuf, AppError>` under `root_dir()`.
- Produces in `config.rs`: `pub struct MirrorRule { pub from: String, pub to: String }` (camelCase, `Debug, Clone, PartialEq, Eq, Serialize, Deserialize`) and four new `LauncherConfig` fields with `#[serde(default)]`: `time_machine_scope: time_machine::Scope` (default `ModsAndConfigs`), `download_mirrors: Vec<MirrorRule>` (empty), `proxy_url: Option<String>` (None), `offline_mode: bool` (false).
- Produces in `instance/mod.rs`: `Instance.time_machine_scope: Option<time_machine::Scope>` with `#[serde(default)]`.

- [x] **Step 1: Write the failing tests.**
  - `paths.rs`: `new_folders_live_inside_the_root` (each helper's parent is `root_dir()` and file name matches the names above).
  - `config.rs`: `old_config_without_new_fields_loads_with_defaults`; `proxy_url_must_be_http_https_or_socks5` (accepts `http://127.0.0.1:8080` and `socks5://127.0.0.1:1080`; rejects `ftp://x` with a message containing "proxy"); `empty_proxy_url_is_treated_as_none`.
  - `instance/mod.rs`: `old_instance_json_without_time_machine_scope_loads` (field is `None`).
- [x] **Step 2: Run `cargo test` and confirm the new tests fail.**
- [x] **Step 3: Create the two stub files** with exactly the code below. Bodies are `unimplemented!()`; Track B replaces them.
- [x] **Step 4: Implement the paths, config and instance changes.** The three existing config tests build `LauncherConfig { .. }` literally: add `..Default::default()` to them. Empty or whitespace `proxy_url` is stored as `None`.
- [x] **Step 5: Dependencies.** Use `cargo add` so versions are current: `regex`, `keyring` (feature `windows-native`), `tauri-plugin-single-instance`, and `junction` under `[target.'cfg(windows)'.dependencies]`. Add feature `socks` to the existing `reqwest` entry by hand. Confirm `cargo build` passes.
- [x] **Step 6: `cargo test` passes. Commit** `A1: stubs, paths, config fields`. **Tell the owner Agent B can start.**

`src-tauri/src/time_machine/mod.rs` (stub; do not change any signature):

```rust
//! Time Machine: automatic, deduplicated snapshots of one instance's game folder.
//! Stub written by Track A. Track B replaces the `unimplemented!()` bodies and may
//! add private sub-modules, but must keep every public item below exactly as written.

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
```

`src-tauri/src/skins/mod.rs` (stub; same rule):

```rust
//! Local skin library: PNG skins stored in one folder with a small index file.
//! Stub written by Track A. Track B fills in the bodies and keeps the signatures.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SkinModel {
    Classic,
    Slim,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkinEntry {
    pub id: String,
    pub name: String,
    pub model: SkinModel,
    pub added_ms: i64,
}

/// Width and height from a PNG's header. Errors if the bytes are not a PNG.
pub fn png_dimensions(bytes: &[u8]) -> Result<(u32, u32), AppError> {
    unimplemented!()
}

/// `dir` is `paths::skins_dir()`.
pub async fn import(dir: &Path, source_png: &Path, name: &str, model: SkinModel) -> Result<SkinEntry, AppError> {
    unimplemented!()
}

/// Newest first.
pub async fn list(dir: &Path) -> Result<Vec<SkinEntry>, AppError> {
    unimplemented!()
}

pub async fn rename(dir: &Path, id: &str, name: &str) -> Result<SkinEntry, AppError> {
    unimplemented!()
}

pub async fn set_model(dir: &Path, id: &str, model: SkinModel) -> Result<SkinEntry, AppError> {
    unimplemented!()
}

pub async fn delete(dir: &Path, id: &str) -> Result<(), AppError> {
    unimplemented!()
}

pub async fn read_png(dir: &Path, id: &str) -> Result<Vec<u8>, AppError> {
    unimplemented!()
}
```

### Task A2: Download engine: proxy, offline mode, mirrors, multi-part, resume

**Files:**
- Create: `src-tauri/src/http.rs`
- Modify: `src-tauri/src/lib.rs` (`pub mod http;`; call `http::configure` at startup after loading config), `src-tauri/src/commands.rs` (`save_config` calls `http::configure`), `src-tauri/src/download/mod.rs`, `src-tauri/src/meta/manifest.rs`
- Modify (replace `reqwest::Client::builder()` with `crate::http::builder()`): `java/download.rs:168`, `install/mod.rs:165` and `:299`, `meta/manifest.rs:336`, `packs/import.rs:271`, `loaders/mod.rs:179`, and `client()` in `mods/mod.rs:129`

**Interfaces:**
- Consumes: `config::{LauncherConfig, MirrorRule}`.
- Produces in `http.rs`: `pub fn configure(config: &LauncherConfig)`, `pub fn builder() -> reqwest::ClientBuilder` (current user agent and timeouts plus the proxy if set), `pub fn is_offline() -> bool`, `pub fn mirrors() -> Vec<MirrorRule>`. State lives in a process-wide `RwLock`.
- Produces in `download/mod.rs`: `pub fn mirror_candidates(url: &str, rules: &[MirrorRule]) -> Vec<String>` (rewritten URLs in rule order, then the original last). `DownloadOptions` gains `multipart_min_bytes: u64` (default 8 MiB), `multipart_parts: usize` (default 4) and `mirrors: Vec<MirrorRule>` (default `http::mirrors()`); existing call sites keep compiling.

- [ ] **Step 1: Write the failing tests** (reuse the in-file test server; extend its responder to honour `Range` and to count requests):
  - `mirror_candidates_puts_mirrors_first_then_the_original`, `mirror_candidates_without_matching_rule_is_just_the_original`
  - `mirrors_are_ignored_for_jobs_without_an_expected_hash`
  - `bad_mirror_bytes_fall_back_to_the_original_url`
  - `large_file_downloads_in_parts_and_matches_hash` (server counts ranged requests; expect more than one)
  - `server_without_range_support_still_downloads_as_one_stream`
  - `partial_file_resumes_from_its_length` (server records the `Range` header it received)
  - `resume_with_wrong_bytes_restarts_once_and_succeeds`
  - `offline_mode_skips_files_that_are_already_valid` (server hit count stays 0)
  - `offline_mode_errors_for_a_missing_file` (message contains "Offline mode")
  - `builder_accepts_http_and_socks5_proxy_urls`
  - `manifest_in_offline_mode_uses_the_cache_without_network` (if the module's shape makes this hard, put the check at its single network entry point and test that)
  - `install_in_offline_mode_with_everything_cached_makes_no_requests` [Review Focus 5]
- [ ] **Step 2: Run the new tests and confirm they fail.**
- [ ] **Step 3: Implement `http.rs` and swap the seven builder sites.**
- [ ] **Step 4: Implement mirrors.** Mirrors apply only to jobs that carry an expected SHA-1 or SHA-512; try candidates in order; any hash mismatch or error moves to the next candidate, the original last.
- [ ] **Step 5: Implement multi-part.** For a job with a known size at or above `multipart_min_bytes`, send `Range: bytes=0-0`; on `206` with a `Content-Range` total, pre-size the `.part` file and download `multipart_parts` ranges at their own offsets, then run the normal hash check and rename. Anything else (no Range support, no size) uses the existing single-stream path.
- [ ] **Step 6: Implement resume (single-stream only).** If `<name>.part` exists and the server supports `Range`, continue from its length. If the final hash fails, delete the `.part` and retry once from zero. Multi-part downloads do not resume (say so in the module docs).
- [ ] **Step 7: Offline mode.** When `is_offline()`: a valid existing file is a success with no request; a missing file returns `AppError::message("Offline mode is on: <name> has not been downloaded yet")`; manifest loading goes straight to the cache.
- [ ] **Step 8: `cargo test` passes. Commit** `A2: download engine`.

### Task A3: Settings screens for downloads and the Time Machine default

**Files:**
- Create: `src/components/settings/DownloadSettings.tsx`
- Modify: `src/components/settings/SettingsSectionNav.tsx` (add section "Downloads" after Java), `src/pages/SettingsPage.tsx`, `src/components/settings/DataSettings.tsx`, `src/lib/config.ts` (types and wrappers if not yet complete), `src/i18n/en.ts`

**Interfaces:**
- Consumes: `getConfig()`, `saveConfig()` with the new fields `timeMachineScope` (`"modsAndConfigs" | "plusWorlds" | "everything"`), `downloadMirrors` (`{ from, to }[]`), `proxyUrl` (`string | null`), `offlineMode` (`boolean`).

- [ ] **Step 1: Downloads section.** A "Work offline" switch (saves instantly). A "Proxy" text field (label above, example placeholder `http://127.0.0.1:8080`, help text, validated on blur: must start with `http://`, `https://` or `socks5://`, or be empty). A "Mirrors" list: one row per rule with From and To inputs and a remove icon button, plus an "Add mirror" secondary button, and help text saying mirrors are only used for files that are checked against a hash. Proxy and mirrors follow the Java section's draft-and-save-bar pattern.
- [ ] **Step 2: Data section.** A "Time Machine default" segmented control with three levels and one line of help under each: "Mods and configs only", "Mods, configs and recent worlds", "Everything, always". Saves instantly.
- [ ] **Step 3: Verify.** `npm run build` passes. Manual checklist for the owner: toggle offline, save a proxy, add and remove a mirror, switch the Time Machine level, restart the app and confirm everything persisted; keyboard-only pass through the new controls; dark and light, all three colour directions.
- [ ] **Step 4: Commit** `A3: settings for downloads and Time Machine default`.

### Task A4: Crash Doctor engine

**Files:**
- Create: `src-tauri/src/crash_doctor/mod.rs`, `src-tauri/src/crash_doctor/rules.json` (embedded with `include_str!`), fixtures `src-tauri/tests/fixtures/crash/*.log`
- Modify: `src-tauri/src/lib.rs`

**Interfaces:**
- Produces:

```rust
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Severity { Error, Warning }

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Fix {
    RaiseMemory { to_mb: u32 },
    UseJava { major: i32 },
    InstallMod { project: String },
    DisableMod { file_name: String },
    OpenJavaSettings,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub id: String,
    pub severity: Severity,
    pub title: String,
    pub explanation: String,
    pub evidence: String,
    pub fix: Option<Fix>,
}

pub struct DiagnoseInput<'a> {
    pub log: &'a str,
    pub crash_report: Option<&'a str>,
    pub memory_max_mb: u32,
    pub installed_mods: &'a [String],
}

pub fn diagnose(input: &DiagnoseInput) -> Vec<Finding>
```

Rules are data: each entry in `rules.json` has `id`, `severity`, `pattern` (a `regex` pattern), `title`, `explanation` (plain English, no blame, says what to do) and an optional `fix` template. Findings come back errors first, then in rule order, with `evidence` set to the first matching line (trimmed to 200 characters).

- [ ] **Step 1: Write the failing tests** (one fixture log per rule; fixtures are short realistic excerpts):
  - `out_of_memory_suggests_doubling_memory_capped_at_16384_in_steps_of_512` (4096 becomes 8192; 12000 becomes 16384; 5000 becomes 10000 rounded to 10240)
  - `wrong_java_reads_the_class_file_version` (class file version 65 gives Java 21, 61 gives 17, 52 gives 8: version minus 44)
  - `missing_fabric_api_suggests_installing_fabric_api`
  - `mixin_failure_names_the_mod_and_finds_its_file` (fix is `DisableMod` with the real file name when an installed file contains the mod id, case-insensitive; no fix when none does)
  - `old_graphics_driver_error_gives_an_explanation_without_a_fix`
  - `clean_log_gives_no_findings`
  - `crash_report_text_is_searched_too`
  - `five_megabyte_log_with_one_match_returns_that_one_finding`
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement `diagnose` and write `rules.json` with these five rules:** out of memory (`java.lang.OutOfMemoryError`); wrong Java (`UnsupportedClassVersionError`, or the phrase "compiled by a more recent version of the Java Runtime" with `class file version (\d+)`); missing Fabric API (a line mentioning `fabric-api` or `fabric api` together with `missing` or `requires`); Mixin failure (`Mixin apply for mod (\S+) failed`); graphics driver (`GLFW error 65542`, `driver does not appear to support OpenGL`, or `Pixel format not accelerated`).
- [ ] **Step 4: Note for the owner.** The Fabric API and Mixin wording was written from memory. Replace those two fixtures with excerpts of a real crash log the first time you get one, and tighten the patterns to match.
- [ ] **Step 5: `cargo test crash_doctor` passes. Commit** `A4: crash doctor engine`.

### Task A5: Crash Doctor wiring and panel

**Files:**
- Modify: `src-tauri/src/crash_doctor/mod.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`
- Create: `src/lib/crashDoctor.ts`, `src/components/instances/CrashDoctorPanel.tsx`
- Modify: `src/components/instances/GameLogPanel.tsx` or the Logs tab component, `src/i18n/en.ts`, the place that listens for `game-exited`

**Interfaces:**
- Produces: `pub async fn read_run_files(game_dir: &Path) -> (String, Option<String>)` (the last 2 MiB of `logs/latest.log`, and the newest file in `crash-reports/` only if modified within the last 10 minutes); command `diagnose_last_run(instance_id: String) -> Result<Vec<Finding>, AppError>`; TypeScript `diagnoseLastRun(instanceId): Promise<Finding[]>` and the matching `Finding` and `Fix` types.

- [ ] **Step 1: Write the failing tests** for `read_run_files`: `huge_log_returns_only_the_last_two_mib_ending_with_the_final_line`; `stale_crash_report_is_ignored` (use `File::set_modified`); `missing_files_give_empty_results`.
- [ ] **Step 2: Implement `read_run_files` and the command.** The command builds `DiagnoseInput` from those files, the instance's `memory_max` and `mods::list_installed` file names.
- [ ] **Step 3: Frontend.** On `game-exited` with a non-zero code, call `diagnoseLastRun`. If findings exist, show a toast "The game stopped unexpectedly" with a "Find out why" action opening the instance's Logs tab. At the top of that tab show `CrashDoctorPanel`: each finding shows its title, the explanation, a collapsed evidence line, and one fix button where there is a fix: `raiseMemory` updates the instance's max memory; `disableMod` calls the existing mod-enabled command; `installMod` opens the Browse mods page with the project name searched (add `?q=` support if the page lacks it); `openJavaSettings` opens the instance's Java settings. With no findings show "No known problem found" and a Copy error details button.
- [ ] **Step 4: Verify.** `cargo test` and `npm run build` pass. Manual checklist: add a fake `OutOfMemoryError` line to an instance's `latest.log`, run the diagnose command from the Logs tab, press the fix and confirm the memory value changed.
- [ ] **Step 5: Commit** `A5: crash doctor wiring and panel`.

### Task A6: Desktop shortcuts

**Files:**
- Create: `src-tauri/src/shortcut.rs`
- Modify: `src-tauri/src/lib.rs`, `src-tauri/src/commands.rs`, `src-tauri/tauri.conf.json` (main window `"visible": false`), `src/components/instances/InstanceActionsMenu.tsx`, `src/lib/instances.ts`, `src/i18n/en.ts`

**Interfaces:**
- Produces: `pub fn parse_launch_arg(args: &[String]) -> Option<String>` (accepts `--launch <id>` and `--launch=<id>`; the id must parse as a UUID, otherwise `None`); `pub fn shortcut_file_name(instance_name: &str) -> String` (removes characters illegal in Windows file names, trims dots and spaces, at most 60 characters, falls back to `Minecraft instance`, ends in `.lnk`); `pub async fn create(instance: &Instance, folder: &Path) -> Result<PathBuf, AppError>`; command `create_instance_shortcut(instance_id: String) -> Result<String, AppError>` (writes to `dirs::desktop_dir()` and returns the path).

- [ ] **Step 1: Write the failing tests:** `parse_launch_arg_accepts_both_forms`; `parse_launch_arg_rejects_a_non_uuid`; `parse_launch_arg_returns_none_without_the_flag`; `shortcut_file_name_strips_illegal_characters`; `shortcut_file_name_falls_back_when_empty`.
- [ ] **Step 2: Implement.** Creating the `.lnk`: try the `mslnk` crate (`cargo add mslnk`) first and open the result by hand to confirm it works; if it does not, run `powershell -NoProfile` with the `WScript.Shell` COM object, passing every value through environment variables (never string-pasted names) and the `CREATE_NO_WINDOW` flag. The shortcut targets the current `atomicmc.exe` with arguments `--launch <id>` and the launcher's icon.
- [ ] **Step 3: Headless launch in `lib.rs`.** Register `tauri-plugin-single-instance` first. At startup, if `--launch` is present: keep the window hidden, launch with the default account through `launch::launch_instance`, and call `app.exit(0)` when `game-exited` arrives. If launching fails, show the main window and open that instance's page. Without the flag, show the window as normal. When another copy is already running, the plugin callback does the same with its arguments (launch headless, or focus the window).
- [ ] **Step 4: UI.** "Create desktop shortcut" in the instance actions menu; toast "Shortcut added to your desktop".
- [ ] **Step 5: Verify.** `cargo test` and `npm run build` pass. Manual checklist: create the shortcut, double-click it with the launcher closed (no launcher window appears, the game starts, the process ends after the game closes); repeat with the launcher already open.
- [ ] **Step 6: Commit** `A6: desktop shortcuts`.

### Task A7: Cross-instance sharing

**Files:**
- Create: `src-tauri/src/sharing/mod.rs`, `src/lib/sharing.ts`, `src/components/instances/InstanceSharingSettings.tsx`
- Modify: `src-tauri/src/lib.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/launch/mod.rs`, `src-tauri/src/instance/mod.rs` (`delete` and `duplicate`), `src/components/instances/InstanceSettingsPanel.tsx`, `src/components/instances/InstancePageHeader.tsx` ("Shared" badge), `src/i18n/en.ts`

**Interfaces:**
- Produces:

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SharedItem { Saves, ResourcePacks, ShaderPacks, Options, Servers }

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncGroup { pub id: String, pub name: String, pub items: Vec<SharedItem>, pub members: Vec<String> }

pub async fn list(file: &Path) -> Result<Vec<SyncGroup>, AppError>
pub async fn create_group(file: &Path, name: &str, items: Vec<SharedItem>) -> Result<SyncGroup, AppError>
pub async fn join(file: &Path, shared_dir: &Path, instances_dir: &Path, group_id: &str, instance_id: &str) -> Result<(), AppError>
pub async fn leave(file: &Path, shared_dir: &Path, instances_dir: &Path, instance_id: &str) -> Result<(), AppError>
pub async fn delete_group(file: &Path, shared_dir: &Path, instances_dir: &Path, group_id: &str) -> Result<(), AppError>
pub fn conflicting_running_instance(groups: &[SyncGroup], instance_id: &str, running: &[String]) -> Option<String>
pub async fn before_launch(file: &Path, shared_dir: &Path, instances_dir: &Path, instance_id: &str) -> Result<(), AppError>
pub async fn after_exit(file: &Path, shared_dir: &Path, instances_dir: &Path, instance_id: &str) -> Result<(), AppError>
```

Folder items (`Saves`, `ResourcePacks`, `ShaderPacks`) are shared through an NTFS junction (the `junction` crate) from `minecraft/saves`, `minecraft/resourcepacks`, `minecraft/shaderpacks` to `<shared>/<group id>/<item>`. File items (`Options` is `options.txt`, `Servers` is `servers.dat`) are copied: `before_launch` copies the newer of shared and instance into the instance, `after_exit` copies the instance file into shared (newest wins by modified time). Commands: `list_sync_groups`, `create_sync_group(name, items)`, `set_instance_sync(instance_id, group_id: Option<String>)` (joins or leaves), `delete_sync_group(group_id)`.

- [ ] **Step 1: Write the failing tests** (tempdirs; junction tests are `#[cfg(windows)]`):
  - `first_member_seeds_the_shared_folder`
  - `second_member_with_same_named_world_keeps_shared_and_renames_its_own` (renamed to `<name> (from <instance name>)`)
  - `leaving_copies_shared_content_back_as_a_real_folder`
  - `deleting_a_group_unlinks_every_member_without_losing_content`
  - `conflicting_running_instance_finds_a_member_sharing_a_folder_item` and `..._ignores_groups_that_only_share_file_items`
  - `launch_is_refused_while_another_member_runs` (message names the other instance and says to close it first) [Review Focus 1]
  - `file_items_sync_newest_wins`
  - in `instance/mod.rs`: `deleting_an_instance_with_a_junction_keeps_the_shared_content` and `duplicating_an_instance_skips_junctions_and_the_clone_joins_no_group` [Review Focus 2]
- [ ] **Step 2: Run and confirm failure.**
- [ ] **Step 3: Implement the module and the `instance` changes** (`delete` removes a junction itself, never its target; `copy_dir` skips junctions and symlinks). Hook `before_launch` and the guard into `launch_instance`, and `after_exit` into the game-exited path.
- [ ] **Step 4: UI.** In the instance Settings tab add a "Sharing" section: a select of groups plus "None", a "New group" dialog (name, and checkboxes for the five items with one line of help each: for example "Saves: worlds are shared, so only one of these instances can run at a time"), and a "Shared" badge in the instance header.
- [ ] **Step 5: Verify.** `cargo test` and `npm run build` pass. Manual checklist: share saves between two instances, create a world in one, see it in the other; try to run both at once and read the message; delete one instance and confirm the other still has its worlds.
- [ ] **Step 6: Commit** `A7: cross-instance sharing`.

### Task A8: Ely.by and authlib-injector accounts

**Files:**
- Create: `src-tauri/src/auth/authlib.rs`, `src-tauri/src/auth/tokens.rs`, `src/components/accounts/AddAuthlibAccountSlideOver.tsx`
- Modify: `src-tauri/src/auth/mod.rs`, `src-tauri/src/launch/mod.rs`, `src-tauri/src/commands.rs`, `src/lib/accounts.ts`, `src/components/accounts/AccountRow.tsx`, `src/pages/AccountsPage.tsx`, `src/i18n/en.ts`

**Interfaces:**
- Produces in `auth/mod.rs`: `AccountType::Authlib` (serialized `"authlib"`) and `AccountData::Authlib { api_root: String }`; existing offline accounts and the `accounts.json` shape stay unchanged.
- Produces in `auth/tokens.rs`: `pub trait TokenStore { fn get(&self, key: &str) -> Result<Option<String>, AppError>; fn set(&self, key: &str, value: &str) -> Result<(), AppError>; fn delete(&self, key: &str) -> Result<(), AppError>; }`, `pub struct MemoryTokenStore` (tests) and `pub struct CredentialManagerStore` (the `keyring` crate, service name `AtomicMC`). Tokens are **never** written to `accounts.json`.
- Produces in `auth/authlib.rs`:

```rust
pub const ELY_BY_API_ROOT: &str = "https://authserver.ely.by/api/authlib-injector";
pub struct AuthlibSession { pub access_token: String, pub profile_id: String, pub profile_name: String }
pub async fn login(client: &reqwest::Client, api_root: &str, username: &str, password: &str, client_token: &str) -> Result<AuthlibSession, AppError>
pub async fn refresh(client: &reqwest::Client, api_root: &str, access_token: &str, client_token: &str) -> Result<AuthlibSession, AppError>
pub async fn ensure_injector(client: &reqwest::Client, tools_dir: &Path) -> Result<PathBuf, AppError>
```

  `login` and `refresh` use the Yggdrasil endpoints `<api_root>/authserver/authenticate` and `<api_root>/authserver/refresh`. `ensure_injector` reads the official artifact list (`https://authlib-injector.yushi.moe/artifact/latest.json`), downloads the jar into `tools_dir` and verifies the SHA-256 it lists, deleting the file on a mismatch. Command: `add_authlib_account(api_root: String, username: String, password: String) -> Result<Account, AppError>`. The account's UUID is the profile id formatted with dashes.

- [ ] **Step 0: Verify the two URLs by fetching them** (they must return JSON: the API root with a `meta` object, the artifact list with a download URL and checksums). If either does not, stop and report.
- [ ] **Step 1: Write the failing tests** (a local mock HTTP server, same style as the download tests): `login_parses_the_session_and_sends_the_expected_body`; `login_failure_returns_a_plain_message_that_does_not_echo_the_password`; `refresh_returns_a_new_token`; `tokens_never_appear_in_accounts_json`; `injector_with_wrong_sha256_is_rejected_and_deleted`; `launch_command_for_an_authlib_account_starts_with_the_javaagent_and_uses_the_token`; all existing offline launch tests still pass unchanged.
- [ ] **Step 2: Implement.** Two-factor accounts type the code after the password separated by a colon (Ely.by's rule): say so in the UI help text. When launching an authlib account, refresh the token first; if refreshing fails, return "Sign in to this account again" and offer a re-login in the UI.
- [ ] **Step 3: UI.** In Accounts add an "Add Ely.by account" slide-over (username or email, password with show/hide, optional two-factor code, a "More options" disclosure with a custom API root) and an "Ely.by" badge on the row.
- [ ] **Step 4: Verify.** `cargo test` and `npm run build` pass. Manual checklist for the owner: sign in with a real Ely.by account, launch, and check the skin shows in singleplayer.
- [ ] **Step 5: Commit** `A8: Ely.by and authlib accounts`.

> **Merge point.** The owner merges `agent-b` into `main` (see "How the two agents work"). Run `cargo test` once to confirm everything passes together.

### Task A9: Time Machine wiring

**Files:**
- Create: `src-tauri/src/snapshots.rs` (the glue; named differently so it never clashes with Track B's folder)
- Modify: `src-tauri/src/lib.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/launch/mod.rs` (game-exited path)

**Interfaces:**
- Consumes: `time_machine::{create, list, restore, delete, usage_bytes, prune, Scope, SnapshotReason, SnapshotInfo, Retention}`; `paths::time_machine_dir()`.
- Produces: `pub async fn resolve_scope(instance: &Instance, config: &LauncherConfig) -> Scope` (the instance override, otherwise the config default); `pub async fn auto_snapshot(app: &tauri::AppHandle, instance_id: &str, reason: SnapshotReason, label: &str)` (never returns an error: failures are logged and emitted as the event `time-machine-warning` with `{ instanceId, message }`; skips if a `BeforeChange` snapshot for the same instance exists from the last 60 seconds; runs `prune` with `Retention::default()` afterwards); commands `list_snapshots(instance_id)`, `create_snapshot(instance_id, label)`, `restore_snapshot(instance_id, snapshot_id)`, `delete_snapshot(instance_id, snapshot_id)`, `time_machine_usage(instance_id) -> u64`. Snapshot `meta` is `{ "mcVersion", "loader", "loaderVersion" }` taken from the instance.

- [ ] **Step 1: Write the failing tests:** `instance_scope_overrides_the_config_default`; `restore_puts_mc_version_and_loader_back_on_the_instance`; `restore_is_refused_while_the_instance_is_running` (message contains "running") [Review Focus 3]; `auto_snapshot_failure_does_not_fail_the_caller`; `auto_snapshot_is_debounced_to_one_per_minute_per_instance`.
- [ ] **Step 2: Implement the glue and register the commands.**
- [ ] **Step 3: Hook points.** Call `auto_snapshot` with `BeforeChange` before `install_mod`, `remove_mod` and `set_mod_enabled`, and before `update_instance` when the Minecraft version, loader or loader version changes. Call it with `GameExit` when a game ends and the effective scope is `PlusWorlds` or `Everything`.
- [ ] **Step 4: `cargo test` passes. Commit** `A9: time machine wiring`.

### Task A10: Time Machine screen

**Files:**
- Create: `src/lib/timeMachine.ts`, `src/components/instances/TimeMachinePanel.tsx`, `src/components/instances/TimelineScrubber.tsx`, `src/components/instances/RestoreSnapshotDialog.tsx`
- Modify: `src/components/instances/InstanceTabNav.tsx` (new "Time Machine" item, after Screenshots and before Logs), `src/pages/InstancePage.tsx`, `src/components/instances/InstanceSettingsPanel.tsx` (per-instance scope), `src/components/instances/CrashDoctorPanel.tsx` (link "Undo recent changes in Time Machine"), `src/i18n/en.ts`

**Interfaces:**
- Consumes: the A9 commands. Produces: typed wrappers `listSnapshots`, `createSnapshot`, `restoreSnapshot`, `deleteSnapshot`, `timeMachineUsage`, and the `SnapshotInfo` type.

- [ ] **Step 1: Screen.** Top: a horizontal scrubber (the existing slider, one stop per snapshot, oldest on the left) with the selected snapshot's details card under it: label, when, why it was taken (in words), size, worlds included, and a primary "Restore" button (the only primary on the view). Below: the full list of snapshots grouped by day, each with delete. A "Create snapshot now" secondary button. A scope control (segmented, three levels plus "Use launcher default") with the disk use shown beside it ("Using 1.2 GB"). All states per `DESIGN.md`; the empty state explains what gets saved automatically.
- [ ] **Step 2: Restore dialog.** Title names the snapshot; body says a safety snapshot is made first so the restore can be undone; Cancel has focus; disabled with a message while the instance is running.
- [ ] **Step 3: Listen for `time-machine-warning`** and show a calm toast.
- [ ] **Step 4: Verify.** `npm run build` passes. Manual checklist: install a mod (a snapshot appears), remove a mod, restore the earlier snapshot and see the mod return; change the scope; try to restore while the game runs.
- [ ] **Step 5: Commit** `A10: time machine screen`.

### Task A11: Skin library screen and applying skins to offline accounts

**Files:**
- Create: `src-tauri/src/skin_apply.rs`, `src/lib/skins.ts`, `src/components/accounts/SkinsSection.tsx`, `src/components/accounts/SkinCard.tsx`
- Modify: `src-tauri/src/lib.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/launch/mod.rs`, `src/pages/AccountsPage.tsx` (new "Skins" section under the accounts list), `src/i18n/en.ts`

**Interfaces:**
- Consumes: `skins::{import, list, rename, set_model, delete, read_png}`, `paths::skins_dir()`, `paths::skin_assignments_file()`, and the existing resource-pack enable function in `extras::packs`.
- Produces in `skin_apply.rs`: `pub async fn assign(file: &Path, account_uuid: &str, skin_id: Option<&str>) -> Result<(), AppError>`; `pub async fn assigned(file: &Path, account_uuid: &str) -> Result<Option<String>, AppError>`; `pub async fn write_skin_pack(game_dir: &Path, client_jar: &Path, skin_png: &[u8]) -> Result<(), AppError>`; `pub async fn remove_skin_pack(game_dir: &Path) -> Result<(), AppError>`. Commands: `list_skins`, `import_skin(path, name, model)`, `rename_skin`, `set_skin_model`, `delete_skin`, `read_skin_png(id) -> Vec<u8>`, `set_account_skin(account_uuid, skin_id: Option<String>)`.

How applying works (**this is the riskiest step in the plan; see the manual check**): the vanilla game shows a default skin for offline accounts, so before launching an offline account that has a skin assigned, write a resource pack named `AtomicMC Skin` into `minecraft/resourcepacks/` that overrides **every default skin texture found in that version's client jar**, then enable it with the existing pack-enable code. Default skin textures are PNG files under `assets/minecraft/textures/entity/` (any depth) whose file name is one of `steve`, `alex`, `ari`, `efe`, `kai`, `makena`, `noor`, `sunny`, `zuri`; scanning the jar means no path has to be hard-coded per version. `pack.mcmeta` takes its `pack_format` from the jar's `version.json` (`pack_version` can be a number or an object; fall back to `1`, the game still loads an out-of-date pack that is enabled). With no skin assigned, remove the pack and disable it.

- [ ] **Step 1: Write the failing tests** (build a tiny jar in memory with the `zip` crate): `skin_pack_overrides_only_default_skin_textures_found_in_the_jar`; `pack_format_is_read_from_a_numeric_pack_version`; `pack_format_is_read_from_an_object_pack_version`; `pack_format_falls_back_to_one`; `assign_and_unassign_round_trip`; `removing_the_assignment_removes_the_pack`.
- [ ] **Step 2: Implement, and call it from `launch_instance` for offline accounts only.**
- [ ] **Step 3: Skins section UI.** A grid of skin cards: a flat front view of the skin drawn on a canvas from the PNG (pixelated scaling), name, model (Classic or Slim), a card menu (Rename, Change model, Delete), an "Import skin" secondary button (the dialog plugin, `.png` only, 64x64 or 64x32 stated in the help text) and a "Use for" select listing the offline accounts. Help text says skins show only to you unless the account is an Ely.by account. All list states per `DESIGN.md`.
- [ ] **Step 4: Verify.** `cargo test` and `npm run build` pass. **MANUAL CHECK (owner):** import a recognisable skin, assign it to an offline account, launch a singleplayer world and look at your own character in third person (F5). If the skin does not appear, stop and report which Minecraft version you tried. The fallback is a local authlib-injector skin server, which this plan does not cover.
- [ ] **Step 5 (optional, only after the manual check passes): 3D preview.** Run `npm install skinview3d` (the one new dependency in this task), then add a turntable preview in a skin's detail dialog, respecting the Reduce animations setting.
- [ ] **Step 6: Commit** `A11: skin library`.

### Task A12: Release trust

**Files:**
- Create: `scripts/release-hash.ps1`, `docs/signing.md`
- Modify: `README.md`

- [ ] **Step 1: `scripts/release-hash.ps1`.** Takes the installer path, writes `SHA256SUMS.txt` next to it using `Get-FileHash -Algorithm SHA256`, in the format `<hash>  <file name>`. Verify on any sample file and compare with `certutil -hashfile <file> SHA256`.
- [ ] **Step 2: README section "Official download".** One URL (the GitHub Releases page), how to check the hash (`Get-FileHash`), and the sentence that AtomicMC is only distributed there.
- [ ] **Step 3: `docs/signing.md`.** Explains why Windows SmartScreen warns about new unsigned apps, that the first releases are unsigned on purpose, and exactly where a certificate would plug in later (`bundle.windows` signing settings in `tauri.conf.json`). No prices claimed; the owner checks current options before buying.
- [ ] **Step 4 (owner, not the agent): the updater key.** `tauri.conf.json` still contains `REPLACE_WITH_YOUR_UPDATER_PUBLIC_KEY`. Run `npx tauri signer generate -w <path outside the repo>` and paste the **public** key into `plugins.updater.pubkey`. Never commit the private key. Without this, auto-update cannot work.
- [ ] **Step 5: Commit** `A12: release trust`.

---

## Track B (the second agent)

Work only in `..\AtomicMC-agentb` on branch `agent-b`. Edit only inside `src-tauri/src/time_machine/` and `src-tauri/src/skins/`. Keep every public signature in the stubs. Add no dependencies (`sha2`, `uuid`, `serde_json`, `tokio`, `zip`, `tempfile` already exist). Run tests with `cargo test time_machine` and `cargo test skins` from `src-tauri/`.

### Task B1: Time Machine engine

**Files:**
- Modify: `src-tauri/src/time_machine/mod.rs` (bodies only), plus private sub-modules you add under `src-tauri/src/time_machine/` (for example `store.rs`, `manifest.rs`)

**Design (decided; do not change):**
- Layout: `<store_dir>/<instance_id>/objects/<first two hex>/<sha256 hex>` holds file contents once each; `<store_dir>/<instance_id>/snapshots/<id>.json` holds a manifest (the `SnapshotInfo` fields plus one entry per file: relative path with `/` separators, SHA-256, size, modified time in ms, and the world name if the file belongs to a world).
- What each scope covers, relative to `game_dir`: `ModsAndConfigs` is `mods/`, `config/`, `options.txt`. `PlusWorlds` adds each folder in `saves/` that has changed since that world's previous snapshot (compare each file's size and modified time with the previous manifest's record; a world with no earlier snapshot counts as changed; unchanged worlds are simply left out). `Everything` adds every world folder.
- Junctions and symlinks are **never followed**: they are skipped, wherever they appear.
- `restore` first calls `create` with `BeforeRestore` and the snapshot's own scope, then makes the managed paths match the snapshot: `mods/`, `config/` and `options.txt` end up exactly as snapshotted (files added since are deleted, missing files come back, files whose hash already matches are left alone), and each world in the snapshot has its folder replaced. Worlds not in the snapshot are untouched. Files are written to a temporary name and renamed into place. A failure part-way returns an error and the `BeforeRestore` snapshot is the way back. Returns the restored `SnapshotInfo`.
- `prune`: delete the oldest snapshots beyond `max_snapshots`; for each world keep that world's entries only in the newest `snapshots_per_world` snapshots (remove it from older manifests); a snapshot left with no files is deleted; then delete every object no manifest references.
- `usage_bytes` is the sum of object sizes on disk for that instance. Ids are `<created_ms>-<first 4 chars of a uuid>`. A manifest that cannot be read is skipped with a `tracing::warn!`, never a failure. Calls for the same instance are serialized with a per-instance `tokio::sync::Mutex` kept in a static map. Hashing and copying large files runs in `spawn_blocking` and streams; nothing reads a whole world into memory.

- [ ] **Step 1: Write the failing tests** (tempdirs):
  - `modsandconfigs_captures_only_mods_config_and_options`
  - `identical_content_is_stored_once` (two snapshots, same files: object count equals file count)
  - `restore_round_trip_brings_back_a_removed_mod_and_removes_an_added_one`
  - `restore_makes_a_beforerestore_snapshot_first`
  - `restore_leaves_files_with_matching_hashes_untouched` (modified time unchanged)
  - `plusworlds_includes_only_changed_worlds`
  - `everything_includes_all_worlds`
  - `restore_replaces_only_the_worlds_in_the_snapshot`
  - `junctions_and_symlinks_are_skipped` (skip the test quietly if the OS refuses to create the link) [Review Focus 2]
  - `prune_keeps_the_newest_thirty_and_five_per_world`
  - `prune_deletes_objects_no_manifest_uses`
  - `usage_counts_each_object_once`
  - `list_is_newest_first_and_skips_a_corrupt_manifest`
  - `concurrent_creates_on_one_instance_do_not_corrupt_the_store`
  - `unicode_and_space_paths_round_trip`
  - `restore_into_a_locked_file_returns_an_error_and_keeps_the_beforerestore_snapshot` (open the file for exclusive write on Windows) [Review Focus 3]
- [ ] **Step 2: Run `cargo test time_machine` and confirm failure.**
- [ ] **Step 3: Implement, smallest first:** object store and manifest, then `create` for `ModsAndConfigs`, `list`, `restore`, `delete`, `usage_bytes`, then the world scopes, then `prune`.
- [ ] **Step 4: `cargo test time_machine` passes with no warnings from your files. Commit** `B1: time machine engine`.

### Task B2: Skin library engine

**Files:**
- Modify: `src-tauri/src/skins/mod.rs` (bodies only), plus private sub-modules if wanted

**Design (decided; do not change):**
- Storage: `<dir>/<id>.png` plus `<dir>/skins.json` (a JSON array of `SkinEntry`), written to a temporary name and renamed so a crash never leaves a half-written index. Ids are UUIDs.
- `png_dimensions` reads the 8-byte PNG signature and the IHDR width and height (big-endian at bytes 16 to 24), with no new crate.
- `import` accepts only PNG files of exactly 64x64 or 64x32 and at most 1 MiB. Error messages are plain: "Skins must be PNG files of 64x64 or 64x32 pixels", "That file is not a PNG image", "That file is too large to be a skin". The name is trimmed and must be 1 to 32 characters.

- [ ] **Step 1: Write the failing tests** (build small PNG byte arrays in the tests by writing the signature and an IHDR chunk, no image crate needed): `png_dimensions_reads_64x64_and_64x32`; `png_dimensions_rejects_non_png_bytes`; `import_rejects_128x128_with_the_plain_message`; `import_rejects_a_file_over_one_mib`; `import_rejects_an_empty_or_too_long_name`; `import_copies_the_file_and_writes_the_index`; `list_is_newest_first`; `rename_and_set_model_update_the_entry`; `delete_removes_the_file_and_the_entry`; `read_png_returns_the_stored_bytes`; `unknown_id_is_a_plain_error`; `a_missing_index_means_an_empty_library`; `a_broken_index_is_an_error_that_keeps_the_pngs` (it must never silently delete skins).
- [ ] **Step 2: Run `cargo test skins` and confirm failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: `cargo test skins` passes. Commit** `B2: skin library engine`.

---

## Self-Review

- **Spec coverage:** Time Machine (B1, A9, A10, A3), Crash Doctor (A4, A5), local skin library (B2, A11), Ely.by (A8), sharing (A7), shortcuts (A6), downloads (A2, A3), trust (A12). All present.
- **Step scan:** every code step names its signature, file and test; bodies are left to the implementer except the two stubs, which are the contract.
- **Type consistency:** `Scope`, `SnapshotReason`, `SnapshotInfo`, `Retention.snapshots_per_world`, `SkinModel` and `SkinEntry` are defined once (A1) and used under the same names in B1, B2, A9, A10 and A11. `MirrorRule` is defined in `config.rs` (A1) and used in A2 and A3.
- **Review Focus:** each of the five items has a named test in A2, A7, A9 or B1.
- **Proportion:** the plan is longer than the spec but carries decisions the implementers cannot make alone (file ownership, signatures, algorithms for restore, prune and skin application); it contains no function bodies.
