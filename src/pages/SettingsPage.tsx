// Settings page: a 176px section rail (General, Appearance, Java, Downloads,
// Data) and one section at a time. Appearance, offline mode and the Time
// Machine default apply immediately; the Java defaults, proxy and mirrors are
// edited as a draft and saved with the bar at the bottom of the content
// column.

import { useEffect, useState } from "react";
import { LoaderCircle, Save } from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { DataSettings } from "@/components/settings/DataSettings";
import { DownloadSettings } from "@/components/settings/DownloadSettings";
import { GeneralSettings } from "@/components/settings/GeneralSettings";
import { JavaSettings } from "@/components/settings/JavaSettings";
import {
  SETTINGS_SECTIONS,
  SettingsSectionNav,
  type SettingsSection,
} from "@/components/settings/SettingsSectionNav";
import { Button } from "@/components/ui/button";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n } from "@/i18n";
import { getConfig, saveConfig, type LauncherConfig } from "@/lib/config";
import {
  getStoredInstanceView,
  setStoredInstanceView,
  type InstanceViewMode,
} from "@/lib/instanceView";

/** Whether two mirror-rule lists have the same order and text. */
function mirrorsEqual(a: LauncherConfig["downloadMirrors"], b: LauncherConfig["downloadMirrors"]): boolean {
  return (
    a.length === b.length &&
    a.every((rule, index) => rule.from === b[index].from && rule.to === b[index].to)
  );
}

/** Compares the editable fields; the draft is dirty when any differ. */
function configsDiffer(a: LauncherConfig, b: LauncherConfig): boolean {
  return (
    a.memoryMin !== b.memoryMin ||
    a.memoryMax !== b.memoryMax ||
    a.jvmArgs !== b.jvmArgs ||
    a.timeMachineScope !== b.timeMachineScope ||
    !mirrorsEqual(a.downloadMirrors, b.downloadMirrors) ||
    a.proxyUrl !== b.proxyUrl ||
    a.offlineMode !== b.offlineMode
  );
}

