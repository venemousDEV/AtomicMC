// Typed wrapper around the `list_versions` Tauri command.

import { invoke } from "@tauri-apps/api/core";

/** One Minecraft version from the Mojang manifest. */
export interface McVersion {
  id: string;
  /** "release", "snapshot", or an older type like "old_alpha". */
  versionType: string;
  /** Release date, ISO format (e.g. "2024-12-03T11:14:52+00:00"). */
  releaseTime: string;
}

/** Calls the backend and returns every version from the Mojang manifest. */
export async function listVersions(): Promise<McVersion[]> {
  return invoke<McVersion[]>("list_versions");
}
