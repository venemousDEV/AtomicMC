import { useEffect, useState } from "react";
import { Check, Copy, RotateCw } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";

interface ErrorStateProps {
  /** Human-readable explanation. Never blames the user. */
  message: string;
  /** Retries the failed action. */
  onRetry: () => void;
  retryLabel?: string;
  /** Optional raw error details offered via "Copy error details". */
  details?: string;
  /** Optional second action, used for actions such as "Back to instances". */
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

/**
 * Error state in plain words with a Reload action, optional copy-details and
 * one secondary escape action.
 */
export function ErrorState({
  message,
  onRetry,
  retryLabel = "Reload",
  details,
  secondaryAction,
  className,
}: ErrorStateProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(details ? `${message}\n\n${details}` : message);
      setCopied(true);
    } catch {
      // Clipboard access can be blocked; leave the button as-is.
    }
  }

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card px-6 py-8 text-center",
        className,
      )}
    >
      <p className="max-w-md text-body text-foreground">{message}</p>
      {details && (
        <p className="max-w-md text-meta break-words text-muted-foreground">
          {details}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RotateCw aria-hidden />
          {retryLabel}
        </Button>
        {details && (
          <Button size="sm" variant="ghost" onClick={() => void handleCopy()}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? "Copied" : "Copy error details"}
          </Button>
        )}
        {secondaryAction && (
          <Button size="sm" variant="ghost" onClick={secondaryAction.onClick}>
            {secondaryAction.label}
          </Button>
        )}
      </div>
    </div>
  );
}
