// Typed wrappers around the Time Machine commands and its warning event.
// The snapshots themselves are managed by the Rust `time_machine` engine; the
// frontend only lists, creates, restores, deletes and asks for disk usage.

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { TimeMachineScope } from "@/lib/config";

/** Why a snapshot was taken. */
export type SnapshotReason =
  | "manual"
  | "beforeChange"
  | "gameExit"
  | "beforeRestore";

/** One stored snapshot, as returned by `list_snapshots` (newest first). */
export interface SnapshotInfo {
  id: string;
  /** When the snapshot was taken, ms since the Unix epoch. */
  createdMs: number;
  label: string;
  reason: SnapshotReason;
  /** How much of the game folder this snapshot covers. */
  scope: TimeMachineScope;
  /** Number of files recorded in the snapshot. */
  fileCount: number;
  /** Combined size of those files in bytes (each stored file counted once). */
  totalBytes: number;
  /** Names of the worlds included in the snapshot. */
  worlds: string[];
  /** Instance details stored at create time (`mcVersion`, `loader`, ...). */
  meta: unknown;
}

/** Emitted as "time-machine-warning" when an automatic snapshot fails. */
export interface TimeMachineWarningEvent {
  instanceId: string;
  message: string;
}

/** Lists one instance's snapshots, newest first. */
export function listSnapshots(instanceId: string): Promise<SnapshotInfo[]> {
  return invoke<SnapshotInfo[]>("list_snapshots", { instanceId });
}

/** Takes a named manual snapshot of one instance. */
export function createSnapshot(
  instanceId: string,
  label: string,
): Promise<SnapshotInfo> {
  return invoke<SnapshotInfo>("create_snapshot", { instanceId, label });
}

/** Restores one snapshot (a safety snapshot is made first). */
export function restoreSnapshot(
  instanceId: string,
  snapshotId: string,
): Promise<SnapshotInfo> {
  return invoke<SnapshotInfo>("restore_snapshot", { instanceId, snapshotId });
}

/** Deletes one snapshot and any files only it used. */
export function deleteSnapshot(
  instanceId: string,
  snapshotId: string,
): Promise<void> {
  return invoke<void>("delete_snapshot", { instanceId, snapshotId });
}

/** Real disk space used by one instance's snapshots, in bytes. */
export function timeMachineUsage(instanceId: string): Promise<number> {
  return invoke<number>("time_machine_usage", { instanceId });
}

/** Subscribes to automatic snapshot warnings; call the result to unsubscribe. */
export function onTimeMachineWarning(
  handler: (event: TimeMachineWarningEvent) => void,
): Promise<UnlistenFn> {
  return listen<TimeMachineWarningEvent>("time-machine-warning", (event) =>
    handler(event.payload),
  );
}
