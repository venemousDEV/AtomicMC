// The 176px section rail on the Settings page (48px icons only when the page
// is narrow). Items come from the vendored React Bits LineSidebar, so labels
// near the pointer warm toward the text colour; one static highlight sits
// behind the active section (it jumps straight there, no slide). Labels and
// icons never move.

import {
  Cpu,
  Database,
  Download,
  Palette,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";

import LineSidebar from "@/components/reactbits/LineSidebar";
import { ShellTip, useElementNarrow } from "@/components/shell/ShellTip";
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
  const [railRef, collapsed] = useElementNarrow<HTMLDivElement>(100);
  const activeIndex = Math.max(
    0,
    SETTINGS_SECTIONS.findIndex((section) => section.id === active),
  );

  return (
    <div ref={railRef} className="settings-rail">
      <span
        aria-hidden
        className="settings-rail-highlight"
        style={{ transform: `translateY(${activeIndex * ROW_STEP}px)` }}
      />

      <LineSidebar
        ariaLabel={t("settings.sections.label")}
        className="w-full"
        activeIndex={activeIndex}
        items={SETTINGS_SECTIONS.map(({ labelKey }) => ({ label: t(labelKey) }))}
        showMarker={false}
        showIndex={false}
        maxShift={0}
        itemGap={4}
        fontSize={0.875}
        smoothing={120}
        accentColor="var(--foreground)"
        textColor="var(--muted-foreground)"
        renderItem={(_label, index) => {
          const { id, labelKey, Icon } = SETTINGS_SECTIONS[index];
          const label = t(labelKey);
          const selected = active === id;
          return (
            <ShellTip label={label} side="right" disabled={!collapsed} className="w-full">
              <button
                type="button"
                aria-pressed={selected}
                aria-label={label}
                data-active={selected ? "true" : undefined}
                onClick={() => onChange(id)}
                className="settings-rail-item relative z-[1] [color:inherit]"
              >
                <Icon className="settings-rail-icon" strokeWidth={1.75} aria-hidden />
                <span className="settings-rail-label">{label}</span>
              </button>
            </ShellTip>
          );
        }}
      />
    </div>
  );
}