/** Shows and edits the global settings. */
export default function SettingsPage() {
  const { t } = useI18n();
  const [section, setSection] = useState<SettingsSection>("general");
  const [direction, setDirection] = useState<"down" | "up">("down");
  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [savedConfig, setSavedConfig] = useState<LauncherConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [instantSaving, setInstantSaving] = useState(false);
  const [viewMode, setViewMode] = useState<InstanceViewMode>(getStoredInstanceView);

  const showSkeleton = useDelayedLoading(loading);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await getConfig();
      setConfig(loaded);
      setSavedConfig(loaded);
    } catch (err: unknown) {
      setLoadError(String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  /** Moves to another section and picks the enter direction (down or up). */
  function changeSection(next: SettingsSection) {
    if (next === section) return;
    const from = SETTINGS_SECTIONS.findIndex((item) => item.id === section);
    const to = SETTINGS_SECTIONS.findIndex((item) => item.id === next);
    setDirection(to >= from ? "down" : "up");
    setSection(next);
  }

  /** Updates one field of the draft config. */
  function update(patch: Partial<LauncherConfig>) {
    setConfig((current) => (current === null ? current : { ...current, ...patch }));
  }

  /** Remembers the Instances page layout right away. */
  function changeView(next: InstanceViewMode) {
    setViewMode(next);
    setStoredInstanceView(next);
  }

  const dirty =
    config !== null && savedConfig !== null && configsDiffer(config, savedConfig);

  async function handleSave() {
    if (config === null || saving) return;
    if (config.memoryMin > config.memoryMax) {
      toast.error(t("settings.memoryOrderError"));
      return;
    }
    setSaving(true);
    try {
      await saveConfig(config);
      setSavedConfig(config);
      toast.success(t("settings.saved"));
    } catch (err: unknown) {
      toast.error(t("settings.saveFailed"), { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  /**
   * Saves an instant field (offline mode or Time Machine default) right away.
   * Any unsaved draft edits stay in the dirty draft for the save bar.
   */
  async function handleInstantSave(patch: Partial<LauncherConfig>) {
    if (config === null || savedConfig === null || instantSaving) return;
    const previousConfig = config;
    const previousSaved = savedConfig;
    const nextSaved = { ...savedConfig, ...patch };
    setConfig({ ...config, ...patch });
    setSavedConfig(nextSaved);
    setInstantSaving(true);
    try {
      await saveConfig(nextSaved);
    } catch (err: unknown) {
      // Put the switch/segment back so the UI matches what is on disk.
      setConfig(previousConfig);
      setSavedConfig(previousSaved);
      toast.error(t("settings.saveFailed"), { description: String(err) });
    } finally {
      setInstantSaving(false);
    }
  }

  /** Throws away unsaved memory, proxy and mirror edits. */
  function handleDiscard() {
    if (savedConfig !== null) setConfig(savedConfig);
  }

  return (
    <div className="settings-page flex h-full min-h-0 flex-col">
      <PageHeader title={t("settings.title")} className="shrink-0 pb-4" />

      <div className="flex min-h-0 flex-1 gap-6">
        <SettingsSectionNav active={section} onChange={changeSection} />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-2">
            {showSkeleton ? (
              <SettingsSkeleton label={t("about.loading")} />
            ) : loading ? (
              <div aria-busy="true" className="min-h-40" />
            ) : loadError !== null || config === null ? (
              <ErrorState
                message="Couldn't load the settings. Check that the launcher folder is accessible, then try again."
                details={loadError ?? undefined}
                onRetry={() => void load()}
              />
            ) : (
              <div
                key={section}
                className={cn(
                  "flex flex-col",
                  direction === "down" ? "section-enter-down" : "section-enter-up",
                )}
              >
                {section === "general" && (
                  <GeneralSettings viewMode={viewMode} onChangeView={changeView} />
                )}

                {section === "appearance" && <AppearanceSettings />}

                {section === "java" && (
                  <JavaSettings
                    memoryMin={config.memoryMin}
                    memoryMax={config.memoryMax}
                    jvmArgs={config.jvmArgs}
                    onUpdate={update}
                  />
                )}

                {section === "downloads" && (
                  <DownloadSettings
                    offlineMode={config.offlineMode}
                    proxyUrl={config.proxyUrl}
                    downloadMirrors={config.downloadMirrors}
                    onUpdate={update}
                    onInstantUpdate={(patch) => void handleInstantSave(patch)}
                    instantSaving={instantSaving}
                  />
                )}

                {section === "data" && (
                  <DataSettings
                    timeMachineScope={config.timeMachineScope}
                    onUpdate={(patch) => void handleInstantSave(patch)}
                    instantSaving={instantSaving}
                  />
                )}
              </div>
            )}
          </div>

          {/* The Java defaults, proxy and mirrors need saving with the bar. */}
          <div className="collapse-grid shrink-0" data-collapsed={!dirty}>
            <div className="collapse-inner">
              <div
                inert={!dirty || undefined}
                aria-hidden={!dirty || undefined}
                className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-border bg-card px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-body font-medium text-foreground">
                    {t("settings.unsaved.title")}
                  </p>
                  <p className="hidden text-meta text-muted-foreground lg:block">
                    {t("settings.unsaved.description")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleDiscard}
                    disabled={saving}
                  >
                    {t("settings.unsaved.discard")}
                  </Button>
                  <Button type="button" onClick={() => void handleSave()} disabled={saving}>
                    {saving ? (
                      <>
                        <LoaderCircle
                          className="animate-spin"
                          strokeWidth={1.75}
                          aria-hidden
                        />
                        {t("settings.unsaved.saving")}
                      </>
                    ) : (
                      <>
                        <Save strokeWidth={1.75} aria-hidden />
                        {t("settings.unsaved.save")}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Skeleton rows shown after 100ms while the config loads. */
function SettingsSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col">
      <span className="sr-only">{label}</span>
      <div className="skeleton h-4 w-24 rounded" />
      <div className="mt-4 flex flex-col">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="flex flex-col gap-4 border-t border-border py-4 first:border-t-0 first:pt-0 sm:flex-row sm:items-start sm:justify-between"
            aria-hidden
          >
            <div className="flex min-w-0 flex-col gap-2">
              <div className="skeleton h-3.5 w-32 rounded" />
              <div className="skeleton h-2.5 w-48 max-w-full rounded" />
            </div>
            <div className="skeleton h-10 w-full max-w-80 rounded-md sm:w-64" />
          </div>
        ))}
      </div>
    </div>
  );
}
