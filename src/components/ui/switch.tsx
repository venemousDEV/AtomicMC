import * as React from "react";
import { cn } from "cn";
import { Switch as SwitchPrimitive } from "radix-ui";

// 36x20 switch: off is a solid muted track, on is the accent. The 12px knob
// slides 16px with translateX over 150ms; the track color changes in 150ms.
function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "switch-track peer relative inline-flex h-5 w-9 shrink-0 items-center rounded-full",
        "bg-muted-foreground",
        // 40x40 minimum hit target around the small track.
        "after:absolute after:-inset-x-0.5 after:-inset-y-2.5 after:content-['']",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "data-[state=checked]:bg-primary",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "switch-knob pointer-events-none block size-3 rounded-full bg-background",
          "translate-x-1 data-[state=checked]:translate-x-[20px]",
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
