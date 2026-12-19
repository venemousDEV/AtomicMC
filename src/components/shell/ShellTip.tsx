// Small tooltip used by the app shell (title bar, sidebar, instance and
// settings rails). It is a thin wrapper around the vendored React Bits
// WarmTooltip: solid inverted tokens, 400ms first delay, and no delay when
// moving between tooltips (the shell mounts one WarmTooltipGroup).

import { useEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from "react";
import { cn } from "cn";

import WarmTooltip from "@/components/reactbits/WarmTooltip";

/** Matches the collapsed-sidebar breakpoint in index.css. */
const COLLAPSED_QUERY = "(max-width: 935px)";

/** True while the media query matches; updates when the window resizes. */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === "undefined" ? false : window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = () => setMatches(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [query]);
  return matches;
}

/**
 * Tracks whether an element is narrower than `threshold` px. The instance
 * rail and the settings rail collapse to icons with container queries, which
 * a media query cannot see, so they measure their own width instead.
 */
export function useElementNarrow<T extends HTMLElement>(
  threshold: number,
): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setNarrow(element.getBoundingClientRect().width < threshold);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [threshold]);
  return [ref, narrow];
}

interface ShellTipProps {
  /** Text shown in the tooltip. */
  label: string;
  /** Which side of the child the bubble opens on. */
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  /** Only show the tooltip while the sidebar/rail is collapsed to icons. */
  onlyWhenCollapsed?: boolean;
  /** A separate hover target that warms the tooltip (not wrapped). */
  disabled?: boolean;
  children: ReactNode;
}

/** Wraps a control and shows a warm tooltip on hover and keyboard focus. */
export function ShellTip({
  label,
  side = "bottom",
  className,
  onlyWhenCollapsed = false,
  disabled = false,
  children,
}: ShellTipProps) {
  const collapsed = useMediaQuery(COLLAPSED_QUERY);
  const off = disabled || (onlyWhenCollapsed && !collapsed);

  return (
    <WarmTooltip
      content={label}
      side={side}
      size="sm"
      radius={8}
      gap={8}
      popScale={1}
      popBlur={0}
      arrow={side === "top" || side === "bottom"}
      surfaceColor="var(--foreground)"
      inkColor="var(--background)"
      disabled={off}
      // WarmTooltip clones its child, so pass the single element through.
      className={cn(className)}
    >
      {children as ReactElement<Record<string, unknown>>}
    </WarmTooltip>
  );
}
