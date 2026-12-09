// Lightweight FLIP (First, Last, Invert, Play) hook for animating item
// reordering, additions, and removals using only `transform`, never layout
// properties like width, height, or margin.

import { useCallback, useLayoutEffect, useRef } from "react";

import { isReducedMotion } from "@/lib/motion";

const FLIP_DURATION_MS = 200;
const FLIP_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * Tracks DOM element positions by key and smoothly FLIP-animates any element
 * whose screen coordinates changed between renders.
 */
export function useFlipList(orderSignature: string, resetKey?: string) {
  const elementsRef = useRef<Map<string, HTMLElement>>(new Map());
  const rectsRef = useRef<Map<string, DOMRect>>(new Map());
  const lastResetKeyRef = useRef<string | undefined>(resetKey);
  const cleanupTimersRef = useRef<Map<string, number>>(new Map());

  /** Returns a ref callback that registers or unregisters an item's DOM node. */
  const registerItem = useCallback(
    (id: string) => (node: HTMLElement | null) => {
      if (node !== null) {
        elementsRef.current.set(id, node);
      } else {
        elementsRef.current.delete(id);
        const timer = cleanupTimersRef.current.get(id);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          cleanupTimersRef.current.delete(id);
        }
      }
    },
    [],
  );

  useLayoutEffect(() => {
    // When switching between completely different layouts (e.g. grid vs list),
    // clear old rects so items don't fly from the previous layout's coordinates.
    if (lastResetKeyRef.current !== resetKey) {
      lastResetKeyRef.current = resetKey;
      rectsRef.current.clear();
    }

    const nextRects = new Map<string, DOMRect>();
    const animations: Array<{ id: string; el: HTMLElement; dx: number; dy: number }> = [];

    for (const [id, el] of elementsRef.current.entries()) {
      if (!el.isConnected) continue;
      // Clear any leftover inline transform so we measure the true target rect.
      el.style.transition = "";
      el.style.transform = "";
      const nextRect = el.getBoundingClientRect();
      nextRects.set(id, nextRect);

      const prevRect = rectsRef.current.get(id);
      if (prevRect !== undefined) {
        const dx = prevRect.left - nextRect.left;
        const dy = prevRect.top - nextRect.top;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          animations.push({ id, el, dx, dy });
        }
      }
    }

    rectsRef.current = nextRects;

    if (animations.length === 0 || isReducedMotion()) return;

    // Invert: jump elements back to where they came from without transition.
    for (const { el, dx, dy } of animations) {
      el.style.transition = "none";
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }

    // Flush inverted transforms before enabling the Play transition.
    if (animations[0]) {
      void animations[0].el.getBoundingClientRect();
    }

    const frame = window.requestAnimationFrame(() => {
      for (const { id, el } of animations) {
        if (!el.isConnected) continue;
        el.style.transition = `transform ${FLIP_DURATION_MS}ms ${FLIP_EASING}`;
        el.style.transform = "translate3d(0, 0, 0)";

        const existingTimer = cleanupTimersRef.current.get(id);
        if (existingTimer !== undefined) window.clearTimeout(existingTimer);

        const clearStyles = () => {
          el.style.transition = "";
          el.style.transform = "";
          cleanupTimersRef.current.delete(id);
        };

        el.addEventListener("transitionend", clearStyles, { once: true });
        const timer = window.setTimeout(clearStyles, FLIP_DURATION_MS + 50);
        cleanupTimersRef.current.set(id, timer);
      }
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [orderSignature, resetKey]);

  return registerItem;
}
