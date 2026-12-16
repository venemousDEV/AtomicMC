// Fixed left sidebar: solid sidebar surface, the four main pages, and the
// default account at the bottom. The title bar owns the logo and app name, so
// the sidebar starts directly with navigation.
//
// The active item is marked by one sliding highlight behind the links. It moves
// with translateY over 200ms; the text and icons themselves never move.

import { Boxes, Info, Settings, Users } from "lucide-react";
import { Link, useLocation } from "react-router";
import { cn } from "cn";

import { AccountAvatar } from "@/components/shell/AccountAvatar";
import { ShellTip } from "@/components/shell/ShellTip";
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

/** Row height (40px) plus the 4px gap between rows. */
const ROW_STEP = 44;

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

/** The app's left navigation column (176px, 56px icons-only when narrow). */
export function Sidebar({ defaultAccount }: SidebarProps) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const activeIndex = NAV_ITEMS.findIndex(({ to }) => isNavSelected(to, pathname));

  const accountName = defaultAccount?.username ?? t("sidebar.noAccount");
  const accountSubtitle = defaultAccount
    ? t("sidebar.defaultAccount")
    : t("sidebar.addOneInAccounts");

  return (
    <aside className="app-sidebar">
      <nav aria-label={t("sidebar.navigation")} className="sidebar-section relative">
        {activeIndex >= 0 ? (
          <span
            aria-hidden
            className="sidebar-highlight"
            style={{ transform: `translateY(${activeIndex * ROW_STEP}px)` }}
          />
        ) : null}

        {NAV_ITEMS.map(({ to, labelKey, Icon }) => {
          const label = t(labelKey);
          const selected = isNavSelected(to, pathname);
          return (
            <ShellTip
              key={to}
              label={label}
              side="right"
              className="sidebar-item-tip w-full"
            >
              <Link
                to={to}
                aria-current={selected ? "page" : undefined}
                aria-label={label}
                className="sidebar-item w-full"
              >
                <Icon className="sidebar-item-icon" strokeWidth={1.75} aria-hidden />
                <span className="sidebar-label">{label}</span>
              </Link>
            </ShellTip>
          );
        })}
      </nav>

      {/* Pushed to the bottom by `mt-auto`. */}
      <div className="mt-auto flex flex-col border-t border-sidebar-border pt-3">
        <ShellTip
          label={accountName}
          side="right"
          className="sidebar-item-tip w-full"
        >
          <Link
            to="/accounts"
            aria-label={accountName}
            className={cn(
              "flex min-h-10 w-full items-center gap-3 rounded-md px-2 py-2 outline-none",
              "transition-state hover:bg-sidebar-hover active:bg-sidebar-selected",
              "max-[935px]:justify-center max-[935px]:px-0",
            )}
          >
            <AccountAvatar username={defaultAccount?.username ?? null} />
            <span className="sidebar-label min-w-0 flex-1">
              <span className="block truncate text-secondary font-medium text-sidebar-foreground">
                {accountName}
              </span>
              <span className="block truncate text-meta text-sidebar-muted">
                {accountSubtitle}
              </span>
            </span>
          </Link>
        </ShellTip>
      </div>
    </aside>
  );
}
