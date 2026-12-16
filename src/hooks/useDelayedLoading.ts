import { useEffect, useRef, useState } from "react";

/**
 * Keeps a loading indicator hidden for the first `delay` ms and visible for
 * at least `minDuration` ms once shown (DESIGN.md loading rules).
 */
export function useDelayedLoading(
  loading: boolean,
  { delay = 100, minDuration = 300 }: { delay?: number; minDuration?: number } = {},
): boolean {
  const [visible, setVisible] = useState(false);
  const shownAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (loading) {
      if (visible) return;
      const timer = window.setTimeout(() => {
        shownAtRef.current = performance.now();
        setVisible(true);
      }, delay);
      return () => window.clearTimeout(timer);
    }

    if (!visible) return;

    const shownAt = shownAtRef.current;
    const elapsed = shownAt === null ? minDuration : performance.now() - shownAt;
    const remaining = Math.max(0, minDuration - elapsed);

    if (remaining === 0) {
      shownAtRef.current = null;
      setVisible(false);
      return;
    }

    const timer = window.setTimeout(() => {
      shownAtRef.current = null;
      setVisible(false);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [loading, visible, delay, minDuration]);

  return visible;
}
