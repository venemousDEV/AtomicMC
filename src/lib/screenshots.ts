// Typed wrappers around the screenshot Tauri commands (list / read / delete).
// Callers should always go through this module instead of calling `invoke`
// directly. Screenshots live in the instance's `minecraft/screenshots` folder.

import { invoke } from "@tauri-apps/api/core";

/** One screenshot found in the instance's screenshots folder. */
export interface Screenshot {
  /** File name (e.g. "2026-11-14_10.30.00.png"). */
  name: string;
  /** File size, in bytes. */
  size: number;
  /** Modification time, ms since epoch (0 when unknown). */
  modified: number;
}

/** Lists the screenshots of one instance, newest first. */
export function listScreenshots(instanceId: string): Promise<Screenshot[]> {
  return invoke<Screenshot[]>("list_screenshots", { instanceId });
}

/** Returns one screenshot as a data: URL for an <img> element. */
export function readScreenshot(instanceId: string, name: string): Promise<string> {
  return invoke<string>("read_screenshot", { instanceId, name });
}

/**
 * How many picture data URLs are kept in memory. The gallery only shows the
 * visible rows, so this is a small window — but it must be big enough that
 * scrolling up and down does not fetch the same picture again.
 */
const THUMBNAIL_CACHE_SIZE = 60;

/** Cached picture data URLs, oldest first (the first entry is dropped next). */
const thumbnailCache = new Map<string, string>();

/** Returns the cache key for one screenshot of one instance. */
function cacheKey(instanceId: string, name: string): string {
  return `${instanceId}/${name}`;
}

/**
 * Returns one screenshot as a data: URL, reusing a recently loaded picture.
 *
 * Reading a screenshot copies the whole file into the webview, which is slow
 * and uses a lot of memory. The gallery scrolls through many pictures, so
 * keeping the last few around avoids loading them again.
 */
export function readScreenshotCached(instanceId: string, name: string): Promise<string> {
  const key = cacheKey(instanceId, name);
  const cached = thumbnailCache.get(key);
  if (cached !== undefined) {
    // Move it to the end so it is dropped later than the older entries.
    thumbnailCache.delete(key);
    thumbnailCache.set(key, cached);
    return Promise.resolve(cached);
  }

  return readScreenshot(instanceId, name).then((url) => {
    thumbnailCache.set(key, url);
    while (thumbnailCache.size > THUMBNAIL_CACHE_SIZE) {
      const oldest = thumbnailCache.keys().next();
      if (oldest.done) break;
      thumbnailCache.delete(oldest.value);
    }
    return url;
  });
}

/** Forgets the cached picture of one screenshot (after it was deleted). */
export function forgetScreenshot(instanceId: string, name: string): void {
  thumbnailCache.delete(cacheKey(instanceId, name));
}

/** Deletes one screenshot for good. */
export function deleteScreenshot(instanceId: string, name: string): Promise<void> {
  return invoke<void>("delete_screenshot", { instanceId, name }).then(() => {
    // The file is gone, so its cached copy must go too.
    forgetScreenshot(instanceId, name);
  });
}
