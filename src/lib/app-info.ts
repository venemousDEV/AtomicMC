// Typed wrapper around the `get_app_info` Tauri command.
// Keeping invoke calls in one place means every component calls the backend
// the same way, and TypeScript knows the shape of what comes back.

import { invoke } from "@tauri-apps/api/core";

/** Data the `get_app_info` backend command returns. */
export interface AppInfo {
  appName: string;
  appVersion: string;
  rootDir: string;
}
/** Calls the backend and returns the launcher's name, version and root folder. */
export async function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>("get_app_info");
}

/** Opens the launcher's data folder in the Windows file manager. */
export function openLauncherFolder(): Promise<void> {
  return invoke<void>("open_launcher_folder");
}

/** Opens the launcher's log folder (`<root>/logs`) in the Windows file manager. */
export function openLogsFolder(): Promise<void> {
  return invoke<void>("open_logs_folder");
}
