// Settings page: a 180px section rail (General, Appearance, Java, Data) and
// one pane at a time. Appearance and instance-view choices apply immediately;
// the Java defaults are edited as a draft and saved with the bar at the bottom.

import { useEffect, useState } from "react";
import { LoaderCircle, RotateCw, Save } from "lucide-react";
import { toast } from "sonner";

import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { DataSettings } from "@/components/settings/DataSettings";
import { GeneralSettings } from "@/components/settings/GeneralSettings";
import { JavaSettings } from "@/components/settings/JavaSettings";
import {
  SettingsSectionNav,
  type SettingsSection,
} from "@/components/settings/SettingsSectionNav";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { getConfig, saveConfig, type LauncherConfig } from "@/lib/config";
import {
  getStoredInstanceView,
  setStoredInstanceView,
  type InstanceViewMode,
} from "@/lib/instanceView";

/** Compares the two fields the page can edit; the draft is dirty when they differ. */
function configsDiffer(a: LauncherConfig, b: LauncherConfig): boolean {
  return (
    a.memoryMin !== b.memoryMin ||
    a.memoryMax !== b.memoryMax ||
    a.jvmArgs !== b.jvmArgs
  );
}

/** Shows and edits the global settings. */
export default function SettingsPage() {
  const { t } = useI18n();
  const [section, setSection] = useState<SettingsSection>("general");
  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [savedConfig, setSavedConfig] = useState<LauncherConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<InstanceViewMode>(getStoredInstanceView);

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

  /** Throws away unsaved memory and argument edits. */
  function handleDiscard() {
    if (savedConfig !== null) setConfig(savedConfig);
  }

  return (
    <div className="flex h-full min-h-0 bg-background">
      <SettingsSectionNav active={section} onChange={setSection} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {loading && (
            <div>
              <h1 className="text-[32px] font-bold leading-10 tracking-[-0.2px] text-foreground">
                {t("settings.title")}
              </h1>
              <div className="mt-5 flex items-center justify-center gap-2 rounded-md border border-dashed border-border py-16 text-[13px] text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
                {t("about.loading")}
              </div>
            </div>
          )}

          {!loading && (loadError !== null || config === null) && (
            <div>
              <h1 className="text-[32px] font-bold leading-10 tracking-[-0.2px] text-foreground">
                {t("settings.title")}
              </h1>
              <div className="mt-5 rounded-md border border-dashed border-border p-6 text-center">
                <p className="text-[13px] text-destructive-text">
                  {t("about.couldNotLoad")}: {loadError}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => void load()}
                >
                  <RotateCw />
                  {t("common.retry")}
                </Button>
              </div>
            </div>
          )}

          {!loading && config !== null && section === "general" && (
            <GeneralSettings viewMode={viewMode} onChangeView={changeView} />
          )}

          {!loading && config !== null && section === "appearance" && (
            <AppearanceSettings />
          )}

          {!loading && config !== null && section === "java" && (
            <JavaSettings
              memoryMin={config.memoryMin}
              memoryMax={config.memoryMax}
              jvmArgs={config.jvmArgs}
              onUpdate={update}
            />
          )}

          {!loading && config !== null && section === "data" && <DataSettings />}
        </div>

        {/* Only the Java defaults need saving, so the bar appears when dirty. */}
        {dirty && (
          <div className="flex shrink-0 items-center justify-between gap-4 border-t border-border bg-surface-variant px-4 py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-bold leading-[18px] text-foreground">
                {t("settings.unsaved.title")}
              </p>
              <p className="hidden text-[11px] leading-4 text-muted-foreground lg:block">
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
                    <LoaderCircle className="animate-spin" />
                    {t("settings.unsaved.saving")}
                  </>
                ) : (
                  <>
                    <Save />
                    {t("settings.unsaved.save")}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
