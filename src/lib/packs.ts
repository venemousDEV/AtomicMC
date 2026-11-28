// Typed wrappers around the pack import/export commands, plus the file
// dialogs they need (native open/save dialogs come from the dialog plugin;
// drag-and-drop is built into the Tauri webview API). Callers go through
// this module instead of calling `invoke` directly.

import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { Instance } from "./instances";

/** File filters for the new-instance import flow (the formats we support). */
const IMPORT_FILTERS = [
  { name: "Modpack or instance archive", extensions: ["mrpack", "zip"] },
];

/** Opens the native "choose a pack" dialog; null when the user cancelled. */
export function pickImportFile(): Promise<string | null> {
  return open({ multiple: false, filters: IMPORT_FILTERS }).then((path) =>
    typeof path === "string" ? path : null,
  );
}

/**
 * Imports a modpack (.mrpack) or Prism/MultiMC instance zip as a new
 * instance and resolves with it. Progress arrives as "install-progress"
 * events (see `onInstallProgress`); reject with `cancelImport`.
 */
export function importPack(path: string): Promise<Instance> {
  return invoke<Instance>("import_pack", { path });
}

/** Asks a running pack import to stop; its promise then rejects. */
export async function cancelImport(): Promise<void> {
  // Not an error when nothing imports any more (e.g. it just finished).
  await invoke("cancel_import").catch(() => undefined);
}

/**
 * Opens a native save dialog for a `.mrpack` export, then writes it.
 * Resolves false when the user cancelled the dialog.
 */
export async function exportInstanceMrpack(instance: Instance): Promise<boolean> {
  const path = await save({
    title: `Export “${instance.name}” as modpack`,
    defaultPath: `${instance.name}.mrpack`,
    filters: [{ name: "Modrinth modpack", extensions: ["mrpack"] }],
  });
  if (!path) return false;
  await invoke("export_instance_mrpack", { instanceId: instance.id, path });
  return true;
}

/**
 * Opens a native save dialog for a plain instance zip (backup format),
 * then writes it. Resolves false when the user cancelled the dialog.
 */
export async function exportInstanceZip(instance: Instance): Promise<boolean> {
  const path = await save({
    title: `Export “${instance.name}” as zip`,
    defaultPath: `${instance.name}.zip`,
    filters: [{ name: "Instance archive", extensions: ["zip"] }],
  });
  if (!path) return false;
  await invoke("export_instance_zip", { instanceId: instance.id, path });
  return true;
}
