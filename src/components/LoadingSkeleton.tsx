import { cn } from "cn"

interface LoadingSkeletonProps {
  /** Card grid or list-row shapes. */
  variant?: "cards" | "rows"
  /** Number of placeholder items. */
  count?: number
  className?: string
}

/**
 * Loading placeholders for a card grid or a list of rows.
 * Only shown when a load is expected to take about a second or more.
 */
export function LoadingSkeleton({
  variant = "rows",
  count = 4,
  className,
}: LoadingSkeletonProps) {
  const items = Array.from({ length: count })

  if (variant === "cards") {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className={cn(
          "grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3",
          className
        )}
      >
        <span className="sr-only">Loading</span>
        {items.map((_, index) => (
          <div
            key={index}
            className="skeleton h-40 animate-pulse rounded-md border border-border bg-surface-container/60"
          />
        ))}
      </div>
    )
  }

  return (
    <div aria-busy="true" aria-live="polite" className={cn("flex flex-col gap-2", className)}>
      <span className="sr-only">Loading</span>
      {items.map((_, index) => (
        <div
          key={index}
          className="skeleton h-14 animate-pulse rounded-md border border-border bg-surface-container/60"
        />
      ))}
    </div>
  )
}
