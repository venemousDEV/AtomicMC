// Typed wrappers around the install commands, plus the pure helpers the
// progress UI uses to turn raw progress events into a percentage.
// Callers go through this module instead of calling `invoke` directly.

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** One "install-progress" event, mirroring Rust's `InstallProgress`. */
export interface InstallProgress {
  /** "java-download", "java-extract", "client", "libraries", "natives",
   *  "natives-extract", "asset-index", "assets", "legacy-assets" or "done". */
  stage: string;
  filesDone: number;
  filesTotal: number;
  bytesDone: number;
  bytesTotal: number;
  /** Name of the most recently started file, if any. */
  currentFile: string | null;
}

/** The stages the installer normally runs, in order (see `install/mod.rs`
 *  and `java/download.rs`; a launch runs the Java stages first). Pack
 *  imports run the install stages, then the pack's own files. */
const STAGE_ORDER = [
  "java-download",
  "java-extract",
  "client",
  "libraries",
  "natives",
  "natives-extract",
  "asset-index",
  "assets",
  "legacy-assets",
  "pack-files",
] as const;

/** Short human wording for each stage id shown in the progress panel. */
export const STAGE_LABELS: Record<string, string> = {
  "java-download": "Downloading Java",
  "java-extract": "Unpacking Java",
  client: "Downloading the game jar",
  libraries: "Downloading libraries",
  natives: "Downloading native libraries",
  "natives-extract": "Unpacking native libraries",
  "asset-index": "Downloading the asset index",
  assets: "Downloading assets",
  "legacy-assets": "Copying legacy assets",
  "pack-files": "Downloading modpack files",
  export: "Building the export",
  done: "Finished",
};

/** Whether a version's client jar is already installed (backend check). */
export function isVersionInstalled(versionId: string): Promise<boolean> {
  return invoke<boolean>("is_version_installed", { versionId });
}

/** Installs a version; resolves when every file is on disk. */
export function installVersion(versionId: string): Promise<void> {
  return invoke<void>("install_version", { versionId });
}

/** Asks a running install to stop. The install promise then rejects. */
export function cancelInstall(versionId: string): Promise<void> {
  return invoke<void>("cancel_install", { versionId });
}

/** Subscribes to install progress events; call the result to unsubscribe. */
export function onInstallProgress(
  handler: (progress: InstallProgress) => void,
): Promise<UnlistenFn> {
  return listen<InstallProgress>("install-progress", (event) => handler(event.payload));
}

/** Clamps a number into 0..1. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** How far the current stage is, 0..1 (bytes when known, else file count). */
export function stageFraction(progress: InstallProgress): number {
  if (progress.bytesTotal > 0) {
    return clamp01(progress.bytesDone / progress.bytesTotal);
  }
  if (progress.filesTotal > 0) {
    return clamp01(progress.filesDone / progress.filesTotal);
  }
  return 0;
}

/**
 * Overall progress, 0..1. The installer reports one stage at a time and
 * stages differ wildly in size (the client jar is one file, assets are
 * thousands), so this is an estimate: every stage counts equally.
 */
export function overallFraction(progress: InstallProgress): number {
  if (progress.stage === "done") return 1;
  const index = (STAGE_ORDER as readonly string[]).indexOf(progress.stage);
  if (index < 0) return 0;
  return (index + stageFraction(progress)) / STAGE_ORDER.length;
}

/** Byte count as "1.2 MB" style text. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

/** Download speed as "1.2 MB/s" text. */
export function formatSpeed(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`;
}
