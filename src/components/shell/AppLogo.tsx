// The launcher logo mark and its name. Both the title bar, About page, and
// empty state reuse `src/assets/logo.svg` from here.

import { cn } from "cn";

import logoUrl from "@/assets/logo.svg";
import { APP_NAME } from "@/lib/constants";

interface AppLogoMarkProps {
  /** Pixel size of the square mark. */
  size?: number;
  className?: string;
}

/** Standalone logo mark sourced from src/assets/logo.svg. */
export function AppLogoMark({ size = 20, className }: AppLogoMarkProps) {
  return (
    <img
      src={logoUrl}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn("shrink-0 rounded-[4px] select-none", className)}
    />
  );
}

interface AppLogoProps {
  /** Extra classes for the wrapper (for example spacing). */
  className?: string;
}

/** Shows the logo mark followed by the app name. */
export function AppLogo({ className }: AppLogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <AppLogoMark size={20} />
      <span className="truncate text-[15px] font-bold tracking-tight text-foreground">
        {APP_NAME}
      </span>
    </div>
  );
}
