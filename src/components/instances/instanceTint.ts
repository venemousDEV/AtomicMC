// Stable per-instance tint and View Transition names. The tint is picked by
// hashing the instance id so a card keeps the same color across restarts.

/** The six shared tint roles from DESIGN.md. */
export type InstanceTint = 1 | 2 | 3 | 4 | 5 | 6;

/** Picks tint-1 .. tint-6 from the instance id (FNV-1a hash). */
export function instanceTint(id: string): InstanceTint {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (((hash >>> 0) % 6) + 1) as InstanceTint;
}

/** Makes an instance id safe to use inside a CSS view-transition-name. */
function safeTransitionId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, "-");
  return cleaned === "" ? "instance" : cleaned;
}

/** View Transition name for the tinted icon tile. */
export function instanceTileTransitionName(id: string): string {
  return `inst-tile-${safeTransitionId(id)}`;
}

/** View Transition name for the instance name. */
export function instanceNameTransitionName(id: string): string {
  return `inst-name-${safeTransitionId(id)}`;
}
