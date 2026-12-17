// The "Screenshots" tab of the instance page: a searchable gallery of the
// pictures the game saved in the instance's screenshots folder. Tiles can be
// selected in bulk (a checkbox shows on hover) and clicking one opens the
// full-size viewer.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FolderOpen,
  LoaderCircle,
  SquareCheckBig,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { ScreenshotThumb } from "@/components/instances/ScreenshotThumb";
import { ScreenshotViewerDialog } from "@/components/instances/ScreenshotViewerDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DataTableBulkBar, DataTableToolbarSlot } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  deleteScreenshot,
  listScreenshots,
  type Screenshot,
} from "@/lib/screenshots";

interface ScreenshotsPanelProps {
  /** The instance whose screenshots are shown. */
  instance: Instance;
}

/** A date as "Dec 1, 2026". */
function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "Unknown date";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** The screenshots tab: a grid of thumbnails with search and bulk delete. */
export function ScreenshotsPanel({ instance }: ScreenshotsPanelProps) {
  const [shots, setShots] = useState<Screenshot[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** The screenshots the user picked (by file name). */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** Whether the selection mode is on (all checkboxes stay visible). */
  const [selectionMode, setSelectionMode] = useState(false);
  /** The index of the picture shown in the full-size viewer. */
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  /** The files the delete confirmation is open for. */
  const [deleteNames, setDeleteNames] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** The thumbnail that should get the focus after the next list change. */
  const [focusRequest, setFocusRequest] = useState<{ name: string; id: number } | null>(
    null,
  );
  /** Counts the focus requests, so the same thumbnail can be asked twice. */
  const focusIdRef = useRef(0);
  /** The picture buttons, so the focus can go back to a thumbnail. */
  const thumbRefs = useRef(new Map<string, HTMLButtonElement>());

  const showSkeleton = useDelayedLoading(loading);
  const requestId = useRef(0);

  /** Reloads the screenshot list (after deletes). */
  const refresh = useCallback(
    async (showSkeletonOnStart = false) => {
      const request = ++requestId.current;
      if (showSkeletonOnStart) {
        setLoading(true);
        setShots(null);
      }
      setError(null);
      try {
        const list = await listScreenshots(instance.id);
        if (request === requestId.current) setShots(list);
      } catch (err: unknown) {
        if (request === requestId.current) setError(String(err));
      } finally {
        if (showSkeletonOnStart && request === requestId.current) setLoading(false);
      }
    },
    [instance.id],
  );

  // Load once when the tab is shown.
  useEffect(() => {
    void refresh(true);
  }, [refresh]);

  // Move the focus to the requested thumbnail once it is on the page.
  useEffect(() => {
    if (focusRequest === null) return;
    const button = thumbRefs.current.get(focusRequest.name);
    // The tile may still be outside the visible area, so try again after the
    // next list change.
    if (button === undefined) return;
    button.focus();
    setFocusRequest(null);
  }, [focusRequest, shots]);

  // The selection mode is on while the user picked something, even if the
  // "Select" button was not pressed.
  const selecting = selectionMode || selected.size > 0;

  const filteredShots = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (shots ?? []).filter(
      (shot) => needle === "" || shot.name.toLowerCase().includes(needle),
    );
  }, [shots, query]);

  // Drop selected names that are no longer in the list after a refresh.
  useEffect(() => {
    if (shots === null) return;
    setSelected((current) => {
      if (current.size === 0) return current;
      const names = new Set(shots.map((shot) => shot.name));
      const next = new Set(Array.from(current).filter((name) => names.has(name)));
      return next.size === current.size ? current : next;
    });
  }, [shots]);

  /** Adds or removes one screenshot from the selection. */
  function toggleSelect(screenshot: Screenshot) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(screenshot.name)) {
        next.delete(screenshot.name);
      } else {
        next.add(screenshot.name);
      }
      return next;
    });
  }

  /** Turns the selection mode on or off. */
  function toggleSelectionMode() {
    if (selecting) {
      setSelectionMode(false);
      setSelected(new Set());
    } else {
      setSelectionMode(true);
    }
  }

  /** Opens the screenshots folder in the file manager. */
  async function handleOpenFolder() {
    try {
      await openInstancePath(instance.id, "minecraft/screenshots");
    } catch (err: unknown) {
      toast.error("Could not open the screenshots folder", { description: String(err) });
    }
  }

  /** Opens the full-size viewer on one screenshot. */
  function openViewer(screenshot: Screenshot) {
    const index = shots?.findIndex((shot) => shot.name === screenshot.name) ?? -1;
    if (index >= 0) setViewerIndex(index);
  }

  /** Asks for the focus to move to a thumbnail. */
  function requestFocus(name: string | undefined) {
    if (name === undefined) return;
    focusIdRef.current += 1;
    setFocusRequest({ name, id: focusIdRef.current });
  }

  /** Closes the viewer and puts the focus back on the thumbnail. */
  function closeViewer() {
    const name = viewerIndex === null ? undefined : shots?.[viewerIndex]?.name;
    setViewerIndex(null);
    requestFocus(name);
  }

  /** Deletes the files of the delete confirmation for good. */
  async function handleDelete() {
    if (deleteNames === null) return;
    const names = deleteNames;
    setDeleting(true);
    const failed: string[] = [];
    for (const name of names) {
      try {
        await deleteScreenshot(instance.id, name);
      } catch {
        failed.push(name);
      }
    }
    setDeleting(false);
    if (failed.length > 0) {
      toast.error(`Could not delete ${failed.length} of ${names.length} screenshots`, {
        description: failed.join(", "),
      });
      return;
    }
    toast.success(
      names.length === 1
        ? `Deleted “${names[0]}”`
        : `Deleted ${names.length} screenshots`,
    );
    setDeleteNames(null);
    setSelected((current) => {
      const next = new Set(current);
      for (const name of names) next.delete(name);
      return next;
    });
    setSelectionMode(false);
    // The picture that took the deleted one's place gets the focus.
    if (names.length === 1 && shots !== null) {
      const index = shots.findIndex((shot) => shot.name === names[0]);
      if (index >= 0) {
        const remaining = shots.filter((shot) => shot.name !== names[0]);
        requestFocus(remaining[Math.min(index, remaining.length - 1)]?.name);
      }
    }
    await refresh();
  }

  const showGallery =
    !showSkeleton &&
    error === null &&
    shots !== null &&
    shots.length > 0 &&
    filteredShots.length > 0;

  let footerText = "Loading screenshots";
  if (!loading && !showSkeleton) {
    if (error !== null) {
      footerText = "Screenshots not loaded";
    } else if (shots === null) {
      footerText = "Loading screenshots";
    } else if (shots.length === 0) {
      footerText = "0 screenshots";
    } else if (filteredShots.length === 0) {
      footerText = `0 of ${shots.length} screenshots`;
    } else {
      footerText = `Showing 1 to ${filteredShots.length} of ${shots.length} screenshots`;
    }
  }

  const toolbar = (
    <div className="flex h-10 w-full min-w-0 items-center gap-2">
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="screenshots"
        disabled={shots !== null && shots.length === 0}
        className="min-w-0 flex-1"
      />
      <Button
        type="button"
        variant="secondary"
        className="px-3"
        onClick={toggleSelectionMode}
        aria-pressed={selecting}
      >
        <SquareCheckBig strokeWidth={1.75} aria-hidden />
        <span className="shots-select-label">
          {selecting ? "Cancel selection" : "Select"}
        </span>
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="px-3"
        onClick={() => void handleOpenFolder()}
      >
        <FolderOpen strokeWidth={1.75} aria-hidden />
        <span className="shots-folder-label">Open folder</span>
      </Button>
    </div>
  );

  const bulk = (
    <DataTableBulkBar
      count={selected.size}
      onClear={() => {
        if (deleting) return;
        setSelected(new Set());
        setSelectionMode(false);
      }}
      className="min-w-0"
    >
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={deleting}
        onClick={() => setDeleteNames([...selected])}
      >
        <Trash2 strokeWidth={1.75} aria-hidden />
        Delete selected
      </Button>
    </DataTableBulkBar>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <h2 className="shrink-0 text-title font-medium text-foreground">Screenshots</h2>

      <div className="shrink-0">
        <DataTableToolbarSlot
          showBulk={selected.size > 0}
          toolbar={toolbar}
          bulk={bulk}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {showSkeleton ? (
          <ScreenshotsSkeleton />
        ) : loading && shots === null && error === null ? (
          <div aria-busy="true" className="min-h-48" />
        ) : error !== null ? (
          <ErrorState
            message="Couldn't read the screenshots folder."
            details={error}
            onRetry={() => void refresh(true)}
            className="min-h-48"
          />
        ) : shots === null ? (
          <div aria-busy="true" className="min-h-48" />
        ) : shots.length === 0 ? (
          <EmptyState
            title="No screenshots yet"
            description="Screenshots taken in game appear here."
            action={{ label: "Open folder", onClick: () => void handleOpenFolder() }}
            className="min-h-48"
          />
        ) : filteredShots.length === 0 ? (
          <EmptyState
            title={`No screenshots match “${query.trim()}”`}
            description="Try a different file name or clear the search."
            action={{
              label: "Clear search",
              onClick: () => setQuery(""),
              variant: "secondary",
            }}
            className="min-h-48"
          />
        ) : showGallery ? (
          <div className="shots-grid">
            {filteredShots.map((screenshot) => (
              <div key={screenshot.name} className="flex min-w-0 flex-col gap-2">
                <ScreenshotThumb
                  instanceId={instance.id}
                  screenshot={screenshot}
                  selected={selected.has(screenshot.name)}
                  showCheckbox={selecting}
                  onToggleSelect={toggleSelect}
                  onOpen={openViewer}
                  buttonRef={(element) => {
                    if (element === null) {
                      thumbRefs.current.delete(screenshot.name);
                    } else {
                      thumbRefs.current.set(screenshot.name, element);
                    }
                  }}
                />
                <div className="min-w-0">
                  <p className="truncate text-secondary text-foreground">
                    {screenshot.name}
                  </p>
                  <p className="truncate text-meta text-muted-foreground">
                    {formatDate(screenshot.modified)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <p
        role="status"
        aria-live="polite"
        className="shrink-0 text-meta text-muted-foreground"
      >
        {footerText}
      </p>

      {/* The full-size viewer. */}
      {viewerIndex !== null && shots !== null && (
        <ScreenshotViewerDialog
          screenshots={shots}
          index={viewerIndex}
          instanceId={instance.id}
          onIndexChange={setViewerIndex}
          onClose={closeViewer}
          onDelete={(screenshot) => {
            // The viewer closes first, so only the confirmation is open.
            setViewerIndex(null);
            setDeleteNames([screenshot.name]);
          }}
        />
      )}

      {/* The delete confirmation (one picture or many at once). */}
      <AlertDialog
        open={deleteNames !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteNames(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteNames !== null && deleteNames.length === 1
                ? `Delete screenshot “${deleteNames[0]}”?`
                : `Delete ${deleteNames?.length ?? 0} screenshots?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteNames !== null && deleteNames.length === 1
                ? "This permanently removes the file from this instance. This action cannot be undone."
                : `This permanently removes ${deleteNames?.length ?? 0} files from this instance. This action cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={deleting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                // Keep the dialog open until the deletion finished or failed.
                event.preventDefault();
                void handleDelete();
              }}
            >
              {deleting ? (
                <>
                  <LoaderCircle
                    className="animate-spin"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  Deleting…
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Skeleton tiles shaped like the gallery, shown while the list loads. */
function ScreenshotsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="shots-skeleton"
    >
      <span className="sr-only">Loading screenshots</span>
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="flex min-w-0 flex-col gap-2" aria-hidden>
          <div className="skeleton aspect-video w-full rounded-md" />
          <div className="skeleton h-3.5 w-3/4 rounded" />
          <div className="skeleton h-2.5 w-1/2 rounded" />
        </div>
      ))}
    </div>
  );
}
