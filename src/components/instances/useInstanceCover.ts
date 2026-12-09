// Lazy-loads an instance's newest screenshot via src/lib/screenshots.ts and
// caches a small resized thumbnail data URL in memory so cards stay fast.

import { useEffect, useRef, useState } from "react";

import { listScreenshots, readScreenshotCached } from "@/lib/screenshots";

const MAX_CACHE_ENTRIES = 60;
const coverThumbCache = new Map<string, string | null>();
const pendingCovers = new Map<string, Promise<string | null>>();

/** Downscales a data URL to a compact thumbnail using an offscreen canvas. */
function downscaleImage(dataUrl: string, maxWidth: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth <= maxWidth || img.naturalWidth === 0) {
        resolve(dataUrl);
        return;
      }
      const scale = maxWidth / img.naturalWidth;
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function setCachedCover(key: string, value: string | null) {
  coverThumbCache.delete(key);
  coverThumbCache.set(key, value);
  while (coverThumbCache.size > MAX_CACHE_ENTRIES) {
    const oldest = coverThumbCache.keys().next();
    if (oldest.done) break;
    coverThumbCache.delete(oldest.value);
  }
}

async function fetchNewestCover(instanceId: string, maxWidth: number): Promise<string | null> {
  const key = `${instanceId}:${maxWidth}`;
  if (coverThumbCache.has(key)) {
    const hit = coverThumbCache.get(key) ?? null;
    setCachedCover(key, hit);
    return hit;
  }

  const inflight = pendingCovers.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const screenshots = await listScreenshots(instanceId);
      const newest = screenshots[0];
      if (!newest) {
        setCachedCover(key, null);
        return null;
      }
      const rawUrl = await readScreenshotCached(instanceId, newest.name);
      const thumbUrl = await downscaleImage(rawUrl, maxWidth);
      setCachedCover(key, thumbUrl);
      return thumbUrl;
    } catch {
      return null;
    } finally {
      pendingCovers.delete(key);
    }
  })();

  pendingCovers.set(key, task);
  return task;
}

/**
 * Lazily loads and caches the newest screenshot thumbnail for an instance when
 * the host element approaches the viewport.
 */
export function useInstanceCover(instanceId: string, maxWidth = 480) {
  const key = `${instanceId}:${maxWidth}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [coverUrl, setCoverUrl] = useState<string | null>(() => coverThumbCache.get(key) ?? null);
  const [loaded, setLoaded] = useState(false);

  // Reset image-loaded opacity when instance changes.
  useEffect(() => {
    const cached = coverThumbCache.get(key) ?? null;
    setCoverUrl(cached);
    setLoaded(false);
  }, [key]);

  // Observe intersection so off-screen cards stay lazy.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [instanceId]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void fetchNewestCover(instanceId, maxWidth).then((url) => {
      if (!cancelled) setCoverUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [instanceId, maxWidth, visible]);

  return {
    containerRef,
    coverUrl,
    loaded,
    onImageLoad: () => setLoaded(true),
  };
}
