// The 180px section rail on the Settings page. It matches the instance
// settings rail: a small uppercase label, icon + label buttons, and a 3px
// indicator bar on the selected section.

import { Cpu, HardDrive, Palette, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { cn } from "cn";

import { useI18n, type MessageKey } from "@/i18n";

/** Every settings section, in the order shown in the rail. */
export const SETTINGS_SECTIONS = [
  { id: "general", labelKey: "settings.sections.general", Icon: SlidersHorizontal },
  { id: "appearance", labelKey: "settings.sections.appearance", Icon: Palette },
  { id: "java", labelKey: "settings.sections.java", Icon: Cpu },
  { id: "data", labelKey: "settings.sections.data", Icon: HardDrive },
] as const satisfies ReadonlyArray<{
  id: string;
  labelKey: MessageKey;
  Icon: LucideIcon;
}>;

/** A valid section id used by the Settings page. */
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

interface SettingsSectionNavProps {
  /** The section currently shown. */
  active: SettingsSection;
  /** Called when another section is picked. */
  onChange: (section: SettingsSection) => void;
}

/** Vertical list of the global settings sections. */
export function SettingsSectionNav({ active, onChange }: SettingsSectionNavProps) {
  const { t } = useI18n();

  return (
    <nav
      aria-label={t("settings.sections.label")}
      className="flex w-[180px] min-w-[180px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border bg-surface-variant p-3"
    >
      <span className="px-3 pt-1 pb-1.5 text-[12px] font-bold uppercase tracking-[0.5px] text-muted-foreground">
        {t("settings.sections.label")}
      </span>

      {SETTINGS_SECTIONS.map(({ id, labelKey, Icon }) => {
        const selected = active === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(id)}
            className={cn(
              "relative flex min-h-8 items-center gap-2.5 rounded-md px-3 py-1.5 text-left",
              "text-[13px] font-bold leading-[18px]",
              "transition-state outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "bg-selected text-selected-foreground"
                : "text-muted-foreground hover:bg-surface-container hover:text-foreground",
            )}
          >
            {selected && (
              <span
                aria-hidden
                className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-[2px] bg-indicator"
              />
            )}
            <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="truncate">{t(labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
