// Shared draft shape for the Instance settings tab. Keeping the conversion
// helpers here makes the save and dirty-state checks use the same rules.

import type { TimeMachineScope } from "@/lib/config";
import { CUSTOM_ICON, type Instance } from "@/lib/instances";
import { LOADERS, type Loader } from "@/lib/loaders";

/** Editable copy of the settings shown on the Instance settings tab. */
export interface InstanceSettingsDraft {
  name: string;
  icon: string;
  /** Local path of a newly picked custom image, saved when the user confirms. */
  iconUploadPath: string | null;
  group: string;
  notes: string;
  loader: Loader;
  loaderVersion: string;
  autoJava: boolean;
  javaPath: string;
  memoryMin: number;
  memoryMax: number;
  jvmArgs: string;
  envVars: string;
  preLaunchCommand: string;
  postExitCommand: string;
  /** "default" follows the launcher-wide Time Machine scope. */
  timeMachineScope: TimeMachineScope | "default";
}

/** Updates one field in the settings draft. */
export type UpdateInstanceSettings = <K extends keyof InstanceSettingsDraft>(
  key: K,
  value: InstanceSettingsDraft[K],
) => void;

/** Copies a stored instance into the editable draft shape. */
export function toInstanceSettingsDraft(instance: Instance): InstanceSettingsDraft {
  return {
    name: instance.name,
    icon: instance.icon,
    iconUploadPath: null,
    group: instance.group ?? "",
    notes: instance.notes,
    loader: (LOADERS as readonly string[]).includes(instance.loader)
      ? (instance.loader as Loader)
      : "none",
    loaderVersion: instance.loaderVersion ?? "",
    autoJava: (instance.javaPath ?? "").trim() === "",
    javaPath: instance.javaPath ?? "",
    memoryMin: instance.memoryMin,
    memoryMax: instance.memoryMax,
    jvmArgs: instance.jvmArgs,
    envVars: instance.envVars,
    preLaunchCommand: instance.preLaunchCommand,
    postExitCommand: instance.postExitCommand,
    timeMachineScope: instance.timeMachineScope ?? "default",
  };
}

/** Builds the storable instance back from the settings draft. */
export function toStoredInstance(instance: Instance, draft: InstanceSettingsDraft): Instance {
  const icon = draft.icon.trim();
  return {
    ...instance,
    name: draft.name.trim(),
    // A custom icon only makes sense with an uploaded file. If the file is
    // missing, the stored icon is kept instead of pointing at nothing.
    icon:
      icon === CUSTOM_ICON && draft.iconUploadPath === null && instance.icon !== CUSTOM_ICON
        ? instance.icon
        : icon,
    group: draft.group.trim() === "" ? null : draft.group.trim(),
    notes: draft.notes,
    loader: draft.loader,
    loaderVersion: draft.loader === "none" ? null : draft.loaderVersion || null,
    javaPath: draft.autoJava ? null : draft.javaPath.trim() || null,
    memoryMin: draft.memoryMin,
    memoryMax: draft.memoryMax,
    jvmArgs: draft.jvmArgs.trim(),
    envVars: draft.envVars,
    preLaunchCommand: draft.preLaunchCommand.trim(),
    postExitCommand: draft.postExitCommand.trim(),
    timeMachineScope:
      draft.timeMachineScope === "default" ? null : draft.timeMachineScope,
  };
}

/** Whether the draft would save something different from the stored instance. */
export function hasInstanceSettingsChanges(
  instance: Instance,
  draft: InstanceSettingsDraft,
): boolean {
  const original = toInstanceSettingsDraft(instance);
  const next = toStoredInstance(instance, draft);
  const originalName = instance.name.trim();
  const originalIcon = instance.icon.trim();
  const originalGroup = instance.group?.trim() || null;
  const originalLoaderVersion = instance.loaderVersion?.trim() || null;
  const originalJavaPath = instance.javaPath?.trim() || null;
  const originalJvmArgs = instance.jvmArgs.trim();
  const originalPreLaunchCommand = instance.preLaunchCommand.trim();
  const originalPostExitCommand = instance.postExitCommand.trim();
  const originalTimeMachineScope = instance.timeMachineScope ?? null;

  return (
    draft.autoJava !== original.autoJava ||
    draft.iconUploadPath !== null ||
    next.name !== originalName ||
    next.icon !== originalIcon ||
    next.group !== originalGroup ||
    next.notes !== instance.notes ||
    next.loader !== instance.loader ||
    next.loaderVersion !== originalLoaderVersion ||
    next.javaPath !== originalJavaPath ||
    next.memoryMin !== instance.memoryMin ||
    next.memoryMax !== instance.memoryMax ||
    next.jvmArgs !== originalJvmArgs ||
    next.envVars !== instance.envVars ||
    next.preLaunchCommand !== originalPreLaunchCommand ||
    next.postExitCommand !== originalPostExitCommand ||
    (next.timeMachineScope ?? null) !== originalTimeMachineScope
  );
}
