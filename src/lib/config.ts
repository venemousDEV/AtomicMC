// Typed wrappers around the config commands (the global default settings).

import { invoke } from "@tauri-apps/api/core";

/** The global default settings (defaults for newly created instances). */
export interface LauncherConfig {
  memoryMin: number;
  memoryMax: number;
  jvmArgs: string;
}

/** Reads the global defaults; missing/broken files give the built-ins. */
export function getConfig(): Promise<LauncherConfig> {
  return invoke<LauncherConfig>("get_config");
}

/** Saves the global defaults. */
export function saveConfig(config: LauncherConfig): Promise<void> {
  return invoke<void>("save_config", { config });
}
