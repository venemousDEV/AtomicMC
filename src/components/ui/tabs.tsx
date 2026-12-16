import * as React from "react";
import { cn } from "cn";
import { Tabs as TabsPrimitive } from "radix-ui";

import {
  INDICATOR_BASE_WIDTH,
  useSlidingIndicator,
} from "@/hooks/useSlidingIndicator";

function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  );
}

// The track is a segmented-control surface with a control-border edge and one
// sliding indicator behind the active tab.
function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  const { containerRef, measure } = useSlidingIndicator<HTMLDivElement>(
    '[data-state="active"]',
    [],
  );

  return (
    <TabsPrimitive.List
      ref={containerRef as React.Ref<HTMLDivElement>}
      data-slot="tabs-list"
      className={cn(
        "relative inline-flex flex-wrap items-center gap-1 rounded-md border border-input bg-card p-1",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className="segmented-thumb pointer-events-none absolute top-1 bottom-1 left-0 rounded-sm bg-muted"
        style={{
          width: `${INDICATOR_BASE_WIDTH}px`,
          transform: `translateX(${measure.left}px) scaleX(${measure.width / INDICATOR_BASE_WIDTH})`,
          transformOrigin: "left center",
          opacity: measure.ready ? 1 : 0,
        }}
      />
    </TabsPrimitive.List>
  );
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "relative z-10 inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-sm px-3",
        "text-secondary whitespace-nowrap transition-state active:duration-100",
        "text-muted-foreground font-normal hover:text-foreground",
        "data-[state=active]:font-medium data-[state=active]:text-foreground",
        "disabled:pointer-events-none disabled:opacity-50",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
