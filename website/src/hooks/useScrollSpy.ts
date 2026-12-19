import { useEffect, useState } from "react";

/**
 * Returns the id of the section currently crossing a line 35% down the
 * viewport. When sections are nested (feature steps inside the features
 * section), the innermost one wins because it has the larger top value.
 */
export function useScrollSpy(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.35;
      let current: string | null = null;
      let innermostTop = -Infinity;

      for (const id of ids) {
        const element = document.getElementById(id);
        if (!element) continue;
        const rect = element.getBoundingClientRect();
        const crossesLine = rect.top <= line && rect.bottom > line;
        if (crossesLine && rect.top > innermostTop) {
          innermostTop = rect.top;
          current = id;
        }
      }

      setActive(current);
    };

    const onScroll = () => {
      // Throttle with requestAnimationFrame: one layout read per frame.
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ids]);

  return active;
}
