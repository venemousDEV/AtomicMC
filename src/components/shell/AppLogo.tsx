// The launcher logo mark and its wordmark. The title bar, About page and empty
// states reuse these pieces.

import { cn } from "cn";

import logoUrl from "@/assets/atomicmc.png";
import { APP_NAME } from "@/lib/constants";

interface AppLogoMarkProps {
  /** Pixel size of the mark. */
  size?: number;
  className?: string;
}

/**
 * The AtomicMC mark: the app icon (atomicmc.png) drawn as a mask in the accent
 * color, so the same shape stays visible on light and dark themes.
 */
export function AppLogoMark({ size = 20, className }: AppLogoMarkProps) {
  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 bg-primary", className)}
      style={{
        width: size,
        height: size,
        maskImage: `url(${logoUrl})`,
        WebkitMaskImage: `url(${logoUrl})`,
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
        maskSize: "contain",
        WebkitMaskSize: "contain",
      }}
    />
  );
}

interface AppLogoProps {
  /** Extra classes for the wrapper (for example spacing). */
  className?: string;
}

/** Shows the logo mark followed by the AtomicMC wordmark. */
export function AppLogo({ className }: AppLogoProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <AppLogoMark size={18} />
      <span className="truncate text-secondary font-medium text-sidebar-foreground">
        {APP_NAME}
      </span>
    </div>
  );
}
