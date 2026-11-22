// App shell: a custom title bar on top, then a fixed left sidebar and the
// active page. Only the page area scrolls; the title bar and sidebar stay put.
// Navigation uses react-router.

import { useEffect, useState } from "react";
import { Outlet } from "react-router";

import { Sidebar } from "@/components/shell/Sidebar";
import { TitleBar } from "@/components/shell/TitleBar";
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
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      {/* Fixed 40px title bar; it never scrolls. */}
      <TitleBar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar defaultAccount={defaultAccount} theme={theme} onThemeChange={changeTheme} />

        {/* The page area scrolls on its own, with the 24px page padding. */}
        <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
