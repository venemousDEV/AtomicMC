// Typed wrappers around the instance Tauri commands (create/list/get/update/
// delete/duplicate). Callers should always go through this module instead of
// calling `invoke` directly, so the shapes returned by Rust live in one place.

import { invoke } from "@tauri-apps/api/core";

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
