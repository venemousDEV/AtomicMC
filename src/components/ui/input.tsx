import * as React from "react";
import { cn } from "cn";

// Inputs: 40px high, surface fill, control-border, 8px radius, 14/20 text.
// The visible focus ring comes from the shared :focus-visible rule.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 w-full min-w-0 rounded-md border border-input bg-card px-3 py-2",
        "text-body text-foreground",
        "transition-state",
        "placeholder:text-muted-foreground",
        "selection:bg-primary/30 selection:text-foreground",
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-secondary file:font-medium file:text-foreground",
        "disabled:cursor-not-allowed disabled:pointer-events-none disabled:opacity-50",
        "aria-invalid:border-danger",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
