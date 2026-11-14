// Settings page: appearance (theme, accent color, language — applied and
// remembered immediately) and the global defaults every new instance starts
// with (memory, extra JVM arguments). Per-instance settings live in the
// instance settings dialog on the Instances page.

import { useEffect, useState } from "react";
import { Check, LoaderCircle, RotateCw, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { cn } from "cn";
import { LANGUAGES, useI18n, type Language } from "@/i18n";
import { getConfig, saveConfig, type LauncherConfig } from "@/lib/config";
import {
  applyAppearance,
  getStoredAppearance,
  isValidAccentColor,
  type Appearance,
} from "@/lib/theme";

/** Slider range and step for the memory defaults, in megabytes. */
const MEMORY_MIN_MB = 256;
const MEMORY_MAX_MB = 16384;
const MEMORY_STEP_MB = 256;

/** Ready-made accent colors shown as swatches; the picker allows anything. */
const ACCENT_PRESETS: ReadonlyArray<{ color: string; name: string }> = [
  { color: "#22c55e", name: "Green" },
  { color: "#3b82f6", name: "Blue" },
  { color: "#8b5cf6", name: "Violet" },
  { color: "#ec4899", name: "Pink" },
  { color: "#f97316", name: "Orange" },
  { color: "#06b6d4", name: "Cyan" },
];

/** Shows and edits the global settings. */
export default function SettingsPage() {
  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { t } = useI18n();

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      setConfig(await getConfig());
    } catch (err: unknown) {
      setLoadError(String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div>
        <h1 className="mb-6 text-xl font-semibold">{t("settings.title")}</h1>
        <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed py-24 text-muted-foreground text-sm">
          <LoaderCircle className="size-4 animate-spin" />
          {t("about.loading")}
        </div>
      </div>
    );
  }

  if (loadError || config === null) {
    return (
      <div>
        <h1 className="mb-6 text-xl font-semibold">{t("settings.title")}</h1>
        <div className="rounded-lg border border-dashed p-6 text-center">
          <p className="text-destructive text-sm">
            {t("about.couldNotLoad")}: {loadError}
          </p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
            <RotateCw />
            {t("common.retry")}
          </Button>
        </div>
      </div>
    );
  }

  /** Updates one field of the draft config. */
  function update(patch: Partial<LauncherConfig>) {
    setConfig((current) => (current === null ? current : { ...current, ...patch }));
  }

  async function handleSave() {
    if (config === null || saving) return;
    if (config.memoryMin > config.memoryMax) {
      toast.error("Minimum memory cannot be larger than maximum memory");
      return;
    }
    setSaving(true);
    try {
      await saveConfig(config);
      toast.success("Settings saved");
    } catch (err: unknown) {
      toast.error("Could not save the settings", { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">{t("settings.title")}</h1>

      <AppearanceSection />

      <section className="flex max-w-xl flex-col gap-4 rounded-lg border p-4">
        <div>
          <h2 className="text-sm font-medium">{t("settings.defaults.title")}</h2>
          <p className="text-muted-foreground text-xs">{t("settings.defaults.description")}</p>
        </div>

        <div className="flex flex-col gap-2">
          <Label>
            {t("settings.defaults.minMemory", { value: config.memoryMin })}
          </Label>
          <Slider
            min={MEMORY_MIN_MB}
            max={MEMORY_MAX_MB}
            step={MEMORY_STEP_MB}
            value={[config.memoryMin]}
            onValueChange={([value]) => update({ memoryMin: value })}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label>
            {t("settings.defaults.maxMemory", { value: config.memoryMax })}
          </Label>
          <Slider
            min={MEMORY_MIN_MB}
            max={MEMORY_MAX_MB}
            step={MEMORY_STEP_MB}
            value={[config.memoryMax]}
            onValueChange={([value]) => update({ memoryMax: value })}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="default-jvm-args">{t("settings.defaults.jvmArgs")}</Label>
          <Input
            id="default-jvm-args"
            value={config.jvmArgs}
            onChange={(event) => update({ jvmArgs: event.target.value })}
            placeholder="-XX:+UseG1GC"
          />
        </div>

        <div>
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? (
              <>
                <LoaderCircle className="animate-spin" />
                {t("settings.defaults.saving")}
              </>
            ) : (
              <>
                <Save />
                {t("settings.defaults.save")}
              </>
            )}
          </Button>
        </div>
      </section>
    </div>
  );
}

/**
 * Theme (dark/light), accent color and language. Every change applies to the
 * page right away and is remembered in localStorage — no Save button.
 */
function AppearanceSection() {
  // The stored value is the source of truth; changes apply immediately.
  const [appearance, setAppearance] = useState<Appearance>(getStoredAppearance);
  const { t, language, setLanguage } = useI18n();

  /** Applies and remembers a change in one step. */
  function change(patch: Partial<Appearance>) {
    const next = { ...appearance, ...patch };
    setAppearance(next);
    applyAppearance(next);
  }

  return (
    <section className="flex max-w-xl flex-col gap-4 rounded-lg border p-4">
      <div>
        <h2 className="text-sm font-medium">{t("settings.appearance.title")}</h2>
        <p className="text-muted-foreground text-xs">{t("settings.appearance.description")}</p>
      </div>

      {/* Theme: two buttons, the active one highlighted. */}
      <div className="flex flex-col gap-2">
        <Label>{t("settings.appearance.theme")}</Label>
        <div className="flex w-fit gap-2">
          {(["dark", "light"] as const).map((theme) => (
            <Button
              key={theme}
              type="button"
              size="sm"
              variant={appearance.theme === theme ? "default" : "outline"}
              onClick={() => change({ theme })}
            >
              {theme === "dark" ? t("settings.theme.dark") : t("settings.theme.light")}
            </Button>
          ))}
        </div>
      </div>

      {/* Accent color: preset swatches, the OS color picker, and a reset. */}
      <div className="flex flex-col gap-2">
        <Label>{t("settings.appearance.accent")}</Label>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENT_PRESETS.map((preset) => (
            <button
              key={preset.color}
              type="button"
              title={preset.name}
              aria-label={preset.name}
              onClick={() => change({ accent: preset.color })}
              className={cn(
                "flex size-7 items-center justify-center rounded-full border",
                appearance.accent === preset.color ? "border-foreground" : "border-transparent",
              )}
              style={{ backgroundColor: preset.color }}
            >
              {appearance.accent === preset.color && (
                <Check className="size-4 text-white" aria-hidden />
              )}
            </button>
          ))}

          {/* Native color picker; browsers open it on click. */}
          <label className="flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 text-muted-foreground text-xs hover:bg-accent/50">
            {t("settings.appearance.accentCustom")}
            <input
              type="color"
              className="size-5 cursor-pointer border-none bg-transparent p-0"
              value={isValidAccentColor(appearance.accent) ? appearance.accent! : "#22c55e"}
              onChange={(event) => change({ accent: event.target.value })}
            />
          </label>

          {appearance.accent !== null && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => change({ accent: null })}
            >
              {t("settings.appearance.accentReset")}
            </Button>
          )}
        </div>
      </div>

      {/* Language: a plain select; more languages plug into src/i18n/. */}
      <div className="flex flex-col gap-2">
        <Label htmlFor="appearance-language">{t("settings.appearance.language")}</Label>
        <select
          id="appearance-language"
          value={language}
          onChange={(event) => setLanguage(event.target.value as Language)}
          className="w-fit rounded-md border bg-transparent px-3 py-2 text-sm"
        >
          {LANGUAGES.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
