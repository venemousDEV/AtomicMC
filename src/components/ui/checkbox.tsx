import * as React from "react";
import { cn } from "cn";
import { MinusIcon } from "lucide-react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";

// 20px visual box inside a full 40x40 hit target. The box fills in 100ms and
// the check mark draws with stroke-dashoffset in 150ms.
function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "group peer relative inline-flex size-10 shrink-0 items-center justify-center rounded-md",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-5 items-center justify-center rounded-sm border-[1.5px] border-input bg-card text-primary-foreground",
          "transition-[background-color,border-color] duration-100 ease-out",
          "group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary",
          "group-data-[state=indeterminate]:border-primary group-data-[state=indeterminate]:bg-primary",
        )}
      >
        <svg
          viewBox="0 0 16 16"
          className="size-4 group-data-[state=indeterminate]:hidden"
          fill="none"
          aria-hidden
        >
          <path
            d="M3.5 8.5l3 3 6-6"
            className="checkbox-check"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <MinusIcon
          className="hidden size-3.5 group-data-[state=indeterminate]:block"
          strokeWidth={2}
          aria-hidden
        />
      </span>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
