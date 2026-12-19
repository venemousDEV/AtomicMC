// App shell: a custom title bar on top, then a fixed left sidebar and the
// active page. Only the page area scrolls; the title bar and sidebar stay put.
// Navigation uses react-router.

import { Suspense, useEffect, useState } from "react";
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

/** Shell layout every page renders inside. */
export default function AppLayout() {
  const [defaultAccount, setDefaultAccount] = useState<Account | null>(null);
  // The current route; used to replay the page enter animation on navigation.
  const location = useLocation();
  // Instance and settings workspaces own their full-height header and
  // scrolling content.
  const pathParts = location.pathname.split("/").filter(Boolean);
  const isWorkspacePage =
    (pathParts[0] === "instances" && pathParts.length >= 2) ||
    pathParts[0] === "settings";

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

  return (
    <InstallProgressProvider>
      <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
        {/* Keyboard users can jump past the title bar and sidebar straight to
            the page. Hidden until it receives focus. */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:border focus:border-border focus:bg-card focus:px-3 focus:py-2 focus:text-secondary focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring"
        >
          Skip to main content
        </a>
        {/* Fixed 40px title bar; it never scrolls. */}
        <TitleBar />

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar defaultAccount={defaultAccount} />

          {/* Normal pages scroll inside the page area. Instance and settings
              workspaces manage their own header and inner scroll areas. */}
          <main
            id="main-content"
            tabIndex={-1}
            className={cn(
              "outline-none",
              "app-main",
              isWorkspacePage
                ? "flex min-h-0 flex-col overflow-hidden"
                : "overflow-x-hidden overflow-y-auto",
            )}
          >
            {/* Route changes enter with opacity + 8px rise over 200ms.
                Instance tabs keep one page instance alive so their local state
                is not lost when only the URL changes. */}
            <div
              key={isWorkspacePage ? `workspace:${pathParts[1] ?? ""}` : location.pathname}
              className={cn(
                "page-enter mx-auto w-full max-w-content",
                isWorkspacePage && "flex h-full min-h-0 flex-col",
              )}
            >
              {/* Pages other than Instances are lazy chunks; this shows for
                  the moment the chunk takes to arrive. */}
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    className="flex flex-1 items-center justify-center p-6"
                  >
                    <span className="skeleton h-6 w-40 rounded-md" />
                  </div>
                }
              >
                <Outlet />
              </Suspense>
            </div>
          </main>
        </div>
      </div>

      {/* Fixed to the window, not to a page, and never blocks navigation. */}
      <InstallProgressPanel />
    </InstallProgressProvider>
  );
}
