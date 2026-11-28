import { cn } from "cn"

/** Statuses that use the palette's status styling. */
export type StatusBadgeStatus = "active" | "running" | "inactive" | "error"

const STATUS_LABELS: Record<StatusBadgeStatus, string> = {
  active: "Active",
  running: "Running",
  inactive: "Inactive",
  error: "Error",
}

interface StatusBadgeProps {
  status: StatusBadgeStatus
  /** Overrides the default text for the status. */
  label?: string
  className?: string
}

/**
 * Status pill: active and running use the ice-cyan status style from
 * DESIGN.md, with a dot so the state is never shown by color alone.
 */
export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const isActive = status === "active" || status === "running"
  const isError = status === "error"

  return (
    <span
      role="status"
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5",
        "text-[12px] font-bold leading-4 tracking-[0.2px] whitespace-nowrap",
        isActive && "bg-selected text-link dark:bg-link/15",
        status === "inactive" && "bg-muted text-muted-foreground",
        isError && "bg-destructive/15 text-destructive-text",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          isActive && "bg-link",
          status === "inactive" && "bg-muted-foreground",
          isError && "bg-destructive-text"
        )}
      />
      {label ?? STATUS_LABELS[status]}
    </span>
  )
}
