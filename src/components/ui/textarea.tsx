import * as React from "react";
import { cn } from "cn";

// Multi-line input with the same surface, border and focus rules as Input.
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-20 w-full rounded-md border border-input bg-card px-3 py-2",
        "text-body text-foreground",
        "transition-state",
        "placeholder:text-muted-foreground",
        "selection:bg-primary/30 selection:text-foreground",
        "disabled:cursor-not-allowed disabled:pointer-events-none disabled:opacity-50",
        "aria-invalid:border-danger",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
