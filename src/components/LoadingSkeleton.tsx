import { useEffect, useState } from "react";
import { cn } from "cn";

interface LoadingSkeletonProps {
  /** Card grid or list-row shapes. */
  variant?: "cards" | "rows"
  /** Number of placeholder items. */
  count?: number;
  className?: string;
  /** Accessible label announced while loading. */
  label?: string;
}

/**
 * Loading placeholders for a card grid or a table/list of rows.
 * The skeleton only appears after 100ms so quick loads never flash.
 * Use `useDelayedLoading` in the page to enforce the 300ms minimum duration.
 */
export function LoadingSkeleton({
  variant = "rows",
  count = 4,
  className,
  label = "Loading",
}: LoadingSkeletonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 100);
    return () => window.clearTimeout(timer);
  }, []);

  const items = Array.from({ length: count });

  if (variant === "cards") {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className={cn(
          "grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4",
          className,
        )}
      >
        <span className="sr-only">{label}</span>
        {visible &&
          items.map((_, index) => (
            <div
              key={index}
              className="skeleton h-40 rounded-lg border border-border bg-card"
            />
          ))}
      </div>
    );
  }

  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className={cn(
        "data-table-frame flex flex-col divide-y divide-border",
        className,
      )}
    >
      <span className="sr-only">{label}</span>
      {visible &&
        items.map((_, index) => (
          <div
            key={index}
            className="skeleton flex min-h-16 items-center gap-4 px-4 py-3"
          >
            <div className="size-9 shrink-0 rounded-md bg-muted" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="h-3 w-2/5 rounded-sm bg-muted" />
              <div className="h-2.5 w-1/4 rounded-sm bg-muted" />
            </div>
          </div>
        ))}
    </div>
  );
}
