// First-run step 2: theme (System / Light / Dark) and color direction
// (Patina / Redstone / Amethyst). Both apply and save immediately, so the
// whole app updates behind the step while the user picks.

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "cn";

import { SetupNav } from "@/components/setup/SetupNav";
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
        <span id="setup-color-label" className="text-body font-medium text-foreground">
          Color
        </span>
        <div
          role="group"
          aria-labelledby="setup-color-label"
          className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {DIRECTIONS.map(({ value, label }) => {
            const selected = direction === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => changeDirection(value)}
                className={cn(
                  "flex flex-col gap-2 rounded-lg border p-3 text-left transition-state active:duration-100",
                  selected
                    ? "border-primary bg-muted"
                    : "border-border bg-card hover:border-input",
                )}
              >
                {/* The swatch carries `.dark` locally, so its two squares show
                    the real dark background and accent tokens of this direction. */}
                <span className="dark flex gap-1" data-direction={value} aria-hidden>
                  <span className="size-6 rounded-md border border-border bg-background" />
                  <span className="size-6 rounded-md bg-primary" />
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-body font-medium text-foreground">
                    {label}
                  </span>
                  {selected && (
                    <Check
                      className="size-4 shrink-0 text-primary"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <SetupNav onBack={onBack} onNext={onNext} />
    </div>
  );
}
