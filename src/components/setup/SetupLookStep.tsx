// First-run step 2: theme (System / Light / Dark) and color direction
// (Patina / Redstone / Amethyst). Both apply and save immediately, so the
// whole app updates behind the step while the user picks.

import { useEffect, useState } from "react";
import { SetupNav } from "@/components/setup/SetupNav";
import JellyRadio from "@/components/reactbits/JellyRadio";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useI18n } from "@/i18n";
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

/** The three color directions, in the order shown on the cards. */
const DIRECTIONS: ReadonlyArray<{ value: ColorDirection; label: string }> = [
  { value: "patina", label: "Patina" },
  { value: "redstone", label: "Redstone" },
  { value: "amethyst", label: "Amethyst" },
];

interface SetupLookStepProps {
  onBack: () => void;
  onNext: () => void;
}

/** "Choose a look" step of the first-run setup. */
export function SetupLookStep({ onBack, onNext }: SetupLookStepProps) {
  const { t } = useI18n();
  const [theme, setTheme] = useState<Theme>(getStoredTheme);
  const [direction, setDirection] = useState<ColorDirection>(getStoredDirection);

  // Keep the controls in sync if the OS theme changes while this step is open.
  useEffect(() => subscribeTheme((next) => setTheme(next)), []);
  useEffect(() => subscribeDirection(setDirection), []);

  function changeTheme(next: Theme) {
    setTheme(next);
    applyTheme(next);
  }

  function changeDirection(next: ColorDirection) {
    setDirection(next);
    applyDirection(next);
  }

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header>
        <h1
          data-setup-heading
          tabIndex={-1}
          className="text-page-title font-medium text-foreground outline-none"
        >
          Choose a look
        </h1>
        <p className="mt-1 text-secondary text-muted-foreground">
          Applied immediately. You can switch any time in Settings.
        </p>
      </header>

      <div className="flex flex-col gap-2">
        <span id="setup-theme-label" className="text-body font-medium text-foreground">
          Theme
        </span>
        <SegmentedControl<Theme>
          value={theme}
          onValueChange={changeTheme}
          ariaLabel="Theme"
          className="self-start"
          options={[
            { value: "system", label: t("settings.theme.system") },
            { value: "light", label: t("settings.theme.light") },
            { value: "dark", label: t("settings.theme.dark") },
          ]}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-body font-medium text-foreground">
          Color
        </span>
        {/* React Bits JellyRadio: the color direction choices, with swatches. */}
        <JellyRadio
          ariaLabel="Color direction"
          value={direction}
          onChange={(value) => changeDirection(value as ColorDirection)}
          size="lg"
          radius={8}
          gap={8}
          bounce={0}
          jelly={0}
          swell={0}
          barge={0}
          shrink={0}
          items={DIRECTIONS.map(({ value, label }) => ({
            value,
            label: (
              <span className="inline-flex items-center gap-2">
                <span
                  className="dark flex gap-0.5"
                  data-direction={value}
                  aria-hidden
                >
                  <span className="size-4 rounded-sm border border-border bg-background" />
                  <span className="size-4 rounded-sm bg-primary" />
                </span>
                {label}
              </span>
            ),
          }))}
        />
      </div>

      <SetupNav onBack={onBack} onNext={onNext} />
    </div>
  );
}
