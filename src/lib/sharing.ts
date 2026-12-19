// Typed wrappers around the cross-instance sharing commands. Keep these in
// sync with `src-tauri/src/sharing/mod.rs`.

import { invoke } from "@tauri-apps/api/core";

/** One thing a sharing group can share between its member instances. */
export type SharedItem =
  | "saves"
  | "resourcePacks"
  | "shaderPacks"
  | "options"
  | "servers";

/** A named group of instances that share some folders or files. */
export interface SyncGroup {
  id: string;
  name: string;
  items: SharedItem[];
  /** Ids of the instances that belong to this group. */
  members: string[];
}

/** Lists every sharing group. */
export function listSyncGroups(): Promise<SyncGroup[]> {
  return invoke<SyncGroup[]>("list_sync_groups");
}

/** Creates a new sharing group with no members yet. */
export function createSyncGroup(
  name: string,
  items: SharedItem[],
): Promise<SyncGroup> {
  return invoke<SyncGroup>("create_sync_group", { name, items });
}

/**
 * Joins an instance to a group, or leaves its group when `groupId` is null.
 * Leaving copies the shared content back into the instance as real files.
 */
export function setInstanceSync(
  instanceId: string,
  groupId: string | null,
): Promise<void> {
  return invoke<void>("set_instance_sync", { instanceId, groupId });
}

/** Deletes a group; every member keeps its own copy of the shared content. */
export function deleteSyncGroup(groupId: string): Promise<void> {
  return invoke<void>("delete_sync_group", { groupId });
}
