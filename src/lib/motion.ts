// Motion preference helpers.
//
// "Reduce animations" is one flag on <html> (`data-reduce-motion="true"`); the
// CSS turns every duration into 0ms and makes blurred surfaces solid. The
// choice is remembered in localStorage. When the user never made a choice,
// the flag follows the Windows "show animations" setting
// (`prefers-reduced-motion`).

const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const REDUCE_MOTION_KEY = "atomicmc-reduce-motion";

/** Fired when the flag on <html> changes. */
export const REDUCE_MOTION_CHANGED_EVENT = "atomicmc-reduce-motion-changed";

/** The OS preference, true when Windows asks for less movement. */
function systemPrefersReducedMotion(): boolean {
  return window.matchMedia(REDUCE_MOTION_QUERY).matches;
}

/** Reads the saved choice; null when the user never set one. */
export function getStoredReducedMotion(): boolean | null {
  try {
    const stored = localStorage.getItem(REDUCE_MOTION_KEY);
    if (stored === "true") return true;
    if (stored === "false") return false;
  } catch {
    // Storage can be blocked; the OS preference is used instead.
  }
  return null;
}

/** The preference in effect: the saved choice, otherwise the OS setting. */
export function getReducedMotion(): boolean {
  return getStoredReducedMotion() ?? systemPrefersReducedMotion();
}

/** True when animations should be reduced to 0ms. */
export function isReducedMotion(): boolean {
  return getReducedMotion();
}

/**
 * Turns the reduced-motion flag on or off. The choice is remembered unless
 * `remember` is false, which is used when the OS preference is applied.
 */
export function applyReducedMotion(
  reduced: boolean,
  options?: { remember?: boolean },
): void {
  if (options?.remember !== false) {
    try {
      localStorage.setItem(REDUCE_MOTION_KEY, reduced ? "true" : "false");
    } catch {
      // Not being able to remember the choice is not worth failing over.
    }
  }

  const root = document.documentElement;
  if (reduced) {
    root.dataset.reduceMotion = "true";
  } else {
    root.removeAttribute("data-reduce-motion");
  }
  window.dispatchEvent(new Event(REDUCE_MOTION_CHANGED_EVENT));
}

/**
 * Applies the saved choice (or the OS default) before React's first render,
 * and follows Windows while the user has not picked a value.
 */
export function initReducedMotion(): void {
  applyReducedMotion(getReducedMotion(), { remember: false });

  const media = window.matchMedia(REDUCE_MOTION_QUERY);
  media.addEventListener("change", () => {
    if (getStoredReducedMotion() === null) {
      applyReducedMotion(media.matches, { remember: false });
    }
  });
}

/** Notifies the listener whenever the motion preference changes. */
export function subscribeReducedMotion(listener: (reduced: boolean) => void): () => void {
  const media = window.matchMedia(REDUCE_MOTION_QUERY);
  const notify = () => listener(isReducedMotion());
  media.addEventListener("change", notify);
  window.addEventListener(REDUCE_MOTION_CHANGED_EVENT, notify);

  return () => {
    media.removeEventListener("change", notify);
    window.removeEventListener(REDUCE_MOTION_CHANGED_EVENT, notify);
  };
}
