import { cn } from "cn";

/** Statuses that use the neutral/status styling. */
export type StatusBadgeStatus = "active" | "running" | "inactive" | "error";

const STATUS_LABELS: Record<StatusBadgeStatus, string> = {
  active: "Active",
  running: "Running",
  inactive: "Inactive",
  error: "Error",
};

interface StatusBadgeProps {
  status: StatusBadgeStatus;
  /** Overrides the default text for the status. */
  label?: string;
  className?: string;
}

/**
 * Status tag with a dot so state is never shown by color alone. The running
 * dot pulses gently while the game is alive.
 */
export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const isActive = status === "active" || status === "running";
  const isRunning = status === "running";
  const isError = status === "error";

  return (
    <span
      role="status"
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5",
        "text-meta font-medium whitespace-nowrap",
        isActive && "bg-muted text-primary",
        status === "inactive" && "bg-muted text-muted-foreground",
        isError && "border border-danger text-danger",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-2 shrink-0 rounded-full",
          isActive && "bg-primary",
          isRunning && "status-dot-live",
          status === "inactive" && "bg-muted-foreground",
          isError && "bg-danger",
        )}
      />
      {label ?? STATUS_LABELS[status]}
    </span>
  );
}
