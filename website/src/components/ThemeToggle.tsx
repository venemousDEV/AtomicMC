import { AnimatePresence, m } from "motion/react";
import { Moon, Sun } from "lucide-react";
import type { Theme } from "../hooks/useTheme";
import { EASE_OUT } from "../lib/motion";

type ThemeToggleProps = {
  theme: Theme;
  onToggle: (origin: { x: number; y: number }) => void;
};

/** Round icon button that flips between light and dark. */
export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const nextTheme = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      className="btn-icon"
      aria-label={`Switch to ${nextTheme} theme`}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        onToggle({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        });
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={theme}
          className="inline-flex"
          initial={{ opacity: 0, rotate: -60, scale: 0.7 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 60, scale: 0.7 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
        >
          {theme === "dark" ? (
            <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          )}
        </m.span>
      </AnimatePresence>
    </button>
  );
}
