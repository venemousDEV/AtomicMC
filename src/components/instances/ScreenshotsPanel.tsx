// The "Screenshots" tab of the instance page: a gallery of the pictures the
// game saved in the instance's screenshots folder, grouped by the day they
// were taken. The tiles can be selected in bulk (a checkbox shows on hover)
// and clicking a picture opens the full-size viewer.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FolderOpen,
  LoaderCircle,
  RefreshCw,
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
import { VirtualList } from "@/components/ui/virtual-list";
import { cn } from "cn";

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

/** One day of screenshots under one date header. */
interface ScreenshotGroup {
  /** The day as "yyyy-mm-dd", used to tell the groups apart. */
  key: string;
  /** The header text, e.g. "Today — Nov 17, 2026". */
  title: string;
  /** The screenshots of that day, newest first. */
  shots: Screenshot[];
}

/** The date part of a timestamp as "yyyy-mm-dd" (local time). */
function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** A date as "Nov 17, 2026". */
function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** The header of a day: "Today", "Yesterday" or the plain date. */
function groupTitle(date: Date, now: Date): string {
  const today = dateKey(now);
  const yesterday = dateKey(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1),
  );
  const key = dateKey(date);
  if (key === today) return `Today — ${formatDate(date)}`;
  if (key === yesterday) return `Yesterday — ${formatDate(date)}`;
  return formatDate(date);
}

/** Splits the screenshots (newest first) into one group per day. */
function groupByDate(shots: Screenshot[], now = new Date()): ScreenshotGroup[] {
  const groups: ScreenshotGroup[] = [];
  for (const shot of shots) {
    const date = new Date(shot.modified);
    const key = dateKey(date);
    let group = groups.length > 0 ? groups[groups.length - 1] : undefined;
    if (group === undefined || group.key !== key) {
      group = { key, title: groupTitle(date, now), shots: [] };
      groups.push(group);
    }
    group.shots.push(shot);
  }
  return groups;
}

/** The screenshots tab: a grid of thumbnails grouped by day. */
export function ScreenshotsPanel({ instance }: ScreenshotsPanelProps) {
  const [shots, setShots] = useState<Screenshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  /** Reloads the screenshot list (after deletes). */
  const refresh = useCallback(
    async (showSkeleton = false) => {
      if (showSkeleton) setShots(null);
      setError(null);
      try {
        setShots(await listScreenshots(instance.id));
      } catch (err: unknown) {
        setError(String(err));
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

  const groups = useMemo(() => (shots === null ? [] : groupByDate(shots)), [shots]);
  // The selection mode is on while the user picked something, even if the
  // "Select" button was not pressed.
  const selecting = selectionMode || selected.size > 0;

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

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Top bar: the selection button, the folder action and the bulk delete. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={toggleSelectionMode}
            aria-pressed={selecting}
            className={cn(
              selecting && "relative border-primary/40 bg-primary/10 text-link",
            )}
          >
            {/* The 3px bar shows the selection without relying on color. */}
            {selecting && (
              <span
                aria-hidden
                className="absolute inset-y-1.5 left-0 w-[3px] rounded-[2px] bg-link"
              />
            )}
            <SquareCheckBig />
            {selected.size > 0 ? `${selected.size} selected` : "Select"}
          </Button>
          <Button variant="secondary" onClick={() => void handleOpenFolder()}>
            <FolderOpen />
            Open folder
          </Button>
        </div>

        {selected.size > 0 ? (
          <Button
            variant="destructive"
            onClick={() => setDeleteNames([...selected])}
          >
            <Trash2 />
            Delete selected ({selected.size})
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => void refresh()}
            aria-label="Refresh the gallery"
            title="Refresh the gallery"
          >
            <RefreshCw />
          </Button>
        )}
      </div>

      {/* The gallery: one section per day, each with a grid of thumbnails. */}
      {error !== null ? (
        <ErrorState
          message={`Could not load the screenshots. ${error}`}
          onRetry={() => void refresh(true)}
          className="m-0 flex-1"
        />
      ) : shots === null ? (
        <ScreenshotsSkeleton />
      ) : shots.length === 0 ? (
        <EmptyState
          title="No screenshots yet"
          description="Screenshots taken in game appear here."
          action={{ label: "Open folder", onClick: () => void handleOpenFolder() }}
          className="m-0 flex-1"
        />
      ) : (
        <VirtualList
          items={groups}
          getItemKey={(group) => group.key}
          estimateSize={(group) => 40 + Math.ceil(group.shots.length / 3) * 130}
          className="min-h-0 flex-1 pr-1"
          measure
          overscan={2}
          ariaLabel="Screenshots"
        >
          {(group) => (
            <section className="flex flex-col gap-2.5 pb-5">
              <div className="flex items-center justify-between border-b border-outline-variant pb-1">
                <h2 className="text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase">
                  {group.title}
                </h2>
                <span className="text-[11px] leading-4 text-muted-foreground tabular-nums">
                  {group.shots.length} screenshot{group.shots.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {group.shots.map((screenshot) => (
                  <ScreenshotThumb
                    key={screenshot.name}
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
                ))}
              </div>
            </section>
          )}
        </VirtualList>
      )}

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
                ? `Delete screenshot '${deleteNames[0]}'?`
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
                  <LoaderCircle className="animate-spin" />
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

/** Skeleton rows shaped like the gallery, shown while the list loads. */
function ScreenshotsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-hidden"
    >
      <span className="sr-only">Loading screenshots</span>
      {[0, 1].map((group) => (
        <div key={group} className="flex flex-col gap-2.5">
          <div className="skeleton h-3 w-40 animate-pulse rounded bg-surface-variant" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: group === 0 ? 4 : 3 }).map((_, index) => (
              <div
                key={index}
                className="skeleton aspect-video w-full animate-pulse rounded-md bg-surface-variant"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
