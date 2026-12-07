import * as React from "react"
import { cn } from "cn"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { DialogOverlay, DialogPortal } from "@/components/ui/dialog"

interface SlideOverProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Panel heading. */
  title: string
  /** Optional supporting line under the heading. */
  description?: string
  /** Panel body; it scrolls when the content is taller than the window. */
  children: React.ReactNode
  /** Optional action row pinned to the bottom. */
  footer?: React.ReactNode
  className?: string
}

/**
 * Right-side 420px panel built on the dialog primitives. It uses the same
 * glass surface, outline border and scrim as Dialog.
 */
export function SlideOver({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: SlideOverProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          data-slot="slide-over-content"
          className={cn(
            "glass glass-panel fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-[420px] flex-col",
            "border-l border-border p-6 shadow-xl outline-none dark:shadow-2xl",
            // Enter 24px from the right, leave with opacity only.
            "motion-surface",
            "data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-right-6",
            className
          )}
        >
          <div className="flex flex-col gap-1 pr-10">
            <DialogPrimitive.Title className="text-[18px] font-bold leading-6 text-foreground">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="text-[13px] leading-[18px] text-muted-foreground">
                {description}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">
                {title}
              </DialogPrimitive.Description>
            )}
          </div>

          <DialogPrimitive.Close
            title="Close"
            className={cn(
              "absolute top-4 right-4 inline-flex size-8 items-center justify-center rounded-sm",
              "text-muted-foreground transition-state",
              "hover:bg-surface-container-high hover:text-foreground",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
            )}
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>

          <div className="mt-4 flex-1 overflow-y-auto">{children}</div>

          {footer && (
            <div className="mt-4 flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  )
}
