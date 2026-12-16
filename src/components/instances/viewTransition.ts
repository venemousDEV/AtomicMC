// Opens an instance page with the View Transitions API so the card's tile and
// name carry into the instance header. Falls back to a normal navigation when
// motion is reduced, the browser has no support, or there is no source card.

import { flushSync } from "react-dom";
import type { NavigateFunction } from "react-router";

import { isReducedMotion } from "@/lib/motion";
import {
  instanceNameTransitionName,
  instanceTileTransitionName,
} from "@/components/instances/instanceTint";

/** Navigates to an instance, morphing the source tile and name when possible. */
export function openInstanceWithTransition(
  navigate: NavigateFunction,
  instance: { id: string },
  to: string,
  source?: HTMLElement | null,
): void {
  if (
    !source ||
    isReducedMotion() ||
    typeof document.startViewTransition !== "function"
  ) {
    navigate(to);
    return;
  }

  const tile = source.querySelector<HTMLElement>("[data-vt-tile]");
  const name = source.querySelector<HTMLElement>("[data-vt-name]");
  if (!tile && !name) {
    navigate(to);
    return;
  }

  if (tile) tile.style.viewTransitionName = instanceTileTransitionName(instance.id);
  if (name) name.style.viewTransitionName = instanceNameTransitionName(instance.id);

  const root = document.documentElement;
  root.classList.add("vt-running");

  const cleanup = () => {
    root.classList.remove("vt-running");
    if (tile) tile.style.viewTransitionName = "";
    if (name) name.style.viewTransitionName = "";
  };

  try {
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        navigate(to);
      });
    });
    void transition.finished.catch(() => undefined).finally(cleanup);
  } catch {
    cleanup();
    navigate(to);
  }
}
