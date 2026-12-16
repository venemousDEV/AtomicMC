// The launcher logo mark and its wordmark. The title bar, About page and empty
// states reuse these pieces.

import { Atom } from "lucide-react";
import { cn } from "cn";

import { APP_NAME } from "@/lib/constants";

interface AppLogoMarkProps {
  /** Pixel size of the mark. */
  size?: number;
  className?: string;
}

/** The atomicmc mark: Lucide's Atom in the accent color. */
export function AppLogoMark({ size = 20, className }: AppLogoMarkProps) {
  return (
    <Atom
      size={size}
      strokeWidth={1.75}
      aria-hidden
      className={cn("shrink-0 text-primary", className)}
    />
  );
}

interface AppLogoProps {
  /** Extra classes for the wrapper (for example spacing). */
  className?: string;
}

/** Shows the logo mark followed by the lowercase wordmark. */
export function AppLogo({ className }: AppLogoProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <AppLogoMark size={18} />
      <span className="truncate text-secondary font-medium text-sidebar-foreground">
        {APP_NAME.toLowerCase()}
      </span>
    </div>
  );
}
