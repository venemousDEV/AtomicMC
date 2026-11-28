import * as React from "react"
import { cn } from "cn"

// Text inputs use the control-border token so their edge stays at 3:1 contrast.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 w-full min-w-0 rounded-md border border-control-border bg-surface-variant px-3 py-1",
        "text-[13px] leading-[18px] text-foreground shadow-none",
        "transition-state outline-none",
        "placeholder:text-muted-foreground",
        "selection:bg-selected selection:text-foreground",
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-[13px] file:font-bold file:text-foreground",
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

export { Input }
