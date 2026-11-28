import * as React from "react"
import { ArrowLeft } from "lucide-react"
import { Link } from "react-router"
import { cn } from "cn"

import { Button } from "@/components/ui/button"

interface PageHeaderProps {
  /** Page title, rendered as the single h1 on the page. */
  title: string
  /** Optional supporting line. Keep it short. */
  subtitle?: string
  /** Buttons or other controls, aligned to the right. */
  actions?: React.ReactNode
  /** Router destination for an optional back arrow. */
  backTo?: string
  /** Optional back action. When set, it is used instead of the router link. */
  onBack?: () => void
  /** Accessible label for the back arrow. */
  backLabel?: string
  /** Uses the smaller heading used by focused task pages. */
  compact?: boolean
  className?: string
}

/**
 * Standard page heading with an optional subtitle and a right-hand actions area.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  backTo,
  onBack,
  backLabel = "Back",
  compact = false,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 pb-6",
        className
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {(backTo || onBack) && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onBack}
            aria-label={backLabel}
            title={backLabel}
            asChild={onBack === undefined}
          >
            {onBack === undefined ? (
              <Link to={backTo!} aria-label={backLabel} title={backLabel}>
                <ArrowLeft strokeWidth={1.75} />
              </Link>
            ) : (
              <ArrowLeft strokeWidth={1.75} />
            )}
          </Button>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <h1
            className={cn(
              "font-bold text-foreground",
              compact
                ? "text-[18px] leading-6 tracking-normal"
                : "text-[24px] leading-8 tracking-[-0.2px]"
            )}
          >
            {title}
          </h1>
          {subtitle && (
            <p className="text-[13px] leading-[18px] text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
