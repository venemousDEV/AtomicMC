// Settings → General: launcher language (fixed to English for now) and the
// layout the Instances page opens with. The view choice is saved right away in
// localStorage, the same value the Instances page itself uses.

import { LayoutGrid, List } from "lucide-react";
import type { ReactNode } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { LANGUAGES, useI18n } from "@/i18n";
import type { InstanceViewMode } from "@/lib/instanceView";

interface GeneralSettingsProps {
  /** Saved Instances page layout. */
  viewMode: InstanceViewMode;
  /** Called when the user picks Grid or List. */
  onChangeView: (mode: InstanceViewMode) => void;
}

/** One row in the settings card: text on the left, control on the right. */
function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div className="max-w-md">
        <p className="text-[13px] font-bold leading-[18px] text-foreground">{label}</p>
        <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

/** General section of the Settings page. */
export function GeneralSettings({ viewMode, onChangeView }: GeneralSettingsProps) {
  const { t, language } = useI18n();
  const languageLabel = LANGUAGES.find((entry) => entry.id === language)?.label ?? "English";

  return (
    <section aria-labelledby="settings-general-title" className="flex flex-col gap-5">
      <div>
        <h1
          id="settings-general-title"
          className="text-[32px] font-bold leading-10 tracking-[-0.2px] text-foreground"
        >
          {t("settings.general.title")}
        </h1>
        <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
          {t("settings.general.description")}
        </p>
      </div>

      <div className="max-w-2xl divide-y divide-border rounded-md border border-border bg-card">
        <SettingRow
          label={t("settings.general.language")}
          description={t("settings.general.languageDescription")}
        >
          {/* Only English ships today, so the value is shown cleanly without a nested pill border. */}
          <div className="flex shrink-0 items-center gap-2 rounded-md bg-muted px-3 py-1.5">
            <span className="text-[13px] font-bold text-foreground">{languageLabel}</span>
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-muted-foreground">
              {t("settings.general.fixed")}
            </span>
          </div>
        </SettingRow>

        <SettingRow
          label={t("settings.general.defaultView")}
          description={t("settings.general.defaultViewDescription")}
        >
          <SegmentedControl
            value={viewMode}
            onValueChange={onChangeView}
            ariaLabel={t("settings.general.defaultView")}
            options={[
              {
                value: "grid",
                label: t("settings.general.grid"),
                icon: <LayoutGrid className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />,
              },
              {
                value: "list",
                label: t("settings.general.list"),
                icon: <List className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />,
              },
            ]}
          />
        </SettingRow>
      </div>
    </section>
  );
}
