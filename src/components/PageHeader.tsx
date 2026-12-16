import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface PageHeaderProps {
  /** Page title, rendered as the single h1 on the page. */
  title: string;
  /** Optional supporting line. Keep it short. */
  subtitle?: string;
  /** Buttons or other controls, aligned to the right. */
  actions?: React.ReactNode;
  /** Router destination for an optional back arrow. */
  backTo?: string;
  /** Optional back action. When set, it is used instead of the router link. */
  onBack?: () => void;
  /** Accessible label for the back arrow. */
  backLabel?: string;
  /** Uses the smaller heading used by focused task pages. */
  compact?: boolean;
  /** Keeps the subtitle on one line so actions wrap below when space is tight. */
  nowrapSubtitle?: boolean;
  className?: string;
}

/**
 * Standard page heading with an optional back arrow, subtitle and a
 * right-hand actions area.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  backTo,
  onBack,
  backLabel = "Back",
  compact = false,
  nowrapSubtitle = false,
  className,
}: PageHeaderProps) {
  const showBack = Boolean(backTo || onBack);
  const backIcon = <ArrowLeft strokeWidth={1.75} aria-hidden />;

  return (
    <header
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 pb-6",
        className,
      )}
    >
      <div
        className={cn(
          "flex min-w-0 items-center gap-3",
          nowrapSubtitle ? "shrink-0" : "flex-1",
        )}
      >
        {showBack && (
          <Tooltip>
            <TooltipTrigger asChild>
              {onBack === undefined ? (
                <Button
                  variant="ghost"
                  size="icon"
                  asChild
                  aria-label={backLabel}
                >
                  <Link to={backTo!}>{backIcon}</Link>
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onBack}
                  aria-label={backLabel}
                >
                  {backIcon}
                </Button>
              )}
            </TooltipTrigger>
            <TooltipContent side="bottom">{backLabel}</TooltipContent>
          </Tooltip>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h1
            className={cn(
              "font-medium text-foreground",
              compact ? "text-title" : "text-page-title",
            )}
          >
            {title}
          </h1>
          {subtitle && (
            <p
              className={cn(
                "text-secondary text-muted-foreground",
                nowrapSubtitle && "whitespace-nowrap",
              )}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}
