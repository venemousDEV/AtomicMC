// The "Screenshots" tab of the instance settings dialog: a gallery of the
// pictures the game saved in the instance's screenshots folder. Thumbnails
// are loaded through a data: URL each, clicking opens the picture with the
// system viewer, and each picture has a delete button.

import { useCallback, useEffect, useState } from "react";
import { FolderOpen, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  deleteScreenshot,
  listScreenshots,
  readScreenshot,
  type Screenshot,
} from "@/lib/screenshots";

interface ScreenshotsPanelProps {
  /** The instance whose screenshots are shown. */
  instance: Instance;
}

/** Loads and shows one screenshot thumbnail on its own. */
function ScreenshotThumb({
  instanceId,
  screenshot,
  onDelete,
  busy,
}: {
  instanceId: string;
  screenshot: Screenshot;
  onDelete: (screenshot: Screenshot) => void;
  busy: boolean;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  // Fetch the picture data when the thumbnail mounts.
  useEffect(() => {
    let cancelled = false;
    readScreenshot(instanceId, screenshot.name)
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch((err: unknown) => {
        if (!cancelled) toast.error(`Could not load ${screenshot.name}`, { description: String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [instanceId, screenshot.name]);

  return (
    <div className="group relative overflow-hidden rounded-md border">
      {dataUrl !== null ? (
        // Clicking opens the file with the system's default image viewer.
        <button
          type="button"
          onClick={() =>
            void openInstancePath(instanceId, `minecraft/screenshots/${screenshot.name}`)
          }
          className="block w-full cursor-zoom-in"
          title={`Open ${screenshot.name}`}
        >
          <img src={dataUrl} alt={screenshot.name} className="w-full object-cover" />
        </button>
      ) : (
        <div className="flex h-32 items-center justify-center">
          <LoaderCircle className="text-muted-foreground animate-spin" />
        </div>
      )}
      <Button
        size="sm"
        variant="secondary"
        className="absolute top-1 right-1 opacity-0 transition-opacity group-hover:opacity-100"
        onClick={() => onDelete(screenshot)}
        disabled={busy}
        aria-label={`Delete ${screenshot.name}`}
      >
        <Trash2 />
      </Button>
      <p className="text-muted-foreground truncate px-2 py-1 text-xs" title={screenshot.name}>
        {screenshot.name}
      </p>
    </div>
  );
}

/** The screenshots tab: a grid of thumbnails with open and delete actions. */
export function ScreenshotsPanel({ instance }: ScreenshotsPanelProps) {
  const [shots, setShots] = useState<Screenshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  /** The screenshot whose delete is currently running. */
  const [busyName, setBusyName] = useState<string | null>(null);

  /** Reloads the screenshot list (after deletes). */
  const refresh = useCallback(async () => {
    setReloading(true);
    try {
      setShots(await listScreenshots(instance.id));
      setError(null);
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setReloading(false);
    }
  }, [instance.id]);

  // Load once when the tab is shown.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Deletes one screenshot for good. */
  async function handleDelete(screenshot: Screenshot) {
    setBusyName(screenshot.name);
    try {
      await deleteScreenshot(instance.id, screenshot.name);
      toast.success(`Deleted “${screenshot.name}”`);
      await refresh();
    } catch (err: unknown) {
      toast.error(`Could not delete ${screenshot.name}`, { description: String(err) });
    } finally {
      setBusyName(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          Press <code>F2</code> in game to take screenshots.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openInstancePath(instance.id, "minecraft/screenshots")}
            aria-label="Open the screenshots folder"
          >
            <FolderOpen />
            Open folder
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refresh()}
            disabled={reloading}
            aria-label="Refresh the gallery"
          >
            {reloading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
            Refresh
          </Button>
        </div>
      </div>

      {error !== null && (
        <div className="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3">
          <p className="text-destructive text-sm">Loading the screenshots failed: {error}</p>
          <Button size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {shots !== null && error === null && shots.length === 0 && (
        <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
          No screenshots yet.
        </p>
      )}

      {shots !== null && shots.length > 0 && (
        <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto rounded-md">
          {shots.map((screenshot) => (
            <ScreenshotThumb
              key={screenshot.name}
              instanceId={instance.id}
              screenshot={screenshot}
              onDelete={(shot) => void handleDelete(shot)}
              busy={busyName === screenshot.name}
            />
          ))}
        </div>
      )}
    </div>
  );
}
