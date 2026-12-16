import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Slot } from "radix-ui";

// Buttons follow DESIGN.md:
// - 40px high, 8px radius, 14px medium label (Play 48px, setup CTA 44px)
// - primary = accent fill + on-accent; secondary = surface + control-border
// - danger = danger text + danger border; never scale on press.
const buttonVariants = cva(
  [
    "btn inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md",
    "text-body font-medium whitespace-nowrap select-none",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "btn-primary",
        primary: "btn-primary",
        tonal: "btn-tonal",
        secondary: "btn-secondary",
        outline: "btn-secondary",
        destructive: "btn-danger",
        danger: "btn-danger",
        ghost: "btn-ghost",
        link: "btn-link",
      },
      size: {
        default: "h-10 px-3",
        // Setup CTAs (44px).
        cta: "h-11 px-6",
        // Play button (48px).
        lg: "h-12 px-6",
        xs: "h-10 px-3 text-secondary",
        sm: "h-10 px-3",
        icon: "size-10",
        // All icon buttons keep the 40px minimum target.
        "icon-xs": "size-10",
        "icon-sm": "size-10",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  title,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";
  // Native title tooltips are not used by the design system; icon buttons get
  // an accessible aria-label and are wrapped in a Tooltip by the caller.
  void title;

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
