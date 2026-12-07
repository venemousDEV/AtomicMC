import * as React from "react"
import { cn } from "cn"
import { Switch as SwitchPrimitive } from "radix-ui"

// Toggle switch: the off track keeps the control-border token. In dark mode
// the checked thumb uses the dark surface color so it stays visible against
// the cyan indicator fill.
function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer inline-flex h-5 w-9 shrink-0 items-center rounded-full",
        "border border-control-border bg-surface-container p-0.5 shadow-none",
        // Invisible 32px-tall hit area around the small track.
        "relative after:absolute after:-inset-1.5 after:content-['']",
        "transition-state outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "data-[state=checked]:border-indicator data-[state=checked]:bg-indicator",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block size-4 rounded-full bg-muted-foreground shadow-sm",
          "transition-state",
          "data-[state=checked]:translate-x-4 data-[state=checked]:bg-background",
          "data-[state=unchecked]:translate-x-0"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
