// Typed wrappers around the skin library commands and the assignments that
// say which skin each account uses. PNGs live in `skins/` and the assignments
// in `skin_assignments.json`, both managed by the Rust backend.

import { invoke } from "@tauri-apps/api/core";

/** Which arm width the game uses for a skin. */
export type SkinModel = "classic" | "slim";

/** One skin in the local library. */
export interface SkinEntry {
  id: string;
  name: string;
  model: SkinModel;
  /** When the skin was imported, ms since the Unix epoch. */
  addedMs: number;
}

/** Account UUID -> skin id, for every account that uses a skin. */
export type SkinAssignments = Record<string, string>;

/** Every skin in the library, newest first. */
export function listSkins(): Promise<SkinEntry[]> {
  return invoke<SkinEntry[]>("list_skins");
}

/**
 * Imports a PNG file (64x64 or 64x32) into the library. `path` is the file
 * picked in the native dialog; validation happens in Rust.
 */
export function importSkin(
  path: string,
  name: string,
  model: SkinModel,
): Promise<SkinEntry> {
  return invoke<SkinEntry>("import_skin", { path, name, model });
}

/** Renames one skin (1 to 32 characters). */
export function renameSkin(id: string, name: string): Promise<SkinEntry> {
  return invoke<SkinEntry>("rename_skin", { id, name });
}

/** Switches one skin between the Classic and Slim models. */
export function setSkinModel(id: string, model: SkinModel): Promise<SkinEntry> {
  return invoke<SkinEntry>("set_skin_model", { id, model });
}

/** Deletes one skin and forgets every account that was using it. */
export function deleteSkin(id: string): Promise<void> {
  return invoke<void>("delete_skin", { id });
}

/** The PNG bytes of one skin, for drawing its preview on a canvas. */
export function readSkinPng(id: string): Promise<number[]> {
  return invoke<number[]>("read_skin_png", { id });
}

/** Which skin each account uses (account UUID -> skin id). */
export function listSkinAssignments(): Promise<SkinAssignments> {
  return invoke<SkinAssignments>("list_skin_assignments");
}

/** Assigns a skin to an account, or clears it with `null`. */
export function setAccountSkin(
  accountUuid: string,
  skinId: string | null,
): Promise<void> {
  return invoke<void>("set_account_skin", { accountUuid, skinId });
}
