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

/**
 * Lists the loader versions available for one Minecraft version, newest
 * first. A small network call to the loader's meta API.
 */
export function listLoaderVersions(loader: Loader, mcVersion: string): Promise<string[]> {
  return invoke<string[]>("list_loader_versions", { loader, mcVersion });
}
