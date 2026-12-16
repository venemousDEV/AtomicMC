import * as React from "react";
import { cn } from "cn";

interface SettingsSectionProps {
  /** Section heading. */
  title: string;
  /** Optional supporting line. */
  description?: string;
  /** Optional controls aligned to the right of the heading. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}

/**
 * A titled card that groups related settings fields.
 */
export function SettingsSection({
  title,
  description,
  actions,
  children,
  className,
  id,
}: SettingsSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={cn(
        "rounded-lg border border-border bg-card p-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 pb-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2
            id={id ? `${id}-title` : undefined}
            className="text-title font-medium text-foreground"
          >
            {title}
          </h2>
          {description && (
            <p className="text-secondary text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}
