// Typed wrappers around the instance-group Tauri commands (list/create/
// rename/delete + moving one instance between groups). Callers should go
// through this module instead of calling `invoke` directly, like lib/instances.

import { invoke } from "@tauri-apps/api/core";

import type { Instance } from "@/lib/instances";

/** Lists the groups to show: registered ones first, then groups instances use. */
export function listGroups(): Promise<string[]> {
  return invoke<string[]>("list_groups");
}

/** Adds a new empty group to the registry. */
export function createGroup(name: string): Promise<void> {
  return invoke<void>("create_group", { name });
}

/** Renames a group; every instance that carried the old name is updated. */
export function renameGroup(oldName: string, newName: string): Promise<void> {
  return invoke<void>("rename_group", { oldName, newName });
}

/** Deletes a group; its instances become ungrouped (their files stay). */
export function deleteGroup(name: string): Promise<void> {
  return invoke<void>("delete_group", { name });
}

/** Moves one instance into a group (`null` = ungrouped); used by drag & drop. */
export function setInstanceGroup(instanceId: string, group: string | null): Promise<Instance> {
  return invoke<Instance>("set_instance_group", { instanceId, group });
}
