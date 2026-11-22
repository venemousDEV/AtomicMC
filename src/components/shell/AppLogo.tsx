// The launcher logo and its name. Both the title bar and the sidebar use it,
// so the app name is only defined once in `lib/constants.ts`.

import logoUrl from "@/assets/logo.svg";
import { cn } from "cn";

import { APP_NAME } from "@/lib/constants";

interface AppLogoProps {
  /** Extra classes for the wrapper (for example spacing). */
  className?: string;
}

/** Shows the logo mark followed by the app name. */
export function AppLogo({ className }: AppLogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <img src={logoUrl} alt="" className="size-5 shrink-0 rounded-[4px]" />
      <span className="truncate font-bold text-[15px] tracking-tight">{APP_NAME}</span>
    </div>
  );
}
