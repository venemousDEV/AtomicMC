// One label/help/control row shared by the instance settings sections. The
// wording follows the settings mockup: plain labels, short help lines and the
// control aligned to the right on wide layouts, stacked on narrow ones.

import type { ReactNode } from "react";
import { cn } from "cn";

interface SettingsRowProps {
  /** Field label. */
  label: string;
  /** Short help text below the label. */
  help?: string;
  /** Validation message shown below the label. */
  error?: string;
  /** DOM id for the validation message, so the control can describe it. */
  errorId?: string;
  /** Connects the label to a form control, when there is one. */
  htmlFor?: string;
  /** Marks the field as required with an asterisk. */
  required?: boolean;
  /** Puts the control below the label at every width (sliders, lists). */
  wide?: boolean;
  children: ReactNode;
  className?: string;
}

/** A settings row with a label, optional help/error text and one control. */
export function SettingsRow({
  label,
  help,
  error,
  errorId,
  htmlFor,
  required = false,
  wide = false,
  children,
  className,
}: SettingsRowProps) {
  const labelContent = (
    <>
      {label}
      {required && (
        <>
          <span aria-hidden className="text-danger"> *</span>
          <span className="sr-only"> (required)</span>
        </>
      )}
    </>
  );

  return (
    <div
      className={cn(
        "settings-row border-t border-border py-4 first:border-t-0 first:pt-0",
        className,
      )}
      data-wide={wide ? "true" : undefined}
    >
      <div className="settings-row-label">
        {htmlFor === undefined ? (
          <p className="text-body font-medium text-foreground">{labelContent}</p>
        ) : (
          <label
            htmlFor={htmlFor}
            className="block text-body font-medium text-foreground"
          >
            {labelContent}
          </label>
        )}
        {help !== undefined && (
          <p className="mt-0.5 text-meta text-muted-foreground">{help}</p>
        )}
        {error !== undefined && (
          <p id={errorId} role="alert" className="mt-1 text-meta text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="settings-row-control">{children}</div>
    </div>
  );
}
