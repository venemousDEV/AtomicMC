// Settings → Data: shows where the launcher keeps its files and opens that
// folder in Windows Explorer.

import { useCallback, useEffect, useState } from "react";
import { FolderOpen, RotateCw } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { SettingsRow } from "@/components/instances/SettingsRow";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n } from "@/i18n";
import { getAppInfo, openLauncherFolder } from "@/lib/app-info";
import type { LauncherConfig, TimeMachineScope } from "@/lib/config";

interface DataSettingsProps {
  /** Default Time Machine level for instances with no override. */
  timeMachineScope: TimeMachineScope;
  /** Saves an instant field (Time Machine default) right away. */
  onUpdate: (patch: Partial<LauncherConfig>) => void;
  /** True while an instant save is in flight. */
  instantSaving: boolean;
}

/** Data section of the Settings page. */
export function DataSettings({
  timeMachineScope,
  onUpdate,
  instantSaving,
}: DataSettingsProps) {
  const { t } = useI18n();
  const [rootDir, setRootDir] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const showSkeleton = useDelayedLoading(loading);

  /** Reads the launcher's root folder from the backend. */
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const info = await getAppInfo();
      setRootDir(info.rootDir);
    } catch (err: unknown) {
      setLoadError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Opens the folder; failures are shown as a toast. */
  async function handleOpen() {
    if (opening) return;
    setOpening(true);
    try {
      await openLauncherFolder();
    } catch (err: unknown) {
      toast.error(t("settings.data.couldNotOpen"), { description: String(err) });
    } finally {
      setOpening(false);
    }
  }

  return (
    <section aria-labelledby="settings-data-title" className="flex flex-col">
      <h2 id="settings-data-title" className="text-title font-medium text-foreground">
        {t("settings.sections.data")}
      </h2>

      <div className="settings-list mt-2 flex flex-col">
        <SettingsRow
          label="Data folder"
          help="Instances, accounts and settings live here."
          wide
        >
          {loadError !== null || (!loading && rootDir === null) ? (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4"
            >
              <p className="text-body text-foreground">
                Couldn't load the launcher folder. Check that it exists, then try again.
              </p>
              {loadError !== null && (
                <p className="text-meta break-words text-muted-foreground">{loadError}</p>
              )}
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void load()}
                >
                  <RotateCw strokeWidth={1.75} aria-hidden />
                  {t("common.retry")}
                </Button>
              </div>
            </div>
          ) : loading ? (
            showSkeleton ? (
              <div
                aria-busy="true"
                aria-live="polite"
                className="flex items-center gap-2"
              >
                <span className="sr-only">{t("about.loading")}</span>
                <div className="skeleton h-10 min-w-0 flex-1 rounded-md" />
                <div className="skeleton h-10 w-28 shrink-0 rounded-md" />
              </div>
            ) : (
              <div aria-busy="true" className="min-h-10" />
            )
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-10 min-w-0 flex-1 basis-48 items-center truncate rounded-md border border-border bg-muted px-3 font-mono text-meta text-foreground select-all">
                {rootDir}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleOpen()}
                disabled={opening}
                className="shrink-0"
              >
                <FolderOpen strokeWidth={1.75} aria-hidden />
                {t("settings.data.openFolder")}
              </Button>
            </div>
          )}
        </SettingsRow>

        <SettingsRow
          label={t("settings.data.timeMachine")}
          help={t("settings.data.timeMachineHelp")}
          wide
        >
          <SegmentedControl
            value={timeMachineScope}
            onValueChange={(next) => onUpdate({ timeMachineScope: next })}
            ariaLabel={t("settings.data.timeMachine")}
            disabled={instantSaving}
            options={[
              {
                value: "modsAndConfigs",
                label: t("settings.timeMachine.modsAndConfigs"),
              },
              {
                value: "plusWorlds",
                label: t("settings.timeMachine.plusWorlds"),
              },
              {
                value: "everything",
                label: t("settings.timeMachine.everything"),
              },
            ]}
          />
        </SettingsRow>
      </div>
    </section>
  );
}
