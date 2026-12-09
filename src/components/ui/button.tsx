import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// Button styles follow DESIGN.md section 6: 12px radius, bold label text,
// a 2px focus ring, and a 90% opacity hover on solid fills.
const buttonVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md",
    "text-[13px] font-bold leading-[18px] whitespace-nowrap",
    "outline-none transition-state",
    "active:scale-[0.98] disabled:active:scale-100",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
    "aria-invalid:border-destructive-text aria-invalid:ring-2 aria-invalid:ring-destructive-text/30",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ].join(" "),
  {
    variants: {
      variant: {
        // Primary: solid brand fill with white text (at most one per page).
        default: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90",
        // Tonal: subtle cyan/ice fill at rest that fills to primary on hover.
        tonal:
          "bg-selected text-primary hover:bg-primary hover:text-primary-foreground dark:bg-link/15 dark:text-link dark:hover:bg-primary dark:hover:text-primary-foreground",
        // Secondary/outline: white/container surface with a hairline outline border.
        secondary:
          "border border-border bg-secondary text-secondary-foreground hover:bg-surface-container-high",
        outline:
          "border border-border bg-secondary text-secondary-foreground hover:bg-surface-container-high",
        // Destructive: red fill with white text in both themes.
        destructive:
          "bg-destructive text-white shadow-sm hover:bg-destructive/90 focus-visible:ring-destructive-text",
        ghost: "text-foreground hover:bg-surface-container-high hover:text-foreground dark:hover:bg-accent",
        link: "text-link underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        // All sizes keep a click target of at least 32x32px.
        xs: "h-8 gap-1 px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 text-xs has-[>svg]:px-2.5",
        lg: "h-10 px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-8 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  title,
  "aria-label": ariaLabel,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  // An icon-only button has no visible text, so its aria-label doubles as the
  // native tooltip. A title passed by the caller always wins.
  const tooltip = title ?? (size?.startsWith("icon") ? ariaLabel : undefined)

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      title={tooltip}
      aria-label={ariaLabel}
      {...props}
    />
  )
}

export { Button, buttonVariants }
