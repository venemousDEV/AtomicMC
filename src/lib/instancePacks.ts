// Typed wrappers around the resource-pack and shader-pack Tauri commands.
// Callers should always go through this module instead of calling `invoke`
// directly. Resource packs are enabled/disabled through the `resourcePacks`
// option in options.txt, shader packs (Iris/OptiFine) through `shaderPack`.

import { invoke } from "@tauri-apps/api/core";

/** One resource or shader pack found in the instance's pack folder. */
export interface GamePack {
  /** File (or folder) name inside the pack folder. */
  filename: string;
  /** Size, in bytes (folders: all files inside). */
  size: number;
  /** Whether the pack is enabled according to options.txt. */
  enabled: boolean;
}

/** Lists the resource packs of one instance with their enabled state. */
export function listResourcePacks(instanceId: string): Promise<GamePack[]> {
  return invoke<GamePack[]>("list_resource_packs", { instanceId });
}

/** Enables or disables a resource pack (writes options.txt). */
export function setResourcePackEnabled(
  instanceId: string,
  filename: string,
  enabled: boolean,
): Promise<void> {
  return invoke<void>("set_resource_pack_enabled", { instanceId, filename, enabled });
}

/** Lists the shader packs of one instance (the selected one is enabled). */
export function listShaderPacks(instanceId: string): Promise<GamePack[]> {
  return invoke<GamePack[]>("list_shader_packs", { instanceId });
}

/** Enables or disables a shader pack (writes options.txt). */
export function setShaderPackEnabled(
  instanceId: string,
  filename: string,
  enabled: boolean,
): Promise<void> {
  return invoke<void>("set_shader_pack_enabled", { instanceId, filename, enabled });
}

/**
 * Deletes a pack (file or folder) for good and clears its options.txt entry.
 * `kind` is the project type: "resourcepack" or "shader".
 */
export function removePack(
  instanceId: string,
  kind: "resourcepack" | "shader",
  filename: string,
): Promise<void> {
  return invoke<void>("remove_pack", { instanceId, kind, filename });
}
