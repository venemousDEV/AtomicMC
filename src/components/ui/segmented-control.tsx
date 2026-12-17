// Segmented control: one selected indicator slides behind the active segment
// with translateX + scaleX (measured, origin left) over 200ms.

import type { ReactNode } from "react";
import { cn } from "cn";

import {
  INDICATOR_BASE_WIDTH,
  useSlidingIndicator,
} from "@/hooks/useSlidingIndicator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  ariaLabel?: string;
  /** Kept for compatibility; native tooltips are not used. */
  title?: string;
  icon?: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  ariaLabel: string;
  className?: string;
  /** Compact icon-only segments (the label stays as the accessible name). */
  iconOnly?: boolean;
  /** Prevents changing the selected segment while a task is running. */
  disabled?: boolean;
}

/** Equal-width segmented control with a sliding selected-fill indicator. */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  className,
  iconOnly = false,
  disabled = false,
}: SegmentedControlProps<T>) {
  const { containerRef, measure } = useSlidingIndicator<HTMLDivElement>(
    '[data-indicator-active="true"]',
    [value, options.length],
  );

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      className={cn(
        "relative inline-flex flex-wrap items-center gap-1 rounded-md border border-input bg-card p-1",
        className,
      )}
    >
      <span
        aria-hidden
        className="segmented-thumb pointer-events-none absolute top-1 bottom-1 left-0 rounded-sm bg-muted"
        style={{
          width: `${INDICATOR_BASE_WIDTH}px`,
          transform: `translateX(${measure.left}px) scaleX(${measure.width / INDICATOR_BASE_WIDTH})`,
          transformOrigin: "left center",
          opacity: measure.ready ? 1 : 0,
        }}
      />

      {options.map((option) => {
        const selected = option.value === value;
        const optionLabel = option.ariaLabel ?? option.label;
        const button = (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-label={optionLabel}
            disabled={disabled}
            data-indicator-active={selected ? "true" : undefined}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "relative z-10 inline-flex h-8 items-center justify-center gap-1.5 rounded-sm px-3",
              "text-secondary whitespace-nowrap transition-state active:duration-100",
              "disabled:cursor-not-allowed disabled:opacity-50",
              iconOnly ? "min-w-9" : "",
              selected
                ? "font-medium text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon}
            {!iconOnly && <span>{option.label}</span>}
          </button>
        );

        if (!iconOnly) return button;

        return (
          <Tooltip key={option.value}>
            <TooltipTrigger asChild>{button}</TooltipTrigger>
            <TooltipContent side="bottom">{optionLabel}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
