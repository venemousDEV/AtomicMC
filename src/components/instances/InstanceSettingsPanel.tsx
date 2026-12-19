// Instance settings tab. It keeps one editable draft and renders every group
// as mockup-style label/control rows. Saving is only offered while something
// changed, and unsaved edits block leaving the page or closing the window.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, Save, Trash2 } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  type BlockerFunction,
  useBeforeUnload,
  useBlocker,
  useNavigate,
} from "react-router";
import { toast } from "@/components/ui/toaster";

import { DeleteConfirmDialog } from "@/components/instances/DeleteConfirmDialog";
import { InstanceGeneralSettings } from "@/components/instances/InstanceGeneralSettings";
import { InstanceJavaSettings } from "@/components/instances/InstanceJavaSettings";
import { InstanceLaunchSettings } from "@/components/instances/InstanceLaunchSettings";
import { InstanceSharingSettings } from "@/components/instances/InstanceSharingSettings";
import { SettingsRow } from "@/components/instances/SettingsRow";
import {
  hasInstanceSettingsChanges,
  toInstanceSettingsDraft,
  toStoredInstance,
  type InstanceSettingsDraft,
} from "@/components/instances/instanceSettingsDraft";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { invalidateCustomIconCache } from "@/components/instances/InstanceIcon";
import { useI18n } from "@/i18n";
import {
  CUSTOM_ICON,
  clearInstanceIcon,
  setInstanceIcon,
  updateInstance,
  type Instance,
} from "@/lib/instances";

/** Validation messages shown next to the fields that need attention. */
interface SettingsErrors {
  name?: string;
  loaderVersion?: string;
  javaPath?: string;
  memory?: string;
}

/** Removes the validation message that belongs to an edited field. */
function clearFieldError(
  errors: SettingsErrors,
  key: keyof InstanceSettingsDraft,
): SettingsErrors {
  if (key === "name" && errors.name !== undefined) {
    return { ...errors, name: undefined };
  }
  if ((key === "loader" || key === "loaderVersion") && errors.loaderVersion !== undefined) {
    return { ...errors, loaderVersion: undefined };
  }
  if ((key === "autoJava" || key === "javaPath") && errors.javaPath !== undefined) {
    return { ...errors, javaPath: undefined };
  }
  if ((key === "memoryMin" || key === "memoryMax") && errors.memory !== undefined) {
    return { ...errors, memory: undefined };
  }
  return errors;
}

interface InstanceSettingsPanelProps {
  /** The instance being edited. */
  instance: Instance;
  /** Called with the saved instance. */
  onSaved: (instance: Instance) => void;
  /** Called when the instance joins or leaves a sharing group. */
  onSharedChange?: (shared: boolean) => void;
}

