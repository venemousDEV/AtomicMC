// Small CSS-driven tooltip used by the app shell (title bar and sidebar).
// The full shared tooltip primitive replaces this in the UI component phase.

import type { ReactNode } from "react";
import { cn } from "cn";

interface ShellTipProps {
  /** Text shown in the tooltip. */
  label: string;
  /** Which side of the child the bubble opens on. */
  side?: "bottom" | "right";
  className?: string;
  /** Extra classes for the bubble (for example to hide it when not needed). */
  bubbleClassName?: string;
  children: ReactNode;
}

/** Wraps a control and shows a tooltip after a short hover/focus delay. */
export function ShellTip({
  label,
  side = "bottom",
  className,
  bubbleClassName,
  children,
}: ShellTipProps) {
  return (
    <span className={cn("shell-tip", className)}>
      {children}
      <span
        role="tooltip"
        data-side={side}
        className={cn("shell-tip-bubble", bubbleClassName)}
      >
        {label}
      </span>
    </span>
  );
}
