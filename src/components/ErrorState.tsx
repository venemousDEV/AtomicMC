import { RotateCw } from "lucide-react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"

interface ErrorStateProps {
  /** Human-readable explanation. Never blames the user. */
  message: string
  /** Retries the failed action. */
  onRetry: () => void
  retryLabel?: string
  /** Optional second action, used for actions such as "Back to instances". */
  secondaryAction?: {
    label: string
    onClick: () => void
  }
  className?: string
}

/**
 * Error state with a destructive-text message and a Retry action.
 */
export function ErrorState({
  message,
  onRetry,
  retryLabel = "Retry",
  secondaryAction,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-md border border-border px-6 py-8 text-center",
        className
      )}
    >
      <p className="max-w-md text-[13px] leading-[18px] text-destructive-text">{message}</p>
      <Button size="sm" variant="secondary" onClick={onRetry}>
        <RotateCw />
        {retryLabel}
      </Button>
      {secondaryAction && (
        <Button size="sm" variant="ghost" onClick={secondaryAction.onClick}>
          {secondaryAction.label}
        </Button>
      )}
    </div>
  )
}
