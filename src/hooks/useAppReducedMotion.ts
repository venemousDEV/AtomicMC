// One place for the app's reduced-motion answer: the Windows "show
// animations" setting, the in-app "Reduce animations" switch, and live
// changes to either while a component stays mounted.

import { useEffect, useState } from "react";

import { isReducedMotion, subscribeReducedMotion } from "@/lib/motion";

/** True while animations should be reduced. Re-renders when the setting flips. */
export function useAppReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => isReducedMotion());
  useEffect(() => {
    setReduced(isReducedMotion());
    return subscribeReducedMotion(setReduced);
  }, []);
  return reduced;
}

/**
 * Calls `listener` whenever the motion preference changes, for animation
 * loops and WebGL effects that live outside React's render cycle. Returns the
 * unsubscribe function.
 */
export function onReducedMotionChange(
  listener: (reduced: boolean) => void,
): () => void {
  return subscribeReducedMotion(listener);
}
