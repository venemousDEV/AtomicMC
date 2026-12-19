// Vertical navigation for one instance page. The links use real router URLs
// so browser back/forward and direct links work. The items are rendered by the
// vendored React Bits LineSidebar: labels warm toward the text colour near the
// pointer, while a static selected highlight sits behind the active item (it
// jumps straight there, no slide). Text and icons themselves never move.

import { useRef, type KeyboardEvent } from "react";
import {
  FileText,
  Globe,
  History,
  Image,
  LayoutDashboard,
  Palette,
  Puzzle,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router";

import LineSidebar from "@/components/reactbits/LineSidebar";
import { ShellTip, useElementNarrow } from "@/components/shell/ShellTip";

/** One route tab shown in the instance page. */
interface InstanceTabDefinition {
  slug: string;
  label: string;
  Icon: LucideIcon;
}

/** The instance routes, in route order. */
export const INSTANCE_TABS = [
  { slug: "overview", label: "Overview", Icon: LayoutDashboard },
  { slug: "mods", label: "Mods", Icon: Puzzle },
  { slug: "resource-packs", label: "Resource packs", Icon: Palette },
  { slug: "shader-packs", label: "Shader packs", Icon: Palette },
  { slug: "worlds", label: "Worlds", Icon: Globe },
  { slug: "screenshots", label: "Screenshots", Icon: Image },
  { slug: "time-machine", label: "Time Machine", Icon: History },
  { slug: "servers", label: "Servers", Icon: Globe },
  { slug: "logs", label: "Logs", Icon: FileText },
  { slug: "settings", label: "Settings", Icon: SlidersHorizontal },
] as const satisfies readonly InstanceTabDefinition[];

/** A valid tab slug used by the instance page route. */
export type InstanceTab = (typeof INSTANCE_TABS)[number]["slug"];

/** One entry shown in the instance rail. */
interface RailEntry {
  key: string;
  label: string;
  route: InstanceTab;
  matches: readonly InstanceTab[];
  Icon: LucideIcon;
}

/** The eight entries shown in the instance rail. */
export const INSTANCE_RAIL: readonly RailEntry[] = [
  {
    key: "overview",
    label: "Overview",
    route: "overview",
    matches: ["overview"],
    Icon: LayoutDashboard,
  },
  {
    key: "mods",
    label: "Mods",
    route: "mods",
    matches: ["mods"],
    Icon: Puzzle,
  },
  {
    key: "packs",
    label: "Packs",
    route: "resource-packs",
    matches: ["resource-packs", "shader-packs"],
    Icon: Palette,
  },
  {
    key: "worlds",
    label: "Worlds and servers",
    route: "worlds",
    matches: ["worlds", "servers"],
    Icon: Globe,
  },
  {
    key: "screenshots",
    label: "Screenshots",
    route: "screenshots",
    matches: ["screenshots"],
    Icon: Image,
  },
  {
    key: "time-machine",
    label: "Time Machine",
    route: "time-machine",
    matches: ["time-machine"],
    Icon: History,
  },
  {
    key: "logs",
    label: "Logs",
    route: "logs",
    matches: ["logs"],
    Icon: FileText,
  },
  {
    key: "settings",
    label: "Settings",
    route: "settings",
    matches: ["settings"],
    Icon: SlidersHorizontal,
  },
];

/** Counts shown right-aligned on rail entries, keyed by rail key. */
export type InstanceRailCounts = Partial<Record<string, number>>;

/** Whether a route value is one of the known instance tabs. */
export function isInstanceTab(value: string | undefined): value is InstanceTab {
  return INSTANCE_TABS.some((tab) => tab.slug === value);
}

/** The rail index used to pick the enter direction between two routes. */
export function railIndexForTab(tab: InstanceTab): number {
  return INSTANCE_RAIL.findIndex((entry) => entry.matches.includes(tab));
}

/** Row height (40px) plus the 4px gap between rows. */
const RAIL_ROW_STEP = 44;

interface InstanceTabNavProps {
  /** The instance whose tabs are shown. */
  instanceId: string;
  /** The currently selected tab. */
  activeTab: InstanceTab;
  /** Optional counts shown right-aligned on rail entries. */
  counts?: InstanceRailCounts;
}

/** Vertical instance tab list with mouse and arrow-key navigation. */
export function InstanceTabNav({
  instanceId,
  activeTab,
  counts,
}: InstanceTabNavProps) {
  const navigate = useNavigate();
  const linkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [railRef, collapsed] = useElementNarrow<HTMLDivElement>(100);
  const activeIndex = INSTANCE_RAIL.findIndex((entry) =>
    entry.matches.includes(activeTab),
  );

  /** Moves focus and follows the tab when an arrow key is pressed. */
  function handleKeyDown(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
    let nextIndex: number | null = null;

    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = Math.min(index + 1, INSTANCE_RAIL.length - 1);
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = Math.max(index - 1, 0);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = INSTANCE_RAIL.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();

    const nextTab = INSTANCE_RAIL[nextIndex];
    navigate(`/instances/${encodeURIComponent(instanceId)}/${nextTab.route}`);
    window.requestAnimationFrame(() => linkRefs.current[nextIndex]?.focus());
  }

  return (
    <div ref={railRef} className="instance-rail">
      {activeIndex >= 0 && (
        <span
          aria-hidden
          className="instance-rail-highlight"
          style={{ transform: `translateY(${activeIndex * RAIL_ROW_STEP}px)` }}
        />
      )}

      <LineSidebar
        ariaLabel="Instance sections"
        className="w-full"
        activeIndex={activeIndex >= 0 ? activeIndex : null}
        items={INSTANCE_RAIL.map(({ key, label }) => ({
          label,
          count: counts?.[key],
        }))}
        showMarker={false}
        showIndex={false}
        maxShift={0}
        itemGap={4}
        fontSize={0.875}
        smoothing={120}
        accentColor="var(--foreground)"
        textColor="var(--muted-foreground)"
        renderItem={(_label, index) => {
          const { key, label, route, matches, Icon } = INSTANCE_RAIL[index];
          const selected = matches.includes(activeTab);
          const count = counts?.[key];

          return (
            <ShellTip label={label} side="right" disabled={!collapsed} className="w-full">
              <Link
                ref={(node) => {
                  linkRefs.current[index] = node;
                }}
                to={`/instances/${encodeURIComponent(instanceId)}/${route}`}
                onKeyDown={(event) => handleKeyDown(event, index)}
                aria-current={selected ? "page" : undefined}
                aria-label={label}
                className="instance-rail-item relative z-[1] [color:inherit]"
              >
                <Icon
                  className="instance-rail-icon"
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span className="instance-rail-label">{label}</span>
                {count !== undefined && (
                  <span className="instance-rail-count">{count}</span>
                )}
              </Link>
            </ShellTip>
          );
        }}
      />
    </div>
  );
}
