// Typed wrappers around the screenshot Tauri commands (list / read / delete).
// Callers should always go through this module instead of calling `invoke`
// directly. Screenshots live in the instance's `minecraft/screenshots` folder.

import { invoke } from "@tauri-apps/api/core";

/** One screenshot found in the instance's screenshots folder. */
export interface Screenshot {
  /** File name (e.g. "2026-11-14_10.30.00.png"). */
  name: string;
  /** File size, in bytes. */
  size: number;
  /** Modification time, ms since epoch (0 when unknown). */
  modified: number;
}

/** Lists the screenshots of one instance, newest first. */
export function listScreenshots(instanceId: string): Promise<Screenshot[]> {
  return invoke<Screenshot[]>("list_screenshots", { instanceId });
}

/** Returns one screenshot as a data: URL for an <img> element. */
export function readScreenshot(instanceId: string, name: string): Promise<string> {
  return invoke<string>("read_screenshot", { instanceId, name });
}

/** Deletes one screenshot for good. */
export function deleteScreenshot(instanceId: string, name: string): Promise<void> {
  return invoke<void>("delete_screenshot", { instanceId, name });
}
