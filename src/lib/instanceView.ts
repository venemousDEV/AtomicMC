// The Instances page can show a card grid or a framed list. The choice lives
// in localStorage so it survives restarts, and the Settings page edits the
// same value as the default view.

/** The two layouts offered by the Instances page. */
export type InstanceViewMode = "grid" | "list";

/** localStorage key shared by the Instances page and the Settings page. */
const INSTANCE_VIEW_KEY = "atomicmc.instancesView";

/** Reads the saved view mode; grid is the default. */
export function getStoredInstanceView(): InstanceViewMode {
  try {
    return localStorage.getItem(INSTANCE_VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

/** Remembers the view mode for the next visit. */
export function setStoredInstanceView(mode: InstanceViewMode): void {
  try {
    localStorage.setItem(INSTANCE_VIEW_KEY, mode);
  } catch {
    // Not being able to remember the choice is not worth failing over.
  }
}
