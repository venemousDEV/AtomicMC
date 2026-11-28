// Fixed left sidebar: logo and app name, the four main pages, and the default
// account plus the theme picker at the bottom. It uses the shared `.glass`
// surface, which turns solid when "Reduce animations" is on.

import {
  Boxes,
  ChevronDown,
  ChevronsUpDown,
  Info,
  Monitor,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router";
import { cn } from "cn";

import { AccountAvatar } from "@/components/shell/AccountAvatar";
import { AppLogo } from "@/components/shell/AppLogo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Account } from "@/lib/accounts";
import type { Theme } from "@/lib/theme";
import { isTheme } from "@/lib/theme";
import { useI18n, type MessageKey } from "@/i18n";

// One entry per page shown in the sidebar; add new pages here.
// `end` keeps "/" from matching unrelated paths. Instance routes are handled
// separately below so Instances stays selected while an instance is open.
const NAV_ITEMS: ReadonlyArray<{
  to: string;
  labelKey: MessageKey;
  Icon: typeof Boxes;
  end?: boolean;
}> = [
  { to: "/", labelKey: "nav.instances", Icon: Boxes, end: true },
  { to: "/accounts", labelKey: "nav.accounts", Icon: Users },
  { to: "/settings", labelKey: "nav.settings", Icon: Settings },
  { to: "/about", labelKey: "nav.about", Icon: Info },
];

interface SidebarProps {
  /** Account shown at the bottom; null when none is selected. */
  defaultAccount: Account | null;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
}

/** The app's left navigation column (220px). */
export function Sidebar({ defaultAccount, theme, onThemeChange }: SidebarProps) {
  const { t } = useI18n();
  const location = useLocation();
  const themeOptions: ReadonlyArray<{ value: Theme; label: string; Icon: typeof Monitor }> = [
    { value: "system", label: t("sidebar.theme.system"), Icon: Monitor },
    { value: "light", label: t("sidebar.theme.light"), Icon: Sun },
    { value: "dark", label: t("sidebar.theme.dark"), Icon: Moon },
  ];
  const selectedTheme = themeOptions.find((option) => option.value === theme) ?? themeOptions[0];
  const CurrentThemeIcon = selectedTheme.Icon;

  return (
    <aside className="glass flex w-[220px] shrink-0 flex-col border-r border-border p-3">
      <div className="px-3 pt-2 pb-5">
        <AppLogo />
      </div>

      <nav aria-label={t("sidebar.navigation")} className="flex flex-col gap-1">
        {NAV_ITEMS.map(({ to, labelKey, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            // `NavLink` knows the current URL; react-router passes `isActive`
            // so the active entry can be highlighted.
            className={({ isActive }) => {
              const selected =
                isActive ||
                (to === "/" && location.pathname.startsWith("/instances/"));
              return cn(
                "relative flex items-center gap-3 rounded-md px-3 py-2 font-bold text-[15px] leading-5",
                "transition-state",
                selected
                  ? // Selected: fill + readable selected text + the 3px left
                    // indicator bar, so selection never relies on color alone
                    // (DESIGN.md).
                    "bg-selected text-selected-foreground"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              );
            }}
          >
            {({ isActive }) => {
              const selected =
                isActive ||
                (to === "/" && location.pathname.startsWith("/instances/"));
              return (
                <>
                  {selected && (
                    <span
                      aria-hidden
                      className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-[2px] bg-indicator"
                    />
                  )}
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {t(labelKey)}
                </>
              );
            }}
          </NavLink>
        ))}
      </nav>

      {/* Pushed to the bottom by `mt-auto`. */}
      <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3">
        {/* Clicking the account opens the Accounts page. */}
        <Link
          to="/accounts"
          className={cn(
            "group flex items-center gap-2.5 rounded-md p-2",
            "transition-state hover:bg-accent/50",
          )}
        >
          <AccountAvatar username={defaultAccount?.username ?? null} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-xs">
              {defaultAccount?.username ?? t("sidebar.noAccount")}
            </p>
            <p className="truncate text-[11px] text-muted-foreground leading-tight">
              {defaultAccount ? t("sidebar.defaultAccount") : t("sidebar.addOneInAccounts")}
            </p>
          </div>
          <ChevronsUpDown
            className="size-3.5 shrink-0 text-muted-foreground/60 transition-state group-hover:text-muted-foreground"
            aria-hidden
          />
        </Link>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="justify-start text-muted-foreground">
              <CurrentThemeIcon />
              <span className="flex-1 text-left">
                {t("sidebar.theme")}: {selectedTheme.label}
              </span>
              <ChevronDown className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="right" className="w-44">
            <DropdownMenuRadioGroup
              value={theme}
              onValueChange={(value) => {
                if (isTheme(value)) onThemeChange(value);
              }}
            >
              {themeOptions.map(({ value, label, Icon }) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  <Icon />
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
