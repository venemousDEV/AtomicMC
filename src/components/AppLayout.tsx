// App shell: a fixed left sidebar (icons + labels) and the active page
// rendered in the content area. Navigation uses react-router.

import { NavLink, Outlet } from "react-router";
import { Boxes, Info, Settings, Users } from "lucide-react";
import { cn } from "cn";

import { APP_NAME } from "@/lib/constants";

// One entry per page shown in the sidebar; add new pages here.
const NAV_ITEMS = [
  { to: "/", label: "Instances", Icon: Boxes },
  { to: "/accounts", label: "Accounts", Icon: Users },
  { to: "/settings", label: "Settings", Icon: Settings },
  { to: "/about", label: "About", Icon: Info },
] as const;

/** Shell layout every page renders inside. */
export default function AppLayout() {
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <main className="flex-1 overflow-auto p-8">
        <Outlet />
      </main>
    </div>
  );
}

/** Fixed left column: app name at the top, the nav entries below it. */
function Sidebar() {
  return (
    <aside className="flex w-56 flex-col gap-1 border-r p-3">
      <div className="flex items-center gap-2 px-3 pt-2 pb-5 text-sm font-semibold tracking-wide">
        <Boxes className="size-4" />
        {APP_NAME}
      </div>

      {NAV_ITEMS.map(({ to, label, Icon }) => (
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
          {label}
        </NavLink>
      ))}
    </aside>
  );
}
