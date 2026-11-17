// Typed wrappers around the loader Tauri command, plus the loader names the
// UI shows. Callers should go through this module instead of `invoke`.

import { invoke } from "@tauri-apps/api/core";

/** The mod loaders the launcher supports (mirrors Rust's `Loader`). */
export const LOADERS = ["none", "fabric", "quilt"] as const;
export type Loader = (typeof LOADERS)[number];

/** Display name for the UI. */
export function loaderLabel(loader: Loader): string {
  switch (loader) {
    case "fabric":
      return "Fabric";
    case "quilt":
      return "Quilt";
    default:
      return "None (Vanilla)";
  }
}

/** How long the frontend keeps a loader version list in memory. */
const CACHE_TTL_MS = 10 * 60 * 1000;

/** Cached loader version lists, keyed by loader and Minecraft version. */
const versionCache = new Map<string, { versions: string[]; expiresAt: number }>();

/**
 * Lists the loader versions available for one Minecraft version, newest
 * first. A small network call to the loader's meta API.
 *
 * The list is kept for a few minutes, so opening a second dialog does not
 * ask the backend (and the loader's server) again.
 */
export function listLoaderVersions(loader: Loader, mcVersion: string): Promise<string[]> {
  const key = `${loader}:${mcVersion}`;
  const cached = versionCache.get(key);
  if (cached !== undefined && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.versions);
  }

  return invoke<string[]>("list_loader_versions", { loader, mcVersion }).then((versions) => {
    versionCache.set(key, { versions, expiresAt: Date.now() + CACHE_TTL_MS });
    return versions;
  });
}
