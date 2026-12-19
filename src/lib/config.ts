// Typed wrappers around the config commands (the global default settings).

import { invoke } from "@tauri-apps/api/core";

/** How much of an instance the Time Machine saves. */
export type TimeMachineScope = "modsAndConfigs" | "plusWorlds" | "everything";

/** Rewrites the start of a download address so a mirror can serve it. */
export interface MirrorRule {
  from: string;
  to: string;
}

/** The global default settings (defaults for newly created instances). */
export interface LauncherConfig {
  memoryMin: number;
  memoryMax: number;
  jvmArgs: string;
  /** Default Time Machine level for instances with no override. */
  timeMachineScope: TimeMachineScope;
  /** Mirror rules tried before the original download address. */
  downloadMirrors: MirrorRule[];
  /** Optional proxy (`http://`, `https://` or `socks5://`), or null. */
  proxyUrl: string | null;
  /** When true the launcher never downloads anything. */
  offlineMode: boolean;
}

/** Reads the global defaults; missing/broken files give the built-ins. */
export function getConfig(): Promise<LauncherConfig> {
  return invoke<LauncherConfig>("get_config");
}

/** Saves the global defaults. */
export function saveConfig(config: LauncherConfig): Promise<void> {
  return invoke<void>("save_config", { config });
}
