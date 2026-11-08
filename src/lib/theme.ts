// Light/dark theme. The choice is remembered in localStorage, so it survives
// page changes and app restarts. The app starts dark (the `dark` class is on
// <html> in index.html) unless the user picked another theme.

/** The two themes the app supports. */
export type Theme = "dark" | "light";

/** localStorage key that stores the chosen theme. */
const THEME_KEY = "atomicmc-theme";

/** The theme picked last time, or "dark" when nothing was stored. */
export function getStoredTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  } catch {
    // Storage can be blocked; fall back to the default without crashing.
    return "dark";
  }
}

/** Applies a theme to the page and remembers it for the next start. */
export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Not being able to remember the choice is not worth failing over.
  }
}

/** Restores the stored theme; called once before the app first renders. */
export function initTheme(): Theme {
  const theme = getStoredTheme();
  document.documentElement.classList.toggle("dark", theme === "dark");
  return theme;
}
