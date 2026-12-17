// Settings → General: the launcher language (English only for now) and the
// layout the Instances page opens with. The view choice is saved right away in
// localStorage, the same value the Instances page itself uses.

import { LayoutGrid, List } from "lucide-react";

import { SettingsRow } from "@/components/instances/SettingsRow";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LANGUAGES, useI18n } from "@/i18n";
import type { InstanceViewMode } from "@/lib/instanceView";

interface GeneralSettingsProps {
  /** Saved Instances page layout. */
  viewMode: InstanceViewMode;
  /** Called when the user picks Grid or List. */
  onChangeView: (mode: InstanceViewMode) => void;
}

/** General section of the Settings page. */
export function GeneralSettings({ viewMode, onChangeView }: GeneralSettingsProps) {
  const { t, language } = useI18n();
  const languageLabel = LANGUAGES.find((entry) => entry.id === language)?.label ?? "English";

  return (
    <section aria-labelledby="settings-general-title" className="flex flex-col">
      <h2 id="settings-general-title" className="text-title font-medium text-foreground">
        {t("settings.sections.general")}
      </h2>

      <div className="settings-list mt-2 flex flex-col">
        <SettingsRow
          label="Language"
          help="Applies after you close this page."
        >
          <div className="flex w-full justify-end">
            <div
              className="flex h-10 min-w-40 items-center justify-between gap-3 rounded-md border border-border bg-muted px-3"
              aria-label={`Language: ${languageLabel} (fixed)`}
            >
              <span className="text-body text-foreground">{languageLabel}</span>
              <span className="text-meta text-muted-foreground">
                {t("settings.general.fixed")}
              </span>
            </div>
          </div>
        </SettingsRow>

        <SettingsRow
          label="Instance view"
          help="How the Instances page opens."
        >
          <div className="flex w-full justify-end">
            <SegmentedControl
              value={viewMode}
              onValueChange={onChangeView}
              ariaLabel="Instance view"
              options={[
                {
                  value: "grid",
                  label: t("settings.general.grid"),
                  icon: (
                    <LayoutGrid
                      className="size-3.5 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                  ),
                },
                {
                  value: "list",
                  label: t("settings.general.list"),
                  icon: (
                    <List
                      className="size-3.5 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                  ),
                },
              ]}
            />
          </div>
        </SettingsRow>
      </div>
    </section>
  );
}
