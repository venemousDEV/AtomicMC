// Typed wrappers around the instance Tauri commands (create/list/get/update/
// delete/duplicate). Callers should always go through this module instead of
// calling `invoke` directly, so the shapes returned by Rust live in one place.

import { invoke } from "@tauri-apps/api/core";

import type { TimeMachineScope } from "@/lib/config";
import type { Loader } from "@/lib/loaders";

/** One game instance, as stored in `instances/<id>/instance.json` by Rust. */
export interface Instance {
  id: string;
  name: string;
  icon: string;
  group: string | null;
  mcVersion: string;
  /** Mod loader: "none", "fabric" or "quilt". */
  loader: string;
  /** The loader's version, or null for vanilla. */
  loaderVersion: string | null;
  javaPath: string | null;
  /** Free-form user notes shown on the instance card and Overview page. */
  notes: string;
  memoryMin: number;
  memoryMax: number;
  /** Extra JVM arguments, split by spaces at launch time. */
  jvmArgs: string;
  /** Extra environment variables for the game, one KEY=VALUE per line. */
  envVars: string;
  /** Command run before the game starts; failing it aborts the launch. */
  preLaunchCommand: string;
  /** Command run after the game exits; failures are only logged. */
  postExitCommand: string;
  /** When the instance was created, ms since the Unix epoch. */
  created: number;
  /** When it was last played, ms since epoch — or null if it never was. */
  lastPlayed: number | null;
  /** Total time played, in seconds (0 = never played). */
  playTime: number;
  /** Time Machine level for this instance; null follows the launcher default. */
  timeMachineScope?: TimeMachineScope | null;
}

/** Creates a new instance and returns the stored version from the backend. */
export function createInstance(input: {
  name: string;
  mcVersion: string;
  group?: string | null;
  icon?: string | null;
  /** Mod loader ("none"/"fabric"/"quilt"); defaults to vanilla. */
  loader?: Loader;
  /** Required when the loader is not "none". */
  loaderVersion?: string | null;
}): Promise<Instance> {
  return invoke<Instance>("create_instance", {
    name: input.name,
    mcVersion: input.mcVersion,
    group: input.group ?? null,
    icon: input.icon ?? null,
    loader: input.loader ?? "none",
    loaderVersion: input.loaderVersion ?? null,
  });
}

/** Lists every instance (the backend sorts by name). */
export function listInstances(): Promise<Instance[]> {
  return invoke<Instance[]>("list_instances");
}

/** Returns one instance by id. */
export function getInstance(id: string): Promise<Instance> {
  return invoke<Instance>("get_instance", { id });
}

/** Saves edits to an instance and returns the new stored version. */
export function updateInstance(instance: Instance): Promise<Instance> {
  return invoke<Instance>("update_instance", { instance });
}

/** Deletes an instance and its whole folder. */
export function deleteInstance(id: string): Promise<void> {
  return invoke<void>("delete_instance", { id });
}

/** Duplicates an instance (folder and all) and returns the new one. */
export function duplicateInstance(id: string, newName: string): Promise<Instance> {
  return invoke<Instance>("duplicate_instance", { id, newName });
}

/** Creates a desktop shortcut that launches one instance directly. */
export function createInstanceShortcut(id: string): Promise<string> {
  return invoke<string>("create_instance_shortcut", { instanceId: id });
}

/**
 * Opens a folder or file inside the instance's folder with the OS file
 * manager / default viewer, e.g. "minecraft/saves" or "minecraft/backups".
 */
export function openInstancePath(id: string, subPath: string): Promise<void> {
  return invoke<void>("open_instance_path", { instanceId: id, subPath });
}

// Instance icons: `instance.icon` holds "" (default), a built-in key (e.g.
// "grass", drawn by the frontend) or "custom" (an uploaded image stored in
// the instance folder, served back as a data: URL by read_instance_icon).

/** The value stored in `instance.icon` when an uploaded image is used. */
export const CUSTOM_ICON = "custom";

/** Copies a picked image file into the instance and uses it as the icon. */
export function setInstanceIcon(id: string, iconPath: string): Promise<Instance> {
  return invoke<Instance>("set_instance_icon", { id, iconPath });
}

/** Returns the custom icon as a data: URL, or null when there is none. */
export function readInstanceIcon(id: string): Promise<string | null> {
  return invoke<string | null>("read_instance_icon", { id });
}

/** Removes a custom icon (if any) and resets the instance to the default. */
export function clearInstanceIcon(id: string): Promise<Instance> {
  return invoke<Instance>("clear_instance_icon", { id });
}
