// Theme and color-direction handling.
//
// Mode: System / Light / Dark (`.dark` class on <html>).
// Direction: Patina / Redstone / Amethyst (`data-direction` on <html>).
//
// Both changes cross-fade the whole window with the View Transitions API
// (200ms). When the browser has no View Transitions or reduced motion is on,
// the change is applied instantly instead.

import { isReducedMotion } from "./motion";

/** The theme choices shown in the UI. */
export type Theme = "system" | "light" | "dark";

/** The light or dark theme that is actually applied to the page. */
export type ResolvedTheme = "light" | "dark";

/** The three color directions. */
export type ColorDirection = "patina" | "redstone" | "amethyst";

/** Optional behavior for theme/direction changes. */
export interface AppearanceOptions {
  /** Animate the change with a 200ms cross-fade (default true). */
  transition?: boolean;
  /** Save the choice to localStorage (default true). */
  remember?: boolean;
}

const THEME_KEY = "atomicmc-theme";
const DIRECTION_KEY = "atomicmc-color-direction";
const LEGACY_ACCENT_KEY = "atomicmc-accent";
const DARK_MODE_QUERY = "(prefers-color-scheme: dark)";

let systemWatcherStarted = false;

/** Notifies open theme controls when the selected or resolved theme changes. */
export const THEME_CHANGED_EVENT = "atomicmc-theme-changed";

/** Notifies open controls when the color direction changes. */
export const DIRECTION_CHANGED_EVENT = "atomicmc-color-direction-changed";

/** Checks whether a stored or UI value is a supported theme choice. */
export function isTheme(value: string): value is Theme {
  return value === "system" || value === "light" || value === "dark";
}

/** Checks whether a stored or UI value is a supported color direction. */
export function isColorDirection(value: string): value is ColorDirection {
  return value === "patina" || value === "redstone" || value === "amethyst";
}

/** Resolves the user's choice to the theme that should be shown. */
export function resolveTheme(theme: Theme, systemPrefersDark: boolean): ResolvedTheme {
  if (theme === "system") return systemPrefersDark ? "dark" : "light";
  return theme;
}

/** Reads the operating system's current color preference. */
function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_MODE_QUERY).matches;
}

/** Reads the saved theme choice; missing or invalid values use System. */
export function getStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored !== null && isTheme(stored)) return stored;
  } catch {
    // Storage can be blocked. The app can still run with the default theme.
  }
  return "system";
}

/** Reads the saved color direction; missing or invalid values use Patina. */
export function getStoredDirection(): ColorDirection {
  try {
    const stored = localStorage.getItem(DIRECTION_KEY);
    if (stored !== null && isColorDirection(stored)) return stored;
  } catch {
    // Storage can be blocked. Patina is the default direction.
  }
  return "patina";
}

/** Returns the light or dark theme currently visible. */
export function getResolvedTheme(): ResolvedTheme {
  return resolveTheme(getStoredTheme(), systemPrefersDark());
}

/** Runs a DOM update with a root cross-fade when motion allows it. */
function withCrossfade(update: () => void): void {
  if (typeof document === "undefined" || isReducedMotion()) {
    update();
    return;
  }

  if (typeof document.startViewTransition !== "function") {
    update();
    return;
  }

  try {
    document.startViewTransition(update);
  } catch {
    // A transition already running or blocked: apply the change directly.
    update();
  }
}

/** Applies the resolved mode classes to <html>. */
function commitTheme(theme: Theme): void {
  const root = document.documentElement;
  const resolved = resolveTheme(theme, systemPrefersDark());
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;

  // Remove any inline accent overrides left by an older app version.
  root.style.removeProperty("--primary");
  root.style.removeProperty("--primary-foreground");
  root.style.removeProperty("--ring");
}

/** Applies the color direction attribute to <html>. */
function commitDirection(direction: ColorDirection): void {
  document.documentElement.dataset.direction = direction;
}

/** Stores and applies the user's theme choice. */
export function applyTheme(theme: Theme, options?: AppearanceOptions): void {
  if (options?.remember !== false) {
    try {
      localStorage.setItem(THEME_KEY, theme);
      // Accent colors were removed. Clear the old value so it cannot be used.
      localStorage.removeItem(LEGACY_ACCENT_KEY);
    } catch {
      // Not being able to remember the choice is not worth failing over.
    }
  }

  const commit = () => commitTheme(theme);
  if (options?.transition === false) {
    commit();
  } else {
    withCrossfade(commit);
  }

  window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
}

/** Stores and applies the user's color direction. */
export function applyDirection(
  direction: ColorDirection,
  options?: AppearanceOptions,
): void {
  if (options?.remember !== false) {
    try {
      localStorage.setItem(DIRECTION_KEY, direction);
    } catch {
      // Not being able to remember the choice is not worth failing over.
    }
  }

  const commit = () => commitDirection(direction);
  if (options?.transition === false) {
    commit();
  } else {
    withCrossfade(commit);
  }

  window.dispatchEvent(new Event(DIRECTION_CHANGED_EVENT));
}

/** Starts one app-wide listener for live Windows theme changes. */
function ensureSystemWatcher(): void {
  if (systemWatcherStarted) return;
  systemWatcherStarted = true;

  const media = window.matchMedia(DARK_MODE_QUERY);
  media.addEventListener("change", () => {
    if (getStoredTheme() === "system") applyTheme("system", { remember: false });
  });
}

/** Restores the saved theme and direction before React's first render. */
export function initTheme(): Theme {
  ensureSystemWatcher();
  const theme = getStoredTheme();
  const direction = getStoredDirection();
  commitTheme(theme);
  commitDirection(direction);
  return theme;
}

/** Watches theme changes. The returned function removes the listener. */
export function subscribeTheme(
  listener: (theme: Theme, resolvedTheme: ResolvedTheme) => void,
): () => void {
  ensureSystemWatcher();
  const notify = () => listener(getStoredTheme(), getResolvedTheme());
  window.addEventListener(THEME_CHANGED_EVENT, notify);

  return () => window.removeEventListener(THEME_CHANGED_EVENT, notify);
}

/** Watches color-direction changes. The returned function removes the listener. */
export function subscribeDirection(
  listener: (direction: ColorDirection) => void,
): () => void {
  const notify = () => listener(getStoredDirection());
  window.addEventListener(DIRECTION_CHANGED_EVENT, notify);

  return () => window.removeEventListener(DIRECTION_CHANGED_EVENT, notify);
}
