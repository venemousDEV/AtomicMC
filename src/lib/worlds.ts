// Typed wrappers around the world Tauri commands (list / backup / delete).
// Callers should always go through this module instead of calling `invoke`
// directly. Worlds live in the instance's `minecraft/saves` folder.

import { invoke } from "@tauri-apps/api/core";

/** One world (save) found in the instance's saves folder. */
export interface World {
  /** The world's folder name (what backup/delete take). */
  folder: string;
  /** Display name from level.dat (falls back to the folder name). */
  name: string;
  /** Total size of the world folder, in bytes. */
  size: number;
  /** Last played time (ms since epoch) or null when unknown. */
  lastPlayed: number | null;
  /** Game mode of the world ("Survival", "Creative", ...) or null. */
  gameMode: string | null;
}

/** Lists the worlds of one instance, sorted by name. */
export function listWorlds(instanceId: string): Promise<World[]> {
  return invoke<World[]>("list_worlds", { instanceId });
}

/** Zips a world into the instance's backups folder; returns the file name. */
export function backupWorld(instanceId: string, worldFolder: string): Promise<string> {
  return invoke<string>("backup_world", { instanceId, worldFolder });
}

/** Deletes a world folder for good. */
export function deleteWorld(instanceId: string, worldFolder: string): Promise<void> {
  return invoke<void>("delete_world", { instanceId, worldFolder });
}

/** Returns a world's icon.png as a data: URL (empty when it has no icon). */
export function readWorldIcon(instanceId: string, worldFolder: string): Promise<string> {
  return invoke<string>("read_world_icon", { instanceId, worldFolder });
}

/** Formats a byte count as KB/MB for the world list. */
export function formatWorldSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
