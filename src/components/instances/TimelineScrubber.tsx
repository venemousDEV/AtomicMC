// Horizontal timeline shown at the top of the Time Machine screen: the
// existing slider with one stop per snapshot, oldest on the left and newest
// on the right. A dot marks every stop so the number of snapshots is visible
// without moving the thumb.

import { Slider } from "@/components/ui/slider";
import { cn } from "cn";

interface TimelineScrubberProps {
  /** Number of stops (the snapshot count). */
  count: number;
  /** Index of the selected snapshot, oldest = 0, newest = count - 1. */
  value: number;
  /** Called with the newly selected snapshot index. */
  onValueChange: (index: number) => void;
  /** Accessible name of the timeline slider. */
  ariaLabel: string;
  /** Short text describing the selected stop for screen readers. */
  valueText?: string;
  /** Text shown under the left end of the track. */
  oldestLabel: string;
  /** Text shown under the right end of the track. */
  newestLabel: string;
  className?: string;
}

/** Timeline slider with one stop per snapshot. */
export function TimelineScrubber({
  count,
  value,
  onValueChange,
  ariaLabel,
  valueText,
  oldestLabel,
  newestLabel,
  className,
}: TimelineScrubberProps) {
  const max = Math.max(0, count - 1);
  const current = Math.min(Math.max(value, 0), max);

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="relative px-2">
        {count > 1 && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-2 top-1/2 flex -translate-y-1/2 items-center justify-between"
          >
            {Array.from({ length: count }).map((_, index) => (
              <span
                key={index}
                className={cn(
                  "size-1.5 rounded-full transition-state",
                  index === current ? "bg-primary" : "bg-muted-foreground",
                )}
              />
            ))}
          </div>
        )}
        <Slider
          aria-label={ariaLabel}
          aria-valuetext={valueText}
          min={0}
          max={max}
          step={1}
          value={[current]}
          disabled={count < 2}
          onValueChange={([next]) => onValueChange(next)}
        />
      </div>
      <div
        aria-hidden
        className="flex items-center justify-between text-meta text-muted-foreground"
      >
        <span>{oldestLabel}</span>
        <span>{newestLabel}</span>
      </div>
    </div>
  );
}
