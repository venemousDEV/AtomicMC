import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

interface EmptyStateAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Optional icon shown before the label. */
  icon?: ReactNode;
  variant?: "default" | "secondary";
}

interface EmptyStateProps {
  /** Optional mark shown above the title (for example the app logo). */
  icon?: ReactNode;
  /** Short, direct heading. */
  title: string;
  /** One short line explaining what to do next. */
  description?: string;
  /** The single primary action. */
  action: EmptyStateAction;
  /** Optional quieter alternative. */
  secondaryAction?: EmptyStateAction;
  className?: string;
}

/**
 * Empty state with one clear action and no illustration (DESIGN.md).
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 rounded-lg px-6 py-12 text-center",
        className,
      )}
    >
      {icon}
      <div className="flex flex-col gap-1">
        <p className="text-body font-medium text-foreground">{title}</p>
        {description && (
          <p className="max-w-md text-secondary text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          size="sm"
          variant={action.variant ?? "default"}
          onClick={action.onClick}
          disabled={action.disabled}
        >
          {action.icon}
          {action.label}
        </Button>
        {secondaryAction && (
          <Button
            size="sm"
            variant="secondary"
            onClick={secondaryAction.onClick}
            disabled={secondaryAction.disabled}
          >
            {secondaryAction.icon}
            {secondaryAction.label}
          </Button>
        )}
      </div>
    </div>
  );
}
