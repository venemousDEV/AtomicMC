// The 176px section rail on the Settings page (48px icons only when the page
// is narrow). One highlight element slides behind the sections with
// translateY over 200ms; labels and icons themselves never move.

import {
  Cpu,
  Database,
  Download,
  Palette,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

import { ShellTip } from "@/components/shell/ShellTip";
import { useI18n, type MessageKey } from "@/i18n";

/** Every settings section, in the order shown in the rail. */
export const SETTINGS_SECTIONS = [
  { id: "general", labelKey: "settings.sections.general", Icon: SlidersHorizontal },
  { id: "appearance", labelKey: "settings.sections.appearance", Icon: Palette },
  { id: "java", labelKey: "settings.sections.java", Icon: Cpu },
  { id: "downloads", labelKey: "settings.sections.downloads", Icon: Download },
  { id: "data", labelKey: "settings.sections.data", Icon: Database },
] as const satisfies ReadonlyArray<{
  id: string;
  labelKey: MessageKey;
  Icon: LucideIcon;
}>;

/** A valid section id used by the Settings page. */
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

/** Row height (40px) plus the 4px gap between items. */
const ROW_STEP = 44;

interface SettingsSectionNavProps {
  /** The section currently shown. */
  active: SettingsSection;
  /** Called when another section is picked. */
  onChange: (section: SettingsSection) => void;
}

/** Vertical list of the global settings sections. */
export function SettingsSectionNav({ active, onChange }: SettingsSectionNavProps) {
  const { t } = useI18n();
  const activeIndex = Math.max(
    0,
    SETTINGS_SECTIONS.findIndex((section) => section.id === active),
  );

  return (
    <nav
      aria-label={t("settings.sections.label")}
      className="settings-rail relative"
    >
      <span
        aria-hidden
        className="settings-rail-highlight"
        style={{ transform: `translateY(${activeIndex * ROW_STEP}px)` }}
      />

      {SETTINGS_SECTIONS.map(({ id, labelKey, Icon }) => {
        const label = t(labelKey);
        const selected = active === id;
        return (
          <ShellTip
            key={id}
            label={label}
            side="right"
            className="settings-rail-tip w-full"
          >
            <button
              type="button"
              aria-pressed={selected}
              aria-label={label}
              data-active={selected ? "true" : undefined}
              onClick={() => onChange(id)}
              className="settings-rail-item"
            >
              <Icon className="settings-rail-icon" strokeWidth={1.75} aria-hidden />
              <span className="settings-rail-label">{label}</span>
            </button>
          </ShellTip>
        );
      })}
    </nav>
  );
}
