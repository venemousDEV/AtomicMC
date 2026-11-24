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

/** How long the frontend keeps the version list in memory. */
const CACHE_TTL_MS = 5 * 60 * 1000;

let cached: { versions: McVersion[]; expiresAt: number } | null = null;
let inFlight: Promise<McVersion[]> | null = null;

/**
 * Calls the backend and returns every version from the Mojang manifest.
 * Repeated calls share one in-flight request and reuse a short-lived cache.
 */
export function listVersions(forceRefresh = false): Promise<McVersion[]> {
  if (!forceRefresh && cached !== null && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.versions);
  }
  // Reuse an active request even for a forced refresh. Starting a second
  // request could let an older response overwrite newer cached data.
  if (inFlight !== null) {
    return inFlight;
  }

  const request = invoke<McVersion[]>("list_versions")
    .then((versions) => {
      cached = { versions, expiresAt: Date.now() + CACHE_TTL_MS };
      return versions;
    })
    .finally(() => {
      if (inFlight === request) inFlight = null;
    });
  inFlight = request;
  return request;
}
