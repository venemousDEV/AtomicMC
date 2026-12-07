// The "Worlds" tab of the instance page: lists the worlds in the instance's
// saves folder with their picture, name, game mode, last-played time and
// size, plus backup, open-folder and delete actions.

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  FolderOpen,
  FolderSymlink,
  Globe,
  LoaderCircle,
  Play,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FramedTable } from "@/components/instances/FramedTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VirtualList } from "@/components/ui/virtual-list";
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
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  backupWorld,
  deleteWorld,
  formatWorldSize,
  listWorlds,
  readWorldIcon,
  type World,
} from "@/lib/worlds";
import { cn } from "cn";

/** The column template shared by the header and every row. Below the `lg`
 *  window width the "Last played" and "Size" columns hide, so the table still
 *  fits at the 900px minimum window size without clipping the row actions. */
const TABLE_COLUMNS =
  "grid-cols-[40px_minmax(0,1fr)_90px_130px] lg:grid-cols-[40px_minmax(0,1fr)_90px_110px_80px_130px]";
/** Cells that only exist in the wide (lg) column template. */
const WIDE_ONLY_CELL = "hidden lg:block";

interface WorldsPanelProps {
  /** The instance whose worlds are listed. */
  instance: Instance;
  /** Starts the game (used by the empty state's Play button). */
  onPlay: () => void;
  /** Whether the game is currently starting. */
  playing: boolean;
}

