import * as React from "react";
import { cn } from "cn";

interface ProgressProps extends React.ComponentProps<"div"> {
  /** Current value. Omit (or use `indeterminate`) for the moving segment. */
  value?: number | null;
  max?: number;
  /** Shows the moving indeterminate segment instead of a fill. */
  indeterminate?: boolean;
}

// 8px progress bar: accent fill animated with scaleX from the left (300ms).
function Progress({
  className,
  value,
  max = 100,
  indeterminate = false,
  ...props
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const hasValue = typeof value === "number" && Number.isFinite(value);
  const clamped = hasValue ? Math.min(Math.max(value, 0), safeMax) : 0;
  const percentage = hasValue ? (clamped / safeMax) * 100 : 0;
  const moving = indeterminate || !hasValue;

  return (
    <div
      data-slot="progress"
      role="progressbar"
      aria-valuemin={moving ? undefined : 0}
      aria-valuemax={moving ? undefined : safeMax}
      aria-valuenow={moving ? undefined : clamped}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-muted",
        className,
      )}
      {...props}
    >
      {moving ? (
        <div className="progress-indeterminate absolute inset-y-0 left-0 w-2/5 rounded-full bg-primary" />
      ) : (
        <div
          data-slot="progress-indicator"
          className="progress-fill h-full w-full rounded-full bg-primary"
          style={{ transform: `scaleX(${percentage / 100})` }}
        />
      )}
    </div>
  );
}

export { Progress };
