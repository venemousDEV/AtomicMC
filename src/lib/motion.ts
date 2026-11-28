// Motion preference helpers.
//
// The app follows the operating system's "reduce motion" setting through a
// media query in `index.css`. The `data-reduce-motion` flag on <html> is the
// hook for the future "Reduce animations" setting: when it is "true", every
// duration becomes 0ms.

const REDUCE_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Fired when the flag on <html> changes. */
export const REDUCE_MOTION_CHANGED_EVENT = "atomicmc-reduce-motion-changed";

/** True when animations should be reduced to 0ms. */
export function isReducedMotion(): boolean {
  if (document.documentElement.dataset.reduceMotion === "true") return true;
  return window.matchMedia(REDUCE_MOTION_QUERY).matches;
}

/** Turns the reduced-motion flag on or off and remembers it for this run. */
export function applyReducedMotion(reduced: boolean): void {
  const root = document.documentElement;
  if (reduced) {
    root.dataset.reduceMotion = "true";
  } else {
    root.removeAttribute("data-reduce-motion");
  }
  window.dispatchEvent(new Event(REDUCE_MOTION_CHANGED_EVENT));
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
