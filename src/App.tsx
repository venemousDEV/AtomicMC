// Top-level routing: the app layout wraps the main pages and instance tabs.
// A hash data router is used instead of BrowserRouter because Tauri serves the
// frontend from a custom protocol where `#/route` style URLs are safest.

import { lazy, Suspense, useEffect, useState } from "react";
import {
  createHashRouter,
  Navigate,
  RouterProvider,
  useParams,
} from "react-router";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

import {
  flushPendingUndo,
  hasPendingUndo,
  Toaster,
} from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WarmTooltipGroup } from "@/components/reactbits/WarmTooltip";
import { I18nProvider } from "@/i18n";
import AppLayout from "@/components/AppLayout";
import InstancesPage from "@/pages/InstancesPage";
import AccountsPage from "@/pages/AccountsPage";
import SettingsPage from "@/pages/SettingsPage";
import AboutPage from "@/pages/AboutPage";
import InstancePage from "@/pages/InstancePage";
import NewInstancePage from "@/pages/NewInstancePage";
import BrowseModsPage from "@/pages/BrowseModsPage";
import { FirstRunSetup } from "@/components/setup/FirstRunSetup";
import {
  isSetupComplete,
  markSetupComplete,
  type SetupDestination,
} from "@/components/setup/setupState";

// Development-only component gallery. The dynamic import is folded away in
// production builds, and the route is never added there.
const DevComponentsPage = import.meta.env.DEV
  ? lazy(() => import("@/pages/DevComponentsPage"))
  : null;

function DevComponentsRoute() {
  if (DevComponentsPage === null) return null;
  return (
    <Suspense
      fallback={<p className="p-6 text-secondary text-muted-foreground">Loading gallery...</p>}
    >
      <DevComponentsPage />
    </Suspense>
  );
}

/** Sends /instances/:id to the Overview tab of that instance. */
function InstanceDefaultRoute() {
  const { id = "" } = useParams<{ id: string }>();
  return <Navigate to={`/instances/${encodeURIComponent(id)}/overview`} replace />;
}

// The data router also lets forms block navigation when they have unsaved
// changes. Hash URLs keep working the same way in the Tauri webview.
const router = createHashRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <InstancesPage /> },
      { path: "instances/new", element: <NewInstancePage /> },
      { path: "instances/:id", element: <InstanceDefaultRoute /> },
      { path: "instances/:id/mods/browse", element: <BrowseModsPage /> },
      { path: "instances/:id/:tab", element: <InstancePage /> },
      { path: "accounts", element: <AccountsPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "about", element: <AboutPage /> },
      ...(import.meta.env.DEV
        ? [{ path: "dev/components", element: <DevComponentsRoute /> }]
        : []),
    ],
  },
]);

export default function App() {
  // First-run setup replaces the main shell until it is finished or skipped.
  const [needsSetup, setNeedsSetup] = useState(() => !isSetupComplete());

  // A pending undo toast (a "Remove mod" waiting for its fuse, for example)
  // may be the only record of work that still has to happen on disk. When the
  // window closes, hold the close briefly, run those commits and then close.
  useEffect(() => {
    let flushing = false;
    const flush = () => {
      if (!hasPendingUndo()) return;
      flushing = true;
      void flushPendingUndo();
    };
    window.addEventListener("pagehide", flush);
    if (!isTauri()) {
      return () => window.removeEventListener("pagehide", flush);
    }
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (flushing) return;
        if (!hasPendingUndo()) return;
        event.preventDefault();
        flushing = true;
        void flushPendingUndo().finally(() => {
          flushing = false;
          if (!disposed) void getCurrentWindow().close();
        });
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((error: unknown) => {
        console.error("Could not watch the window close event", error);
      });
    return () => {
      disposed = true;
      unlisten?.();
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  function handleSetupFinish(destination: SetupDestination) {
    markSetupComplete();
    if (destination === "create") {
      void router.navigate("/instances/new");
    } else if (destination === "import") {
      void router.navigate("/instances/new?source=import");
    }
    setNeedsSetup(false);
  }

  return (
    <I18nProvider>
      {/* Single tooltip provider so moving between tooltips needs no delay.
          The WarmTooltipGroup does the same for the shell tooltips. */}
      <TooltipProvider>
        <WarmTooltipGroup delay={400} warmWindow={300} travel={0} lean={0}>
          {needsSetup ? (
            <FirstRunSetup onFinish={handleSetupFinish} />
          ) : (
            <>
              <RouterProvider router={router} />
              {/* Toast notifications, shown bottom center by the shared toaster. */}
              <Toaster />
            </>
          )}
        </WarmTooltipGroup>
      </TooltipProvider>
    </I18nProvider>
  );
}
