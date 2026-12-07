// Typed wrappers around the auto-update commands (check / download+install).
// The update feed and signing key are configured in tauri.conf.json; see
// README.md ("Publishing a release") for how the feed is produced.

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** One available update, as reported by the feed. */
export interface UpdateInfo {
  /** The new version (e.g. "0.2.0"). */
  version: string;
  /** Release notes from the feed ("" when there are none). */
  notes: string;
  /** The version this launcher is running now. */
  currentVersion: string;
}

/** Download progress carried by "update-progress" events. */
export interface UpdateProgress {
  /** Bytes received in the last chunk. */
  chunk: number;
  /** Total bytes, when the server reports one (null otherwise). */
  total: number | null;
}

/** Checks the update feed; null means "already on the latest version". */
export function checkForUpdate(): Promise<UpdateInfo | null> {
  return invoke<UpdateInfo | null>("check_for_update");
}

/**
 * Downloads, verifies (signature) and installs the update, then the launcher
 * restarts itself — so this promise typically never resolves normally.
 */
export function downloadAndInstallUpdate(): Promise<void> {
  return invoke<void>("download_and_install_update");
}

/** Listens for download progress while an update installs. */
export function onUpdateProgress(
  handler: (progress: UpdateProgress) => void,
): Promise<UnlistenFn> {
  return listen<UpdateProgress>("update-progress", (event) => handler(event.payload));
}

/**
 * Restarts the launcher, used by the "Restart to finish updating" dialog when
 * the installed update did not restart the process by itself.
 */
export function restartApp(): Promise<void> {
  return invoke<void>("restart_app");
}
