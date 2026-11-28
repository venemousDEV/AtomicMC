// Instance settings tab. It keeps one editable draft, groups the fields into
// General, Java and Launch, and only offers saving while something changed.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cpu, LoaderCircle, Save, Settings, Terminal, type LucideIcon } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  type BlockerFunction,
  useBeforeUnload,
  useBlocker,
} from "react-router";
import { toast } from "sonner";
import { cn } from "cn";

import { InstanceGeneralSettings } from "@/components/instances/InstanceGeneralSettings";
import { InstanceJavaSettings } from "@/components/instances/InstanceJavaSettings";
import { InstanceLaunchSettings } from "@/components/instances/InstanceLaunchSettings";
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
import { invalidateCustomIconCache } from "@/components/instances/InstanceIcon";
import {
  CUSTOM_ICON,
  clearInstanceIcon,
  setInstanceIcon,
  updateInstance,
  type Instance,
} from "@/lib/instances";

/** The three sections shown in the settings navigation. */
type SettingsSection = "general" | "java" | "launch";

/** Validation messages shown next to the fields that need attention. */
interface SettingsErrors {
  name?: string;
  loaderVersion?: string;
  javaPath?: string;
  memory?: string;
}

/** One entry in the settings section navigation. */
const SETTINGS_SECTIONS: ReadonlyArray<{
  id: SettingsSection;
  label: string;
  Icon: LucideIcon;
}> = [
  { id: "general", label: "General", Icon: Settings },
  { id: "java", label: "Java", Icon: Cpu },
  { id: "launch", label: "Launch", Icon: Terminal },
];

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
}

/** Shows the General, Java and Launch settings for one instance. */
export function InstanceSettingsPanel({ instance, onSaved }: InstanceSettingsPanelProps) {
  const [draft, setDraft] = useState<InstanceSettingsDraft>(() =>
    toInstanceSettingsDraft(instance),
  );
  const [activeSection, setActiveSection] = useState<SettingsSection>("general");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const [closeRequested, setCloseRequested] = useState(false);
  // Fields the user changed. Untouched fields follow the stored instance when
  // it changes elsewhere, for example after a rename in the page header.
  const touchedFields = useRef(new Set<keyof InstanceSettingsDraft>());
  // Set while the window is allowed to close, so the guard does not fire twice.
  const allowClose = useRef(false);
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
  }, [activeSection, focusTarget]);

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
      if (found.name !== undefined || found.loaderVersion !== undefined) {
        setActiveSection("general");
        setFocusTarget(
          found.name !== undefined ? "settings-name" : "loader-version-select",
        );
      } else {
        setActiveSection("java");
        setFocusTarget(
          found.javaPath !== undefined ? "settings-java-path" : "settings-memory-min",
        );
      }
      toast.error("Some settings need attention", {
        description: "Check the highlighted fields.",
      });
      return;
    }

    setSaving(true);
    try {
      let stored = instance;
      if (draft.iconUploadPath !== null) {
        stored = await setInstanceIcon(instance.id, draft.iconUploadPath);
        invalidateCustomIconCache(instance.id);
      } else if (instance.icon === CUSTOM_ICON && draft.icon !== CUSTOM_ICON) {
        stored = await clearInstanceIcon(instance.id);
        invalidateCustomIconCache(instance.id);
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
      dirty && currentLocation.pathname !== nextLocation.pathname,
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
    <div className="flex h-full min-h-0">
      <nav
        aria-label="Instance settings sections"
        className="flex w-[160px] min-w-[160px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-surface-variant p-3"
      >
        <span className="px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Instance config
        </span>
        {SETTINGS_SECTIONS.map(({ id, label, Icon }) => {
          const selected = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected}
              onClick={() => setActiveSection(id)}
              className={cn(
                "relative flex min-h-8 items-center gap-2 rounded-md px-3 py-1.5 text-left text-[12px] font-bold leading-4",
                "transition-state outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected
                  ? "bg-selected text-selected-foreground"
                  : "text-muted-foreground hover:bg-surface-container hover:text-foreground",
              )}
            >
              {selected && (
                <span
                  aria-hidden
                  className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-[2px] bg-indicator"
                />
              )}
              <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <section
            aria-labelledby="settings-general-title"
            hidden={activeSection !== "general"}
            className="flex flex-col gap-6"
          >
            <div>
              <h2
                id="settings-general-title"
                className="text-[18px] font-bold leading-6 text-foreground"
              >
                General settings
              </h2>
              <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                Configure instance identification, loader environment, and organizational
                grouping.
              </p>
            </div>
            <InstanceGeneralSettings
              instance={instance}
              draft={draft}
              errors={errors}
              onUpdate={update}
            />
          </section>

          <section
            aria-labelledby="settings-java-title"
            hidden={activeSection !== "java"}
            className="flex flex-col gap-6"
          >
            <div>
              <h2
                id="settings-java-title"
                className="text-[18px] font-bold leading-6 text-foreground"
              >
                Java & memory
              </h2>
              <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                Manage runtime discovery, JVM heap boundaries, and custom execution arguments.
              </p>
            </div>
            <InstanceJavaSettings
              active={activeSection === "java"}
              autoJava={draft.autoJava}
              javaPath={draft.javaPath}
              memoryMin={draft.memoryMin}
              memoryMax={draft.memoryMax}
              jvmArgs={draft.jvmArgs}
              errors={errors}
              onUpdate={update}
            />
          </section>

          <section
            aria-labelledby="settings-launch-title"
            hidden={activeSection !== "launch"}
            className="flex flex-col gap-6"
          >
            <div>
              <h2
                id="settings-launch-title"
                className="text-[18px] font-bold leading-6 text-foreground"
              >
                Launch & environment
              </h2>
              <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                Configure environment variables, process wrappers, and lifecycle automation hooks.
              </p>
            </div>
            <InstanceLaunchSettings
              envVars={draft.envVars}
              preLaunchCommand={draft.preLaunchCommand}
              postExitCommand={draft.postExitCommand}
              onUpdate={update}
            />
          </section>
        </div>

        {dirty && (
          <div className="flex shrink-0 items-center justify-between gap-4 border-t border-border bg-surface-variant px-4 py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-bold leading-[18px] text-foreground">
                Unsaved changes
              </p>
              <p className="hidden text-[11px] leading-4 text-muted-foreground lg:block">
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
                    <LoaderCircle className="animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Save />
                    Save changes
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>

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
