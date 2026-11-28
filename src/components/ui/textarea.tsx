import * as React from "react"
import { cn } from "cn"

// Multi-line input with the same border, surface and focus rules as Input.
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-20 w-full rounded-md border border-control-border bg-surface-variant px-3 py-2",
        "text-[13px] leading-[18px] text-foreground shadow-none",
        "transition-state outline-none",
        "placeholder:text-muted-foreground",
        "selection:bg-selected selection:text-foreground",
        "disabled:cursor-not-allowed disabled:pointer-events-none disabled:opacity-50",
        "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring",
        "aria-invalid:border-destructive-text aria-invalid:ring-2 aria-invalid:ring-destructive-text/30",
        "dark:bg-surface-container",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
