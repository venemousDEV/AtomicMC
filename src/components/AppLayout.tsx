// App shell: a fixed left sidebar (icons + labels) and the active page
// rendered in the content area. Navigation uses react-router. The bottom of
// the sidebar shows the default account and the light/dark theme switch.

import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router";
import { Boxes, Info, Moon, Settings, Sun, Users, UserRound } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  ACCOUNTS_CHANGED_EVENT,
  listAccounts,
  type Account,
} from "@/lib/accounts";
import { APP_NAME } from "@/lib/constants";
import { applyAppearance, getStoredAppearance, type Theme } from "@/lib/theme";
import { useI18n, type MessageKey } from "@/i18n";

// One entry per page shown in the sidebar; add new pages here.
const NAV_ITEMS: ReadonlyArray<{ to: string; labelKey: MessageKey; Icon: typeof Boxes }> = [
  { to: "/", labelKey: "nav.instances", Icon: Boxes },
  { to: "/accounts", labelKey: "nav.accounts", Icon: Users },
  { to: "/settings", labelKey: "nav.settings", Icon: Settings },
  { to: "/about", labelKey: "nav.about", Icon: Info },
];

/** Shell layout every page renders inside. */
export default function AppLayout() {
  // Theme lives here because the sidebar holds the switch; the choice is
  // stored by `applyAppearance` so it survives restarts.
  const [theme, setTheme] = useState<Theme>(() => getStoredAppearance().theme);
  const [defaultAccount, setDefaultAccount] = useState<Account | null>(null);

  // Load the default account, and reload it whenever the accounts page
  // changes anything (see `notifyAccountsChanged`).
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const view = await listAccounts();
        if (cancelled) return;
        setDefaultAccount(view.accounts.find((a) => a.uuid === view.defaultUuid) ?? null);
      } catch {
        // The sidebar is decorative; a failed read just shows "No account".
        if (!cancelled) setDefaultAccount(null);
      }
    };
    void refresh();
    window.addEventListener(ACCOUNTS_CHANGED_EVENT, refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(ACCOUNTS_CHANGED_EVENT, refresh);
    };
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    // `applyAppearance` persists the theme and keeps the stored accent color.
    applyAppearance({ theme: next, accent: getStoredAppearance().accent });
    setTheme(next);
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar defaultAccount={defaultAccount} theme={theme} onToggleTheme={toggleTheme} />
      <main className="flex-1 overflow-auto p-8">
        <Outlet />
      </main>
    </div>
  );
}

interface SidebarProps {
  /** Account shown at the bottom; null when none is selected. */
  defaultAccount: Account | null;
  theme: Theme;
  onToggleTheme: () => void;
}

/** Fixed left column: app name at the top, navigation below, account at the bottom. */
function Sidebar({ defaultAccount, theme, onToggleTheme }: SidebarProps) {
  const { t } = useI18n();
  return (
    <aside className="flex w-56 flex-col gap-1 border-r p-3">
      <div className="flex items-center gap-2 px-3 pt-2 pb-5 text-sm font-semibold tracking-wide">
        <Boxes className="size-4" />
        {APP_NAME}
      </div>

      {NAV_ITEMS.map(({ to, labelKey, Icon }) => (
        <NavLink
          key={to}
          to={to}
          // `NavLink` knows the current URL; react-router passes `isActive`
          // so the active entry can be highlighted.
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              isActive
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )
          }
        >
          <Icon className="size-4" />
          {t(labelKey)}
        </NavLink>
      ))}

      {/* Pushed to the bottom by `mt-auto`. */}
      <div className="mt-auto flex flex-col gap-1 border-t pt-3">
        <div className="flex items-center gap-2 px-2 py-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
            {defaultAccount ? (
              <span className="font-semibold text-xs">
                {defaultAccount.username.slice(0, 2).toUpperCase()}
              </span>
            ) : (
              <UserRound className="size-4 text-muted-foreground" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-sm">
              {defaultAccount?.username ?? t("sidebar.noAccount")}
            </p>
            <p className="truncate text-muted-foreground text-xs">
              {defaultAccount ? t("sidebar.defaultAccount") : t("sidebar.addOneInAccounts")}
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="justify-start text-muted-foreground"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? t("sidebar.switchToLight") : t("sidebar.switchToDark")}
        >
          {theme === "dark" ? <Sun /> : <Moon />}
          {theme === "dark" ? t("sidebar.switchToLight") : t("sidebar.switchToDark")}
        </Button>
      </div>
    </aside>
  );
}
