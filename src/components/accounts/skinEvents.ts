// Tiny event bus for skin changes: the Skins section fires it after assigning
// or deleting a skin, and the player-head avatars listen so they redraw.

/** Fired after a skin assignment or a delete, so player heads refresh. */
export const SKINS_CHANGED_EVENT = "atomicmc:skins-changed";

/** Tells listeners that skins or their assignments changed. */
export function notifySkinsChanged(): void {
  window.dispatchEvent(new Event(SKINS_CHANGED_EVENT));
}
