// Custom window title bar. The native title bar is turned off in
// `tauri.conf.json` (decorations: false), so this 40px strip is the window
// frame: the empty area drags the window, the buttons control the window.
//
// Tauri's own drag-region script also maximizes/restores the window when a
// drag region is double-clicked, so no extra double-click handler is needed.

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { cn } from "cn";

import { AppLogo } from "@/components/shell/AppLogo";
import { ShellTip } from "@/components/shell/ShellTip";
import { useI18n } from "@/i18n";

/** Runs a window command, logging failures instead of breaking the UI. */
function runWindowCommand(command: () => Promise<void>) {
  // `npm run dev` opens the app in a normal browser, where Tauri is missing.
  if (!isTauri()) return;
  command().catch((error: unknown) => console.error("Window command failed", error));
}

/** The app's custom title bar. */
export function TitleBar() {
  const { t } = useI18n();
  const [maximized, setMaximized] = useState(false);

  // Read the maximized state once, then again after every resize so the
  // maximize button can switch between "Maximize" and "Restore".
  useEffect(() => {
    if (!isTauri()) return;

    const appWindow = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | undefined;

    const refresh = () => {
      appWindow
        .isMaximized()
        .then((value) => {
          if (!disposed) setMaximized(value);
        })
        .catch((error: unknown) => console.error("Could not read the window state", error));
    };

    refresh();
    appWindow
      .onResized(refresh)
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((error: unknown) => console.error("Could not watch the window size", error));

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  return (
    // "deep" makes the whole strip draggable. Tauri still ignores clicks on
    // buttons and links, so the window controls below keep working.
    <header
      data-tauri-drag-region="deep"
      className="relative z-30 flex h-10 shrink-0 select-none items-center border-b border-sidebar-border bg-sidebar pl-4 text-sidebar-foreground"
    >
      <div data-tauri-drag-region="deep" className="pointer-events-none">
        <AppLogo />
      </div>

      {/* Empty area: drag here to move the window, double-click to maximize. */}
      <div data-tauri-drag-region className="h-full min-w-0 flex-1" />

      {/* Window controls must not start a drag. */}
      <div data-tauri-drag-region="false" className="flex h-full items-center">
        <WindowControlButton
          label={t("titlebar.minimize")}
          onClick={() => runWindowCommand(() => getCurrentWindow().minimize())}
        >
          <Minus className="size-4" aria-hidden />
        </WindowControlButton>

        <WindowControlButton
          label={maximized ? t("titlebar.restore") : t("titlebar.maximize")}
          onClick={() => runWindowCommand(() => getCurrentWindow().toggleMaximize())}
        >
          {maximized ? (
            <Copy className="size-4" aria-hidden />
          ) : (
            <Square className="size-3.5" aria-hidden />
          )}
        </WindowControlButton>

        <WindowControlButton
          label={t("titlebar.close")}
          destructive
          onClick={() => runWindowCommand(() => getCurrentWindow().close())}
        >
          <X className="size-4" aria-hidden />
        </WindowControlButton>
      </div>
    </header>
  );
}

interface WindowControlButtonProps {
  /** Accessible name, also shown as the tooltip. */
  label: string;
  onClick: () => void;
  /** Close button: danger text on hover. */
  destructive?: boolean;
  children: ReactNode;
}

/** One 44px-wide title-bar button (minimize, maximize/restore, close). */
function WindowControlButton({
  label,
  onClick,
  destructive = false,
  children,
}: WindowControlButtonProps) {
  return (
    <ShellTip label={label} side="bottom" className="h-full">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className={cn(
          "inline-flex h-10 w-11 items-center justify-center text-muted-foreground",
          "transition-state active:duration-100",
          "hover:bg-muted hover:text-foreground",
          destructive && "hover:text-danger",
        )}
      >
        {children}
      </button>
    </ShellTip>
  );
}
