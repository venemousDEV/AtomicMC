// Settings → Appearance: theme (System/Light/Dark), color direction
// (Patina/Redstone/Amethyst) and "Reduce animations". Every control applies
// and saves itself immediately, so this section has no Save button.

import { useEffect, useState } from "react";

import { SettingsRow } from "@/components/instances/SettingsRow";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n";
import {
  applyReducedMotion,
  isReducedMotion,
  subscribeReducedMotion,
} from "@/lib/motion";
import {
  applyDirection,
  applyTheme,
  getStoredDirection,
  getStoredTheme,
  subscribeDirection,
  subscribeTheme,
  type ColorDirection,
  type Theme,
} from "@/lib/theme";

/** Appearance section of the Settings page. */
export function AppearanceSettings() {
  const { t } = useI18n();
  const [theme, setTheme] = useState<Theme>(getStoredTheme);
  const [direction, setDirection] = useState<ColorDirection>(getStoredDirection);
  const [reduceMotion, setReduceMotion] = useState(isReducedMotion);

  // Stay in sync when appearance changes elsewhere.
  useEffect(() => subscribeTheme((next) => setTheme(next)), []);
  useEffect(() => subscribeDirection(setDirection), []);
  useEffect(() => subscribeReducedMotion(setReduceMotion), []);

  /** Applies and remembers the chosen theme. */
  function changeTheme(next: Theme) {
    setTheme(next);
    applyTheme(next);
  }

  /** Applies and remembers the chosen color direction. */
  function changeDirection(next: ColorDirection) {
    setDirection(next);
    applyDirection(next);
  }

  /** Applies and remembers the motion preference. */
  function changeReduceMotion(next: boolean) {
    setReduceMotion(next);
    applyReducedMotion(next);
  }

  return (
    <section aria-labelledby="settings-appearance-title" className="flex flex-col">
      <h2 id="settings-appearance-title" className="text-title font-medium text-foreground">
        {t("settings.sections.appearance")}
      </h2>

      <div className="settings-list mt-2 flex flex-col">
        <SettingsRow
          label="Theme"
          help="System follows your Windows setting."
        >
          <div className="flex w-full justify-end">
            <SegmentedControl
              value={theme}
              onValueChange={changeTheme}
              ariaLabel="Theme"
              options={[
                { value: "system", label: t("settings.theme.system") },
                { value: "light", label: t("settings.theme.light") },
                { value: "dark", label: t("settings.theme.dark") },
              ]}
            />
          </div>
        </SettingsRow>

        <SettingsRow label="Color" help="Applied immediately.">
          <div className="flex w-full justify-end">
            <SegmentedControl
              value={direction}
              onValueChange={changeDirection}
              ariaLabel="Color"
              options={[
                { value: "patina", label: "Patina" },
                { value: "redstone", label: "Redstone" },
                { value: "amethyst", label: "Amethyst" },
              ]}
            />
          </div>
        </SettingsRow>

        <SettingsRow
          label={t("settings.appearance.reduceMotion")}
          help="Turns off sliding transitions and motion effects across the launcher."
          htmlFor="settings-reduce-motion"
        >
          <div className="flex w-full justify-end">
            <Switch
              id="settings-reduce-motion"
              checked={reduceMotion}
              onCheckedChange={changeReduceMotion}
              aria-label={t("settings.appearance.reduceMotion")}
            />
          </div>
        </SettingsRow>
      </div>
    </section>
  );
}
