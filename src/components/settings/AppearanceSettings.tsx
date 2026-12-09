// Settings → Appearance: pick a theme with three preview cards, and switch
// "Reduce animations" on or off. Both are applied and saved immediately, so
// there is no Save button in this section.

import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ThemePreviewCard } from "@/components/settings/ThemePreviewCard";
import { useI18n } from "@/i18n";
import { applyReducedMotion, isReducedMotion, subscribeReducedMotion } from "@/lib/motion";
import { applyTheme, getStoredTheme, subscribeTheme, type Theme } from "@/lib/theme";

/** Appearance section of the Settings page. */
export function AppearanceSettings() {
  const { t } = useI18n();
  const [theme, setTheme] = useState<Theme>(getStoredTheme);
  const [reduceMotion, setReduceMotion] = useState(isReducedMotion);

  // Stay in sync when the theme or motion flag changes elsewhere.
  useEffect(() => subscribeTheme((next) => setTheme(next)), []);
  useEffect(() => subscribeReducedMotion(setReduceMotion), []);

  /** Applies and remembers the chosen theme. */
  function changeTheme(next: Theme) {
    setTheme(next);
    applyTheme(next);
  }

  /** Applies and remembers the motion preference. */
  function changeReduceMotion(next: boolean) {
    setReduceMotion(next);
    applyReducedMotion(next);
  }

  const themeOptions: ReadonlyArray<{ value: Theme; label: string; hint: string }> = [
    {
      value: "system",
      label: t("settings.theme.system"),
      hint: t("settings.appearance.systemHint"),
    },
    {
      value: "light",
      label: t("settings.theme.light"),
      hint: t("settings.appearance.lightHint"),
    },
    {
      value: "dark",
      label: t("settings.theme.dark"),
      hint: t("settings.appearance.darkHint"),
    },
  ];

  return (
    <section aria-labelledby="settings-appearance-title" className="flex flex-col gap-5">
      <div>
        <h1
          id="settings-appearance-title"
          className="text-[32px] font-bold leading-10 tracking-[-0.2px] text-foreground"
        >
          {t("settings.appearance.title")}
        </h1>
        <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
          {t("settings.appearance.description")}
        </p>
      </div>

      {/* Theme preview cards. */}
      <div className="max-w-2xl rounded-md border border-border bg-surface-variant p-5">
        <p className="text-[13px] font-bold leading-[18px] text-foreground">
          {t("settings.appearance.theme")}
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {themeOptions.map((option) => (
            <ThemePreviewCard
              key={option.value}
              value={option.value}
              label={option.label}
              hint={option.hint}
              selected={theme === option.value}
              onSelect={changeTheme}
            />
          ))}
        </div>
      </div>

      {/* Motion and accessibility. */}
      <div className="flex max-w-2xl items-center justify-between gap-6 rounded-md border border-border bg-surface-variant p-5">
        <div className="max-w-md">
          <Label
            htmlFor="settings-reduce-motion"
            className="text-[13px] font-bold leading-[18px] text-foreground"
          >
            {t("settings.appearance.reduceMotion")}
          </Label>
          <p className="mt-1 text-[12px] leading-4 text-muted-foreground">
            {t("settings.appearance.reduceMotionDescription")}
          </p>
        </div>
        <Switch
          id="settings-reduce-motion"
          checked={reduceMotion}
          onCheckedChange={changeReduceMotion}
          className="shrink-0"
        />
      </div>
    </section>
  );
}
