import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";

export type Theme = "light" | "dark";

const STORAGE_KEY = "atomicmc-site-theme";

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function readSavedTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "dark" || saved === "light" ? saved : null;
  } catch {
    return null;
  }
}

function storeTheme(theme: Theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage: the theme still works for this visit.
  }
}

/**
 * Keeps <html data-theme> in sync with the chosen theme. Without a saved
 * choice it follows the system setting, including live changes.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Follow the OS setting while the visitor has not picked a theme themselves.
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => {
      if (readSavedTheme() !== null) return;
      const next: Theme = event.matches ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      setTheme(next);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  /**
   * Flips the theme. When an origin point (the toggle button) is given and
   * View Transitions are available, the new theme is revealed with a circle
   * that grows out of the button. Reduced motion switches instantly.
   */
  const toggleTheme = useCallback((origin?: { x: number; y: number }) => {
    const next: Theme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";

    const apply = () => {
      flushSync(() => {
        document.documentElement.dataset.theme = next;
        setTheme(next);
      });
      storeTheme(next);
    };

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const canAnimate =
      !reduceMotion &&
      typeof document.startViewTransition === "function" &&
      origin !== undefined;

    if (!canAnimate) {
      apply();
      return;
    }

    const root = document.documentElement;
    const x = origin.x;
    const y = origin.y;
    // Radius reaches the farthest viewport corner from the button centre.
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    root.style.setProperty("--theme-x", `${x}px`);
    root.style.setProperty("--theme-y", `${y}px`);
    root.style.setProperty("--theme-r", `${radius}px`);

    const transition = document.startViewTransition(apply);
    void transition.finished.finally(() => {
      root.style.removeProperty("--theme-x");
      root.style.removeProperty("--theme-y");
      root.style.removeProperty("--theme-r");
    });
  }, []);

  return { theme, toggleTheme };
}
