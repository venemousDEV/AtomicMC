import * as React from "react";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface SlideOverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Panel heading. */
  title: string;
  /** Optional supporting line under the heading. */
  description?: string;
  /** Panel body; it scrolls when the content is taller than the window. */
  children: React.ReactNode;
  /** Optional action row pinned to the bottom. */
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Right-side 420px slide-over panel built on the dialog primitives.
 * Solid surface, hairline border, control-border edge, opaque scrim.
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
            "motion-slide-over fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-[420px] flex-col",
            "border-l border-control-border bg-popover p-6 text-popover-foreground outline-none",
            className,
          )}
          // DESIGN.md: Escape closes the panel; clicking the scrim does not.
          onPointerDownOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="flex flex-col gap-1 pr-10">
            <DialogPrimitive.Title className="text-title font-medium text-foreground">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="text-secondary text-muted-foreground">
                {description}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">
                {title}
              </DialogPrimitive.Description>
            )}
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <DialogPrimitive.Close
                className={cn(
                  "btn btn-ghost absolute top-4 right-4 inline-flex size-10 items-center justify-center rounded-md",
                  "text-muted-foreground",
                  "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
                )}
              >
                <XIcon strokeWidth={1.75} aria-hidden />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            </TooltipTrigger>
            <TooltipContent side="bottom">Close</TooltipContent>
          </Tooltip>

          <div className="mt-4 min-h-0 flex-1 overflow-y-auto">{children}</div>

          {footer && (
            <div className="mt-4 flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-end">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}
