// Vertical navigation for one instance page. The links use real router URLs
// so browser back/forward and direct links work.

import { useRef, type KeyboardEvent } from "react";
import {
  FileText,
  Globe,
  Image,
  LayoutDashboard,
  Palette,
  Puzzle,
  Server,
  SlidersHorizontal,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { cn } from "cn";

/** One route tab shown in the instance navigation. */
interface InstanceTabDefinition {
  slug: string;
  label: string;
  Icon: LucideIcon;
}

/** The instance tabs, in the order shown in the sidebar. */
export const INSTANCE_TABS = [
  { slug: "overview", label: "Overview", Icon: LayoutDashboard },
  { slug: "mods", label: "Mods", Icon: Puzzle },
  { slug: "resource-packs", label: "Resource packs", Icon: Palette },
  { slug: "shader-packs", label: "Shader packs", Icon: Sparkles },
  { slug: "worlds", label: "Worlds", Icon: Globe },
  { slug: "screenshots", label: "Screenshots", Icon: Image },
  { slug: "servers", label: "Servers", Icon: Server },
  { slug: "logs", label: "Logs", Icon: FileText },
  { slug: "settings", label: "Settings", Icon: SlidersHorizontal },
] as const satisfies readonly InstanceTabDefinition[];

/** A valid tab slug used by the instance page route. */
export type InstanceTab = (typeof INSTANCE_TABS)[number]["slug"];

/** Whether a route value is one of the known instance tabs. */
export function isInstanceTab(value: string | undefined): value is InstanceTab {
  return INSTANCE_TABS.some((tab) => tab.slug === value);
}

interface InstanceTabNavProps {
  /** The instance whose tabs are shown. */
  instanceId: string;
  /** The currently selected tab. */
  activeTab: InstanceTab;
}

/** Vertical instance tab list with mouse and arrow-key navigation. */
export function InstanceTabNav({ instanceId, activeTab }: InstanceTabNavProps) {
  const navigate = useNavigate();
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);

  /** Moves focus and follows the tab when an arrow key is pressed. */
  function handleKeyDown(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
    let nextIndex: number | null = null;

    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = Math.min(index + 1, INSTANCE_TABS.length - 1);
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = Math.max(index - 1, 0);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = INSTANCE_TABS.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();

    const nextTab = INSTANCE_TABS[nextIndex];
    navigate(`/instances/${encodeURIComponent(instanceId)}/${nextTab.slug}`);
    window.requestAnimationFrame(() => tabRefs.current[nextIndex]?.focus());
  }

  return (
    <nav
      aria-label="Instance sections"
      className="flex w-[180px] min-w-[180px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-3"
    >
      {INSTANCE_TABS.map(({ slug, label, Icon }, index) => {
        const selected = slug === activeTab;
        return (
          <Link
            key={slug}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            to={`/instances/${encodeURIComponent(instanceId)}/${slug}`}
            onKeyDown={(event) => handleKeyDown(event, index)}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "relative flex min-h-8 items-center gap-2.5 rounded-md px-3 py-1.5 text-[13px] font-bold leading-[18px]",
              "transition-state",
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
            <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
