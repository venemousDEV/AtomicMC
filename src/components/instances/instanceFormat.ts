// Small formatters shared by the instance card and list. Keeping them here
// makes both views show the same version, loader and last-played wording.

/** Human-friendly relative time from an epoch-milliseconds timestamp. */
export function formatLastPlayed(timestamp: number | null, now = Date.now()): string {
  if (timestamp === null || !Number.isFinite(timestamp)) return "Never played";

  const elapsed = Math.max(0, now - timestamp);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (elapsed < minute) return "Just now";
  if (elapsed < hour) {
    const minutes = Math.floor(elapsed / minute);
    return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  }
  if (elapsed < day) {
    const hours = Math.floor(elapsed / hour);
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  if (elapsed < 7 * day) {
    const days = Math.floor(elapsed / day);
    return days === 1 ? "Yesterday" : `${days} days ago`;
  }
  if (elapsed < 30 * day) {
    const weeks = Math.floor(elapsed / (7 * day));
    return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;
  }
  if (elapsed < 365 * day) {
    const months = Math.floor(elapsed / (30 * day));
    return months === 1 ? "1 month ago" : `${months} months ago`;
  }

  const years = Math.floor(elapsed / (365 * day));
  return years === 1 ? "1 year ago" : `${years} years ago`;
}

/** Human-friendly total play time from seconds ("3h 25m", "45m"). */
export function formatPlayTime(seconds: number): string {
  if (seconds <= 0) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m played`;
  if (minutes > 0) return `${minutes}m played`;
  return "Under a minute played";
}

/** Short loader name shown under an instance name and in the list. */
export function formatLoaderName(loader: string): string {
  switch (loader.trim().toLowerCase()) {
    case "":
    case "none":
      return "Vanilla";
    case "fabric":
      return "Fabric";
    case "quilt":
      return "Quilt";
    case "forge":
      return "Forge";
    case "neoforge":
      return "NeoForge";
    default:
      return loader.trim();
  }
}
