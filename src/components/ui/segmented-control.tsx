// Segmented control with a sliding thumb (transform only, no left bar or
// underline). Used for view toggles and compact setting switches.

import type { ReactNode } from "react";
import { cn } from "cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  ariaLabel?: string;
  title?: string;
  icon?: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  ariaLabel: string;
  className?: string;
  /** Compact icon-only segments (e.g. Grid / List toggle). */
  iconOnly?: boolean;
}

/** Equal-width segmented control with a sliding selected-fill thumb. */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  className,
  iconOnly = false,
}: SegmentedControlProps<T>) {
  const count = Math.max(options.length, 1);
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative inline-grid h-9 auto-cols-fr grid-flow-col items-center rounded-md border border-control-border bg-surface-variant p-0.5 dark:bg-surface-container",
        className,
      )}
    >
      {/* Sliding thumb: width is static per option count; only transform animates. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0.5 left-0.5"
        style={{ width: `calc((100% - 4px) / ${count})` }}
      >
        <span
          className="segmented-thumb block size-full rounded-sm bg-selected"
          style={{ transform: `translateX(${activeIndex * 100}%)` }}
        />
      </span>

      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={option.ariaLabel ?? option.label}
            title={option.title ?? option.label}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "relative z-10 inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-sm text-[12px] font-bold leading-4 whitespace-nowrap outline-none transition-state",
              "active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring",
              iconOnly ? "px-2.5" : "px-3",
              selected
                ? "text-selected-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon}
            {!iconOnly && <span>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