/** Shows the General, Java, Launch and Sharing settings for one instance. */
export function InstanceSettingsPanel({
  instance,
  onSaved,
  onSharedChange,
}: InstanceSettingsPanelProps) {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [draft, setDraft] = useState<InstanceSettingsDraft>(() =>
    toInstanceSettingsDraft(instance),
  );
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const [closeRequested, setCloseRequested] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Fields the user changed. Untouched fields follow the stored instance when
  // it changes elsewhere, for example after a rename in the page header.
  const touchedFields = useRef(new Set<keyof InstanceSettingsDraft>());
  // Set while the window is allowed to close, so the guard does not fire twice.
  const allowClose = useRef(false);
  // Set right before navigating away after a delete, so the unsaved-changes
  // guard does not stop the redirect for an instance that no longer exists.
  const allowLeave = useRef(false);
  // The latest stored instance; a save can overlap a background refresh of the
  // instance (for example its play time), and must not write back stale values.
  const instanceRef = useRef(instance);
  instanceRef.current = instance;
  const discardApproved = useRef(false);
  const dirty = useMemo(
    () => hasInstanceSettingsChanges(instance, draft),
    [draft, instance],
  );

  // Take the new stored values for every field the user has not edited.
  useEffect(() => {
    setDraft((current) => {
      const stored = toInstanceSettingsDraft(instance);
      function keep<K extends keyof InstanceSettingsDraft>(key: K): InstanceSettingsDraft[K] {
        return touchedFields.current.has(key) ? current[key] : stored[key];
      }
      return {
        name: keep("name"),
        icon: keep("icon"),
        iconUploadPath: keep("iconUploadPath"),
        group: keep("group"),
        notes: keep("notes"),
        loader: keep("loader"),
        loaderVersion: keep("loaderVersion"),
        autoJava: keep("autoJava"),
        javaPath: keep("javaPath"),
        memoryMin: keep("memoryMin"),
        memoryMax: keep("memoryMax"),
        jvmArgs: keep("jvmArgs"),
        envVars: keep("envVars"),
        preLaunchCommand: keep("preLaunchCommand"),
        postExitCommand: keep("postExitCommand"),
        timeMachineScope: keep("timeMachineScope"),
      };
    });
  }, [instance]);

  /** Updates one draft field and clears its validation message. */
  const update = useCallback(
    <K extends keyof InstanceSettingsDraft>(
      key: K,
      value: InstanceSettingsDraft[K],
    ) => {
      touchedFields.current.add(key);
      // Keep the paired field in sync, so an outside update cannot mix them up.
      if (key === "autoJava") touchedFields.current.add("javaPath");
      if (key === "loader") touchedFields.current.add("loaderVersion");
      setDraft((current) => ({ ...current, [key]: value }));
      setErrors((current) => clearFieldError(current, key));
    },
    [],
  );

  /** Moves the keyboard to the field that needs attention. */
  useEffect(() => {
    if (focusTarget === null) return;
    const element = document.getElementById(focusTarget);
    if (element instanceof HTMLElement) {
      // A slider is not focusable itself, so its thumb is used instead.
      const thumb = element.querySelector<HTMLElement>('[role="slider"]');
      (thumb ?? element).focus();
    }
    setFocusTarget(null);
  }, [focusTarget]);

  /** Checks the draft and returns a message for every broken field. */
  function validateDraft(): SettingsErrors {
    const found: SettingsErrors = {};
    if (draft.name.trim() === "") {
      found.name = "Enter an instance name.";
    }
    if (draft.memoryMin > draft.memoryMax) {
      found.memory = "Minimum memory cannot be larger than maximum memory.";
    }
    if (draft.loader !== "none" && draft.loaderVersion === "") {
      found.loaderVersion = "Choose a loader version, or switch the loader back to none.";
    }
    if (!draft.autoJava && draft.javaPath.trim() === "") {
      found.javaPath = "Enter a Java path, or switch back to automatic.";
    }
    return found;
  }

  /** Validates and saves the settings through the backend. */
  async function handleSave() {
    if (saving) return;

    const found = validateDraft();
    if (Object.keys(found).length > 0) {
      setErrors(found);
      if (found.name !== undefined) {
        setFocusTarget("settings-name");
      } else if (found.loaderVersion !== undefined) {
        setFocusTarget("loader-version-select");
      } else if (found.javaPath !== undefined) {
        setFocusTarget("settings-java-path");
      } else if (found.memory !== undefined) {
        setFocusTarget("settings-memory-max");
      }
      toast.error("Some settings need attention", {
        description: "Check the highlighted fields.",
      });
      return;
    }

    setSaving(true);
    try {
      let stored = instanceRef.current;
      if (draft.iconUploadPath !== null) {
        stored = await setInstanceIcon(stored.id, draft.iconUploadPath);
        invalidateCustomIconCache(stored.id);
      } else if (stored.icon === CUSTOM_ICON && draft.icon !== CUSTOM_ICON) {
        stored = await clearInstanceIcon(stored.id);
        invalidateCustomIconCache(stored.id);
      }
      const saved = await updateInstance(toStoredInstance(stored, draft));
      touchedFields.current.clear();
      setErrors({});
      setDraft(toInstanceSettingsDraft(saved));
      toast.success(`Saved settings for “${saved.name}”`);
      onSaved(saved);
    } catch (err: unknown) {
      toast.error("Failed to save the settings", { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  /** Restores every field to the last saved value. */
  function handleDiscard() {
    touchedFields.current.clear();
    setErrors({});
    setDraft(toInstanceSettingsDraft(instance));
  }

  // Block route changes while the draft is different from the stored values.
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      !allowLeave.current &&
      dirty &&
      currentLocation.pathname !== nextLocation.pathname,
    [dirty],
  );
  const blocker = useBlocker(shouldBlock);

  // Warn when the app window itself is closed with unsaved changes.
  const beforeUnload = useCallback(
    (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    },
    [dirty],
  );
  useBeforeUnload(beforeUnload, { capture: true });

  // Ask before the native window closes with unsaved changes.
  useEffect(() => {
    if (!dirty || !isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (allowClose.current) return;
        event.preventDefault();
        setCloseRequested(true);
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((err: unknown) => {
        console.error("Could not watch the window close event", err);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [dirty]);

  useEffect(() => {
    if (!dirty && blocker.state === "blocked") blocker.reset();
  }, [blocker, dirty]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex max-w-3xl flex-col gap-4">
          <h2 className="shrink-0 text-title font-medium text-foreground">Settings</h2>

          <div className="settings-list flex flex-col">
            <InstanceGeneralSettings
              instance={instance}
              draft={draft}
              errors={errors}
              onUpdate={update}
            />
            <InstanceJavaSettings
              active
              autoJava={draft.autoJava}
              javaPath={draft.javaPath}
              memoryMin={draft.memoryMin}
              memoryMax={draft.memoryMax}
              jvmArgs={draft.jvmArgs}
              errors={errors}
              onUpdate={update}
            />
            <InstanceLaunchSettings
              envVars={draft.envVars}
              preLaunchCommand={draft.preLaunchCommand}
              postExitCommand={draft.postExitCommand}
              onUpdate={update}
            />

            <InstanceSharingSettings
              instance={instance}
              onSharedChange={onSharedChange}
            />

            <SettingsRow
              label={t("timeMachine.scopeTitle")}
              help={t("timeMachine.settingsHelp")}
              htmlFor="settings-time-machine-scope"
            >
              <Select
                value={draft.timeMachineScope}
                onValueChange={(value) =>
                  update(
                    "timeMachineScope",
                    value as InstanceSettingsDraft["timeMachineScope"],
                  )
                }
              >
                <SelectTrigger id="settings-time-machine-scope">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">
                    {t("timeMachine.scope.default")}
                  </SelectItem>
                  <SelectItem value="modsAndConfigs">
                    {t("timeMachine.scope.modsAndConfigs")}
                  </SelectItem>
                  <SelectItem value="plusWorlds">
                    {t("timeMachine.scope.plusWorlds")}
                  </SelectItem>
                  <SelectItem value="everything">
                    {t("timeMachine.scope.everything")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </SettingsRow>

            <div className="flex flex-col gap-4 border-t border-danger pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-body font-medium text-foreground">Delete instance</p>
                <p className="mt-0.5 text-meta text-muted-foreground">
                  Removes this instance and everything in its folder.
                </p>
              </div>
              <Button
                type="button"
                variant="destructive"
                onClick={() => setConfirmDelete(true)}
                disabled={saving}
              >
                <Trash2 strokeWidth={1.75} aria-hidden />
                Delete instance
              </Button>
            </div>
          </div>
        </div>
      </div>

      {dirty && (
        <div className="mt-4 flex shrink-0 items-center justify-between gap-4 border-t border-border pt-4">
          <div className="min-w-0">
            <p className="text-body font-medium text-foreground">Unsaved changes</p>
            <p className="hidden text-meta text-muted-foreground lg:block">
              Save or discard your edits before leaving this page.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={handleDiscard}
              disabled={saving}
            >
              Discard
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving ? (
                <>
                  <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
                  Saving…
                </>
              ) : (
                <>
                  <Save strokeWidth={1.75} aria-hidden />
                  Save changes
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      <DeleteConfirmDialog
        instance={confirmDelete ? instance : null}
        onClose={() => setConfirmDelete(false)}
        onDeleted={() => {
          // The instance is gone; there is nothing left to save.
          allowLeave.current = true;
          touchedFields.current.clear();
          navigate("/");
        }}
      />

      <AlertDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open) {
            if (!discardApproved.current && blocker.state === "blocked") blocker.reset();
            discardApproved.current = false;
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes to “{instance.name}” have not been saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                if (blocker.state === "blocked") blocker.reset();
              }}
            >
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (blocker.state === "blocked") {
                  discardApproved.current = true;
                  blocker.proceed();
                  window.setTimeout(() => {
                    discardApproved.current = false;
                  }, 0);
                }
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={closeRequested}
        onOpenChange={(open) => {
          if (!open) setCloseRequested(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes to “{instance.name}” have not been saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setCloseRequested(false)}>
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                allowClose.current = true;
                setCloseRequested(false);
                void getCurrentWindow().close();
              }}
            >
              Close without saving
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
