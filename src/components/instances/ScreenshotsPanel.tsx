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
import { toast } from "@/components/ui/toaster";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { ScreenshotViewerDialog } from "@/components/instances/ScreenshotViewerDialog";
import HoldButton from "@/components/reactbits/HoldButton";
import Masonry, { type MasonryItem } from "@/components/reactbits/Masonry";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTableBulkBar, DataTableToolbarSlot } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { cn } from "cn";
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  deleteScreenshot,
  listScreenshots,
  readScreenshotCached,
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

/** How many screenshot files are read at the same time. */
const MAX_PARALLEL_READS = 4;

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
  /** The gallery root, so the focus can go back to a thumbnail. */
  const galleryRef = useRef<HTMLDivElement>(null);
  /** The picture data URLs per file name (and files that could not be read). */
  const [thumbs, setThumbs] = useState<
    Record<string, { url?: string; failed?: boolean }>
  >({});
  /** The files a picture has already been requested for. */
  const requestedRef = useRef(new Set<string>());
  /** Reads waiting for a free slot (thumbnails load a few at a time). */
  const pendingReads = useRef<string[]>([]);
  /** How many picture reads are in flight. */
  const activeReads = useRef(0);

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

  // The selection mode is on while the user picked something, even if the
  // "Select" button was not pressed.
  const selecting = selectionMode || selected.size > 0;

  const filteredShots = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (shots ?? []).filter(
      (shot) => needle === "" || shot.name.toLowerCase().includes(needle),
    );
  }, [shots, query]);

  // Read the picture data a few files at a time so a large folder does not
  // flood the backend. The data is cached, so clearing the search or
  // scrolling does not read a file again.
  const pumpReads = useCallback((instanceId: string) => {
    while (activeReads.current < MAX_PARALLEL_READS && pendingReads.current.length > 0) {
      const name = pendingReads.current.shift() as string;
      activeReads.current += 1;
      readScreenshotCached(instanceId, name)
        .then((url) => {
          if (!requestedRef.current.has(name)) return;
          setThumbs((current) => ({ ...current, [name]: { url } }));
        })
        .catch(() => {
          if (!requestedRef.current.has(name)) return;
          setThumbs((current) => ({ ...current, [name]: { failed: true } }));
        })
        .finally(() => {
          activeReads.current -= 1;
          pumpReads(instanceId);
        });
    }
  }, []);

  useEffect(() => {
    for (const shot of filteredShots) {
      if (requestedRef.current.has(shot.name)) continue;
      requestedRef.current.add(shot.name);
      pendingReads.current.push(shot.name);
    }
    pumpReads(instance.id);
  }, [filteredShots, instance.id, pumpReads]);

  // The gallery tiles: one per screenshot whose picture has loaded.
  const tiles = useMemo<MasonryItem[]>(
    () =>
      filteredShots.flatMap((shot) => {
        const url = thumbs[shot.name]?.url;
        if (url === undefined) return [];
        return [
          {
            id: shot.name,
            img: url,
            alt: shot.name,
            title: shot.name,
            description: formatDate(shot.modified),
          },
        ];
      }),
    [filteredShots, thumbs],
  );
  const shotsByName = useMemo(() => {
    const map = new Map<string, Screenshot>();
    for (const shot of shots ?? []) map.set(shot.name, shot);
    return map;
  }, [shots]);

  const showGallery =
    !showSkeleton &&
    error === null &&
    shots !== null &&
    shots.length > 0 &&
    filteredShots.length > 0;

  // Move the focus to the requested thumbnail once it is on the page.
  useEffect(() => {
    if (focusRequest === null) return;
    const root = galleryRef.current;
    if (root === null) return;
    const card = root.querySelector<HTMLElement>(
      `[data-id="${CSS.escape(focusRequest.name)}"] [data-card]`,
    );
    // The tile may not have a picture yet, so try again after the next list
    // or picture change.
    if (card === null) return;
    card.focus();
    setFocusRequest(null);
  }, [focusRequest, tiles, showGallery]);

  // Drop selected names that are no longer in the list after a refresh.
  useEffect(() => {
    if (shots === null) return;
    const names = new Set(shots.map((shot) => shot.name));
    for (const name of Array.from(requestedRef.current)) {
      if (!names.has(name)) requestedRef.current.delete(name);
    }
    pendingReads.current = pendingReads.current.filter((name) => names.has(name));
    setThumbs((current) => {
      const keys = Object.keys(current);
      if (keys.every((key) => names.has(key))) return current;
      const next = { ...current };
      for (const key of keys) {
        if (!names.has(key)) delete next[key];
      }
      return next;
    });
    setSelected((current) => {
      if (current.size === 0) return current;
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

  const selectedIds = useMemo(() => Array.from(selected), [selected]);
  const failedCount = filteredShots.reduce(
    (count, shot) => (thumbs[shot.name]?.failed ? count + 1 : count),
    0,
  );

  /** Reads the pictures that failed again when the user retries. */
  function retryFailedReads() {
    for (const shot of filteredShots) {
      if (!thumbs[shot.name]?.failed) continue;
      requestedRef.current.add(shot.name);
      pendingReads.current.push(shot.name);
    }
    setThumbs((current) => {
      const next = { ...current };
      for (const shot of filteredShots) {
        if (next[shot.name]?.failed) delete next[shot.name];
      }
      return next;
    });
    pumpReads(instance.id);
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
      if (failedCount > 0) {
        footerText += `, ${failedCount} could not be read`;
      }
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
          <div ref={galleryRef} className="w-full">
            {tiles.length === 0 && failedCount === filteredShots.length ? (
              <ErrorState
                message="Couldn't read these screenshots."
                details="The files may be missing or unreadable."
                onRetry={retryFailedReads}
                className="min-h-48"
              />
            ) : tiles.length === 0 ? (
              <ScreenshotsSkeleton />
            ) : (
              // React Bits Masonry: the screenshot gallery. The tiles are flat
              // (no hover zoom) and clicking one opens the viewer dialog.
              <Masonry
                items={tiles}
                columns="auto"
                columnWidth={180}
                gap={16}
                radius={8}
                duration={0.3}
                bounce={0}
                hoverEffect="none"
                captions="always"
                revealOnScroll={false}
                lightbox={false}
                draggable={false}
                selectedIds={selectedIds}
                onItemClick={(item) => {
                  const shot = shotsByName.get(String(item.id));
                  if (shot !== undefined) openViewer(shot);
                }}
                renderOverlay={(item) => {
                  const shot = shotsByName.get(String(item.id));
                  if (shot === undefined) return null;
                  return (
                    <div
                      className={cn(
                        "transition-state focus-within:opacity-100",
                        selecting
                          ? "opacity-100"
                          : "opacity-0 group-hover/item:opacity-100",
                      )}
                    >
                      <Checkbox
                        checked={selected.has(shot.name)}
                        onCheckedChange={(checked) => {
                          // "indeterminate" never happens here, so every
                          // change flips the screenshot in or out.
                          if (checked !== "indeterminate") toggleSelect(shot);
                        }}
                        aria-label={`Select ${shot.name}`}
                        className="bg-card"
                      />
                    </div>
                  );
                }}
              />
            )}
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
            <HoldButton disabled={deleting} onHold={() => void handleDelete()}>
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
            </HoldButton>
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
