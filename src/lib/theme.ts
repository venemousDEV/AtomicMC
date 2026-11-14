// Appearance: light/dark theme plus an optional custom accent color. Both
// choices are remembered in localStorage, so they survive app restarts. The
// app starts dark with no accent (the `dark` class is on <html> in
// index.html) until the user picks something else.

/** The two themes the app supports. */
export type Theme = "dark" | "light";

/** What the user picked: a theme and optionally an accent color (#RRGGBB). */
export interface Appearance {
  theme: Theme;
  /** Custom accent color as "#RRGGBB", or null for the built-in palette. */
  accent: string | null;
}

/** localStorage keys that store the two choices. */
const THEME_KEY = "atomicmc-theme";
const ACCENT_KEY = "atomicmc-accent";

/** The defaults: dark theme, no custom accent. */
export const DEFAULT_APPEARANCE: Appearance = { theme: "dark", accent: null };

/** Checks that a value is a "#RRGGBB" color like the color picker produces. */
export function isValidAccentColor(value: string | null | undefined): boolean {
  return value !== null && value !== undefined && /^#[0-9a-fA-F]{6}$/.test(value);
}

/** Reads the picked accent color; null means "use the built-in palette". */
function getStoredAccent(): string | null {
  try {
    const stored = localStorage.getItem(ACCENT_KEY);
    return isValidAccentColor(stored) ? stored : null;
  } catch {
    // Storage can be blocked; fall back to the default without crashing.
    return null;
  }
}

/** Reads both choices; invalid or missing values fall back to the defaults. */
export function getStoredAppearance(): Appearance {
  try {
    const theme: Theme = localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
    return { theme, accent: getStoredAccent() };
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

/**
 * Returns black or white text, whichever is easier to read on the given
 * accent color (rough brightness from the RGB channels).
 */
function readableTextColor(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const red = (value >> 16) & 0xff;
  const green = (value >> 8) & 0xff;
  const blue = value & 0xff;
  const brightness = 0.299 * red + 0.587 * green + 0.114 * blue;
  return brightness > 150 ? "#0f0f0f" : "#ffffff";
}

/**
 * Applies both choices to the page: the `dark` class switches the theme, and
 * a custom accent overrides the `--primary` / `--ring` CSS variables that
 * buttons, checkboxes and focus rings are built on (see index.css).
 */
export function applyAppearance(appearance: Appearance): void {
  document.documentElement.classList.toggle("dark", appearance.theme === "dark");

  const style = document.documentElement.style;
  const accent = isValidAccentColor(appearance.accent) ? appearance.accent : null;
  if (accent === null) {
    // No custom color: remove the overrides so index.css decides again.
    style.removeProperty("--primary");
    style.removeProperty("--primary-foreground");
    style.removeProperty("--ring");
  } else {
    style.setProperty("--primary", accent);
    style.setProperty("--primary-foreground", readableTextColor(accent));
    style.setProperty("--ring", accent);
  }

  // Remember the choices for the next start (best effort).
  try {
    localStorage.setItem(THEME_KEY, appearance.theme);
    if (accent === null) localStorage.removeItem(ACCENT_KEY);
    else localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    // Not being able to remember the choice is not worth failing over.
  }
}

/** Restores the stored choices; called once before the app first renders. */
export function initAppearance(): Appearance {
  const appearance = getStoredAppearance();
  applyAppearance(appearance);
  return appearance;
}
