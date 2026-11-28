// One screenshot tile in the gallery: the picture itself, a checkbox for the
// selection mode and the file name on a small caption bar.

import { useEffect, useState } from "react";
import { ImageOff, LoaderCircle } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "cn";

import { readScreenshotCached, type Screenshot } from "@/lib/screenshots";

interface ScreenshotThumbProps {
  /** The instance the screenshot belongs to. */
  instanceId: string;
  /** The screenshot this tile shows. */
  screenshot: Screenshot;
  /** Whether this screenshot is part of the selection. */
  selected: boolean;
  /** Whether the selection checkboxes stay visible (not only on hover). */
  showCheckbox: boolean;
  /** Called when the checkbox is clicked. */
  onToggleSelect: (screenshot: Screenshot) => void;
  /** Called when the picture itself is clicked. */
  onOpen: (screenshot: Screenshot) => void;
  /** Receives the picture button, so the panel can restore the focus. */
  buttonRef?: (element: HTMLButtonElement | null) => void;
}

/** A screenshot tile with a hover checkbox and the file name. */
export function ScreenshotThumb({
  instanceId,
  screenshot,
  selected,
  showCheckbox,
  onToggleSelect,
  onOpen,
  buttonRef,
}: ScreenshotThumbProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  // Fetch the picture data when the tile mounts. The data is cached, so
  // scrolling back and forth does not read the file again.
  useEffect(() => {
    let cancelled = false;
    readScreenshotCached(instanceId, screenshot.name)
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        // A picture that cannot be read shows a small placeholder instead of
        // an empty box.
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [instanceId, screenshot.name]);

  return (
    <div className="group relative aspect-video overflow-hidden rounded-md border border-border bg-surface-container transition-state hover:border-link/50">
      {dataUrl !== null ? (
        <button
          ref={buttonRef}
          type="button"
          onClick={() => onOpen(screenshot)}
          className="absolute inset-0 size-full cursor-zoom-in"
          title={`Open ${screenshot.name}`}
          aria-label={`Open ${screenshot.name}`}
        >
          <img
            src={dataUrl}
            alt={screenshot.name}
            className="size-full object-cover"
            // The browser decodes the picture only when it is really needed.
            loading="lazy"
            decoding="async"
          />
        </button>
      ) : (
        <div className="flex size-full items-center justify-center">
          {failed ? (
            <ImageOff className="size-4 text-muted-foreground" aria-hidden />
          ) : (
            <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-hidden />
          )}
        </div>
      )}

      {/* Selection checkbox: it shows on hover and stays while selecting. */}
      <div
        className={cn(
          "absolute top-2 left-2 transition-state focus-within:opacity-100",
          showCheckbox ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
      >
        <Checkbox
          checked={selected}
          onCheckedChange={(checked) => {
            // "indeterminate" never happens here, so every change flips the
            // screenshot in or out of the selection.
            if (checked !== "indeterminate") onToggleSelect(screenshot);
          }}
          aria-label={`Select ${screenshot.name}`}
          className="bg-background/80"
        />
      </div>

      {/* The file name on a small caption bar. */}
      <p
        className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-background/90 px-1.5 py-1 text-[11px] leading-4 text-foreground"
        title={screenshot.name}
      >
        {screenshot.name}
      </p>
    </div>
  );
}
