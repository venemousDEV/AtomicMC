import * as React from "react"
import { cn } from "cn"
import { Progress as ProgressPrimitive } from "radix-ui"

// Progress: an 8px pill track in surface-container with the indicator fill.
function Progress({
  className,
  value,
  max = 100,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  const safeMax = max > 0 ? max : 100
  const clamped = Math.min(Math.max(value ?? 0, 0), safeMax)
  const percentage = (clamped / safeMax) * 100

  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={clamped}
      max={safeMax}
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-surface-container",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        // The fill grows with scaleX (left edge stays put), never with width.
        className="progress-fill h-full w-full flex-1 rounded-full bg-indicator"
        style={{ transform: `scaleX(${percentage / 100})` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
