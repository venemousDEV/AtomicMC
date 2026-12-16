// Measures the active item inside a relative container so a single
// indicator can slide with translateX + scaleX (origin left) over 200ms.

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/** Base width of the indicator element; scaleX maps it to the item width. */
export const INDICATOR_BASE_WIDTH = 100;

export interface IndicatorMeasure {
  left: number;
  width: number;
  ready: boolean;
}

export function useSlidingIndicator<T extends HTMLElement>(
  selector: string,
  deps: ReadonlyArray<unknown>,
): {
  containerRef: RefObject<T | null>;
  measure: IndicatorMeasure;
} {
  const containerRef = useRef<T | null>(null);
  const [measure, setMeasure] = useState<IndicatorMeasure>({
    left: 0,
    width: 0,
    ready: false,
  });

  const update = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const active = container.querySelector<HTMLElement>(selector);
    if (!active) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    const left = activeRect.left - containerRect.left - container.clientLeft;
    const width = activeRect.width;

    setMeasure((previous) => {
      if (
        previous.ready &&
        Math.abs(previous.left - left) < 0.5 &&
        Math.abs(previous.width - width) < 0.5
      ) {
        return previous;
      }
      return { left, width, ready: true };
    });
  }, [selector]);

  useLayoutEffect(() => {
    update();

    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(container);
    const children = Array.from(container.children);
    for (const child of children) resizeObserver.observe(child);

    const mutationObserver = new MutationObserver(update);
    mutationObserver.observe(container, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state", "data-indicator-active", "class", "style"],
    });

    // Re-measure once the web font finishes loading.
    if (document.fonts?.ready) {
      void document.fonts.ready.then(update).catch(() => undefined);
    }

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [update, ...deps]);

  return { containerRef, measure };
}