/** The worlds tab: one row per world with its actions. */
export function WorldsPanel({ instance, onPlay, playing }: WorldsPanelProps) {
  const [worlds, setWorlds] = useState<World[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** The world whose backup/delete is currently running. */
  const [busyFolder, setBusyFolder] = useState<string | null>(null);
  /** The world the delete confirmation dialog is open for. */
  const [deleting, setDeleting] = useState<World | null>(null);

  /** Reloads the world list (after deletes). */
  const refresh = useCallback(
    async (showSkeleton = false) => {
      if (showSkeleton) setWorlds(null);
      setError(null);
      try {
        setWorlds(await listWorlds(instance.id));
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

  /** Zips the world into the instance's backups folder. */
  async function handleBackup(world: World) {
    setBusyFolder(world.folder);
    try {
      const file = await backupWorld(instance.id, world.folder);
      toast.success(`Backed up “${world.name}”`, {
        description: `Saved as backups/${file}`,
      });
    } catch (err: unknown) {
      toast.error(`Could not back up ${world.name}`, { description: String(err) });
    } finally {
      setBusyFolder(null);
    }
  }

  /** Opens the saves folder in the file manager. */
  async function handleOpenSavesFolder() {
    try {
      await openInstancePath(instance.id, "minecraft/saves");
    } catch (err: unknown) {
      toast.error("Could not open the saves folder", { description: String(err) });
    }
  }

  /** Opens one world's folder in the file manager. */
  async function handleOpenWorldFolder(world: World) {
    try {
      await openInstancePath(instance.id, `minecraft/saves/${world.folder}`);
    } catch (err: unknown) {
      toast.error(`Could not open the folder of ${world.name}`, {
        description: String(err),
      });
    }
  }

  /** Deletes the world folder for good (after the confirm dialog). */
  async function handleDelete(world: World) {
    setBusyFolder(world.folder);
    try {
      await deleteWorld(instance.id, world.folder);
      toast.success(`Deleted world “${world.name}”`);
      setDeleting(null);
      await refresh();
    } catch (err: unknown) {
      toast.error(`Could not delete ${world.name}`, { description: String(err) });
    } finally {
      setBusyFolder(null);
    }
  }

  const needle = query.trim().toLowerCase();
  const filteredWorlds = (worlds ?? []).filter(
    (world) =>
      needle === "" ||
      world.name.toLowerCase().includes(needle) ||
      world.folder.toLowerCase().includes(needle),
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Header row: filter box + the saves folder action. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="relative w-64 max-w-full">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter worlds..."
            aria-label="Filter worlds"
            className="pl-8"
            disabled={worlds !== null && worlds.length === 0}
          />
        </div>

        <Button variant="secondary" onClick={() => void handleOpenSavesFolder()}>
          <FolderSymlink />
          Open saves folder
        </Button>
      </div>

      {/* The one framed table: header stays, the body swaps by state. */}
      <FramedTable
        template={TABLE_COLUMNS}
        headers={[
          { label: "" },
          { label: "World" },
          { label: "Mode" },
          { label: "Last Played", className: WIDE_ONLY_CELL },
          { label: "Size", className: WIDE_ONLY_CELL },
          { label: "Actions", className: "pr-2 text-right" },
        ]}
      >
        {error !== null ? (
          <ErrorState
            message={`Could not load the worlds. ${error}`}
            onRetry={() => void refresh(true)}
            className="m-4 flex-1 border-0"
          />
        ) : worlds === null ? (
          <WorldsTableSkeleton />
        ) : worlds.length === 0 ? (
          <EmptyState
            title="No worlds yet"
            description="Launch the game to create one."
            action={{
              label: "Play",
              icon: playing ? <LoaderCircle className="animate-spin" /> : <Play />,
              onClick: onPlay,
              disabled: playing,
            }}
            className="m-4 flex-1 border-0"
          />
        ) : filteredWorlds.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-[13px] leading-[18px] text-muted-foreground">
              No worlds match “{query.trim()}”.
            </p>
            <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </div>
        ) : (
          <VirtualList
            items={filteredWorlds}
            getItemKey={(world) => world.folder}
            estimateSize={() => 64}
            className="min-h-0 flex-1"
            rowClassName="border-b border-outline-variant last:border-b-0"
            measure
            ariaLabel="Worlds"
          >
            {(world) => (
              <div
                className={cn(
                  "grid items-center px-4 py-3 transition-state hover:bg-surface-container-high/40",
                  TABLE_COLUMNS,
                )}
              >
                <WorldIcon instanceId={instance.id} world={world} />

                <div className="min-w-0 pr-3">
                  <p className="truncate text-[13px] font-bold leading-[18px] text-foreground">
                    {world.name}
                  </p>
                  <p
                    className="truncate font-mono text-[11px] leading-4 text-muted-foreground"
                    title={world.folder}
                  >
                    saves/{world.folder}/
                  </p>
                </div>

                <div>
                  {world.gameMode !== null ? (
                    <Badge variant="outline" className={gameModeBadge(world.gameMode)}>
                      {world.gameMode}
                    </Badge>
                  ) : (
                    <span className="text-[12px] leading-4 text-muted-foreground">—</span>
                  )}
                </div>

                <span
                  className={cn(
                    "truncate pr-2 text-[12px] leading-4 text-muted-foreground tabular-nums",
                    WIDE_ONLY_CELL,
                  )}
                >
                  {formatLastPlayed(world.lastPlayed)}
                </span>
                <span
                  className={cn(
                    "truncate pr-2 text-[12px] leading-4 text-muted-foreground tabular-nums",
                    WIDE_ONLY_CELL,
                  )}
                >
                  {formatWorldSize(world.size)}
                </span>

                <div className="flex items-center justify-end gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => void handleBackup(world)}
                    disabled={busyFolder === world.folder}
                    aria-label={`Back up ${world.name}`}
                    title="Back up world"
                  >
                    {busyFolder === world.folder ? (
                      <LoaderCircle className="animate-spin" />
                    ) : (
                      <Archive />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => void handleOpenWorldFolder(world)}
                    aria-label={`Open the folder of ${world.name}`}
                    title="Open world folder"
                  >
                    <FolderOpen />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-destructive-text hover:bg-destructive hover:text-destructive-foreground"
                    onClick={() => setDeleting(world)}
                    aria-label={`Delete ${world.name}`}
                    title="Delete world"
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            )}
          </VirtualList>
        )}
      </FramedTable>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && busyFolder === null) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete world '{deleting?.name}'?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the world folder from this instance. This action cannot be
              undone — make a backup first if unsure.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={busyFolder !== null}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busyFolder !== null}
              onClick={(event) => {
                // Keep the dialog open until the deletion finished or errored.
                event.preventDefault();
                if (deleting !== null) void handleDelete(deleting);
              }}
            >
              {busyFolder !== null ? (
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

/**
 * The game-mode badge colors: Survival is the accent color, Creative (and
 * the other neutral modes) is a plain surface, Hardcore is destructive.
 */
function gameModeBadge(gameMode: string): string {
  if (gameMode === "Hardcore") {
    return "border-destructive-text/40 bg-destructive/20 text-destructive-text";
  }
  if (gameMode === "Survival") {
    return "border-link/40 bg-link/15 text-link";
  }
  return "border-border bg-surface-variant text-foreground";
}

/** The world's own picture (icon.png), or a neutral globe placeholder. */
function WorldIcon({ instanceId, world }: { instanceId: string; world: World }) {
  const [icon, setIcon] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readWorldIcon(instanceId, world.folder)
      .then((url) => {
        if (!cancelled && url !== "") setIcon(url);
      })
      .catch(() => {
        // A missing or unreadable icon just shows the placeholder.
        if (!cancelled) setIcon(null);
      });
    return () => {
      cancelled = true;
    };
  }, [instanceId, world.folder]);

  if (icon === null) {
    return (
      <div className="flex size-8 items-center justify-center rounded-md border border-border bg-surface-variant text-muted-foreground">
        <Globe className="size-4" aria-hidden />
      </div>
    );
  }
  return (
    <img
      src={icon}
      alt=""
      className="size-8 rounded-md border border-border object-cover"
      loading="lazy"
    />
  );
}

/** The "last played" column: a short "time ago" text or a date. */
function formatLastPlayed(lastPlayed: number | null): string {
  if (lastPlayed === null) return "Never";
  const elapsed = Date.now() - lastPlayed;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (elapsed < minute) return "Just now";
  if (elapsed < hour) {
    const minutes = Math.floor(elapsed / minute);
    return `${minutes} min ago`;
  }
  if (elapsed < day) {
    const hours = Math.floor(elapsed / hour);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  if (elapsed < 7 * day) {
    const days = Math.floor(elapsed / day);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }
  return new Date(lastPlayed).toLocaleDateString();
}

/** Skeleton rows shaped like the world table, shown while the list loads. */
function WorldsTableSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-0 flex-1 flex-col divide-y divide-outline-variant overflow-hidden"
    >
      <span className="sr-only">Loading worlds</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className={cn("grid items-center px-4 py-3", TABLE_COLUMNS)}>
          <div className="skeleton size-8 animate-pulse rounded-md bg-surface-variant" />
          <div className="flex min-w-0 flex-col gap-1.5 pr-3">
            <div className="skeleton h-3.5 w-32 max-w-full animate-pulse rounded bg-surface-variant" />
            <div className="skeleton h-2.5 w-40 max-w-full animate-pulse rounded bg-surface-variant" />
          </div>
          <div className="skeleton h-4 w-16 animate-pulse rounded-full bg-surface-variant" />
          <div
            className={cn(
              "skeleton h-3 w-20 animate-pulse rounded bg-surface-variant",
              WIDE_ONLY_CELL,
            )}
          />
          <div
            className={cn(
              "skeleton h-3 w-12 animate-pulse rounded bg-surface-variant",
              WIDE_ONLY_CELL,
            )}
          />
          <div className="skeleton ml-auto flex gap-1">
            <div className="skeleton size-6 animate-pulse rounded bg-surface-variant" />
            <div className="skeleton size-6 animate-pulse rounded bg-surface-variant" />
            <div className="skeleton size-6 animate-pulse rounded bg-surface-variant" />
          </div>
        </div>
      ))}
    </div>
  );
}
