// Settings → General: launcher language (fixed to English for now) and the
// layout the Instances page opens with. The view choice is saved right away in
// localStorage, the same value the Instances page itself uses.

import { LayoutGrid, List } from "lucide-react";
import { cn } from "cn";
import type { ReactNode } from "react";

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

  const viewOptions = [
    { value: "grid" as const, label: t("settings.general.grid"), Icon: LayoutGrid },
    { value: "list" as const, label: t("settings.general.list"), Icon: List },
  ];

  return (
    <section aria-labelledby="settings-general-title" className="flex flex-col gap-5">
      <div>
        <h1
          id="settings-general-title"
          className="text-[18px] font-bold leading-6 tracking-tight text-foreground"
        >
          {t("settings.general.title")}
        </h1>
        <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
          {t("settings.general.description")}
        </p>
      </div>

      <div className="max-w-2xl divide-y divide-border rounded-md border border-border bg-surface-variant">
        <SettingRow
          label={t("settings.general.language")}
          description={t("settings.general.languageDescription")}
        >
          {/* Only English ships today, so the value is shown as fixed. */}
          <div className="flex shrink-0 items-center gap-2 rounded-md border border-border bg-surface-container px-3 py-1.5">
            <span className="text-[13px] font-bold text-foreground">{languageLabel}</span>
            <span className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              {t("settings.general.fixed")}
            </span>
          </div>
        </SettingRow>

        <SettingRow
          label={t("settings.general.defaultView")}
          description={t("settings.general.defaultViewDescription")}
        >
          <div className="inline-flex shrink-0 rounded-md border border-control-border bg-background p-0.5">
            {viewOptions.map(({ value, label, Icon }) => {
              const selected = viewMode === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangeView(value)}
                  className={cn(
                    "relative flex min-h-8 items-center gap-1.5 rounded px-3 py-1.5 text-[12px] font-bold",
                    "transition-state outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "bg-selected text-selected-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {selected && (
                    <span
                      aria-hidden
                      className="absolute top-1 bottom-1 left-0 w-[3px] rounded-[2px] bg-indicator"
                    />
                  )}
                  <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                  {label}
                </button>
              );
            })}
          </div>
        </SettingRow>
      </div>
    </section>
  );
}
