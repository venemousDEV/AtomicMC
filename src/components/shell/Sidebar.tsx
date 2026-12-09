// Fixed left sidebar: solid navy/slate surface with no blur, the four main
// pages, and the default account at the bottom. The title bar owns the logo
// and app name, so the sidebar starts directly with navigation.

import {
  Boxes,
  ChevronsUpDown,
  Info,
  Settings,
  Users,
} from "lucide-react";
import { Link, useLocation } from "react-router";
import { cn } from "cn";

import { AccountAvatar } from "@/components/shell/AccountAvatar";
import { useI18n, type MessageKey } from "@/i18n";
import type { Account } from "@/lib/accounts";

const NAV_ITEMS: ReadonlyArray<{
  to: string;
  labelKey: MessageKey;
  Icon: typeof Boxes;
}> = [
  { to: "/", labelKey: "nav.instances", Icon: Boxes },
  { to: "/accounts", labelKey: "nav.accounts", Icon: Users },
  { to: "/settings", labelKey: "nav.settings", Icon: Settings },
  { to: "/about", labelKey: "nav.about", Icon: Info },
];

interface SidebarProps {
  /** Account shown at the bottom; null when none is selected. */
  defaultAccount: Account | null;
}

/** Checks whether the current route belongs to a sidebar item. */
function isNavSelected(to: string, pathname: string): boolean {
  if (to === "/") {
    return pathname === "/" || pathname.startsWith("/instances/");
  }
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** The app's left navigation column (220px). */
export function Sidebar({ defaultAccount }: SidebarProps) {
  const { t } = useI18n();
  const { pathname } = useLocation();

  return (
    <aside className="flex w-[220px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground transition-state">
      <nav aria-label={t("sidebar.navigation")} className="flex flex-col gap-1">
        {NAV_ITEMS.map(({ to, labelKey, Icon }) => {
          const selected = isNavSelected(to, pathname);
          return (
            <Link
              key={to}
              to={to}
              aria-current={selected ? "page" : undefined}
              className={cn(
                "relative flex min-h-9 items-center gap-3 rounded-md px-3 py-2 text-[15px] leading-5 outline-none transition-state",
                "active:scale-[0.98]",
                "focus-visible:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-indicator",
                selected
                  ? "bg-sidebar-selected font-bold text-sidebar-foreground"
                  : "bg-transparent font-normal text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-foreground",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute top-1.5 bottom-1.5 left-0 w-[3px] origin-center rounded-[2px] bg-sidebar-indicator transition-state",
                  selected ? "scale-y-100 opacity-100" : "scale-y-50 opacity-0",
                )}
              />
              <Icon
                className="size-4 shrink-0 transition-state"
                strokeWidth={selected ? 2 : 1.65}
                fill={selected ? "currentColor" : "none"}
                fillOpacity={selected ? 0.32 : 0}
                aria-hidden
              />
              <span className="truncate">{t(labelKey)}</span>
            </Link>
          );
        })}
      </nav>

      {/* Pushed to the bottom by `mt-auto`. */}
      <div className="mt-auto flex flex-col gap-1 border-t border-sidebar-border pt-3">
        <Link
          to="/accounts"
          className={cn(
            "group flex items-center gap-2.5 rounded-md bg-transparent p-2 outline-none transition-state",
            "hover:bg-sidebar-hover active:scale-[0.98]",
            "focus-visible:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sidebar-indicator",
          )}
        >
          <AccountAvatar username={defaultAccount?.username ?? null} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-sidebar-foreground">
              {defaultAccount?.username ?? t("sidebar.noAccount")}
            </p>
            <p className="truncate text-[11px] leading-tight text-sidebar-muted">
              {defaultAccount ? t("sidebar.defaultAccount") : t("sidebar.addOneInAccounts")}
            </p>
          </div>
          <ChevronsUpDown
            className="size-3.5 shrink-0 text-sidebar-muted/75 transition-state group-hover:text-sidebar-foreground"
            aria-hidden
          />
        </Link>
      </div>
    </aside>
  );
}
