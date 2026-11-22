// Theme handling is intentionally small: the user chooses System, Light or
// Dark, and one pure function decides which theme should be visible.

/** The theme choices shown in the UI. */
export type Theme = "system" | "light" | "dark";

/** The light or dark theme that is actually applied to the page. */
export type ResolvedTheme = "light" | "dark";

const THEME_KEY = "atomicmc-theme";
const LEGACY_ACCENT_KEY = "atomicmc-accent";
const DARK_MODE_QUERY = "(prefers-color-scheme: dark)";

let systemWatcherStarted = false;

/** Notifies open theme controls when the selected or resolved theme changes. */
export const THEME_CHANGED_EVENT = "atomicmc-theme-changed";

/** Checks whether a stored or UI value is a supported theme choice. */
export function isTheme(value: string): value is Theme {
  return value === "system" || value === "light" || value === "dark";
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

/** Returns the light or dark theme currently visible. */
export function getResolvedTheme(): ResolvedTheme {
  return resolveTheme(getStoredTheme(), systemPrefersDark());
}

/** Applies the fixed palette and stores the user's theme choice. */
export function applyTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
    // Accent colors were removed. Clear the old value so it cannot be used.
    localStorage.removeItem(LEGACY_ACCENT_KEY);
  } catch {
    // Not being able to remember the choice is not worth failing over.
  }

  const root = document.documentElement;
  const resolved = resolveTheme(theme, systemPrefersDark());
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;

  // Remove any inline accent overrides left by an older app version.
  root.style.removeProperty("--primary");
  root.style.removeProperty("--primary-foreground");
  root.style.removeProperty("--ring");

  window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
}

/** Starts one app-wide listener for live Windows theme changes. */
function ensureSystemWatcher(): void {
  if (systemWatcherStarted) return;
  systemWatcherStarted = true;

  const media = window.matchMedia(DARK_MODE_QUERY);
  media.addEventListener("change", () => {
    if (getStoredTheme() === "system") applyTheme("system");
  });
}

/** Restores the saved theme before React renders the first screen. */
export function initTheme(): Theme {
  ensureSystemWatcher();
  const theme = getStoredTheme();
  applyTheme(theme);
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
