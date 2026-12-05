// App shell: a custom title bar on top, then a fixed left sidebar and the
// active page. Only the page area scrolls; the title bar and sidebar stay put.
// Navigation uses react-router.

import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { cn } from "cn";

import { Sidebar } from "@/components/shell/Sidebar";
import { TitleBar } from "@/components/shell/TitleBar";
import { InstallProgressPanel } from "@/components/instances/InstallProgressPanel";
import { InstallProgressProvider } from "@/components/instances/InstallProgressProvider";
import {
  ACCOUNTS_CHANGED_EVENT,
  listAccounts,
  type Account,
} from "@/lib/accounts";
import {
  applyTheme,
  getStoredTheme,
  subscribeTheme,
  type Theme,
} from "@/lib/theme";

/** Shell layout every page renders inside. */
export default function AppLayout() {
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme());
  const [defaultAccount, setDefaultAccount] = useState<Account | null>(null);
  // The current route; used to fade the page content in on every change.
  const location = useLocation();
  // Instance workspaces own their full-height header and scrolling content.
  const pathParts = location.pathname.split("/").filter(Boolean);
  const isWorkspacePage = pathParts[0] === "instances" && pathParts.length >= 2;

  // Keep the sidebar in sync with Settings and Windows theme changes.
  useEffect(() => {
    return subscribeTheme((nextTheme) => setTheme(nextTheme));
  }, []);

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

  function changeTheme(nextTheme: Theme) {
    applyTheme(nextTheme);
  }

  return (
    <InstallProgressProvider>
      <div className="flex h-screen flex-col overflow-hidden bg-background">
        {/* Fixed 40px title bar; it never scrolls. */}
        <TitleBar />

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar defaultAccount={defaultAccount} theme={theme} onThemeChange={changeTheme} />

          {/* Normal pages scroll with the standard 24px page padding. Instance
              workspaces manage their header and inner scroll areas instead. */}
          <main
            className={cn(
              "min-w-0 flex-1",
              isWorkspacePage
                ? "overflow-hidden"
                : "overflow-x-hidden overflow-y-auto p-6",
            )}
          >
            {/* Route changes fade the page content in (150ms, opacity only).
                Instance tabs keep one page instance alive so their local state
                is not lost when only the URL changes. */}
            <div
              key={isWorkspacePage ? `workspace:${pathParts[1] ?? ""}` : location.pathname}
              className={cn("page-fade", isWorkspacePage && "flex h-full min-h-0 flex-col")}
            >
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      {/* Fixed to the window, not to a page, and never blocks navigation. */}
      <InstallProgressPanel />
    </InstallProgressProvider>
  );
}
