// The "Worlds" side of the Worlds and servers tab: lists the worlds in the
// instance's saves folder with their picture, name, game mode, last-played
// time and size, plus backup, open-folder and delete actions.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  EllipsisVertical,
  FolderOpen,
  Globe,
  LoaderCircle,
  Play,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { WorldsServersHeader } from "@/components/instances/WorldsServersHeader";
import { formatLastPlayed } from "@/components/instances/instanceFormat";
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
import { DataTableFrame, DataTableHead, DataTableRow } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { VirtualList } from "@/components/ui/virtual-list";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  backupWorld,
  deleteWorld,
  formatWorldSize,
  listWorlds,
  readWorldIcon,
  type World,
} from "@/lib/worlds";

interface WorldsPanelProps {
  /** The instance whose worlds are listed. */
  instance: Instance;
  /** Starts the game (used by the empty state's Play button). */
  onPlay: () => void;
  /** Whether the game is currently starting. */
  playing: boolean;
}

/** The worlds side of the Worlds and servers tab. */
export function WorldsPanel({ instance, onPlay, playing }: WorldsPanelProps) {
  const [worlds, setWorlds] = useState<World[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** The world whose backup/delete is currently running. */
  const [busyFolder, setBusyFolder] = useState<string | null>(null);
  /** The world the delete confirmation dialog is open for. */
  const [deleting, setDeleting] = useState<World | null>(null);

  const showSkeleton = useDelayedLoading(loading);
  const requestId = useRef(0);

  /** Reloads the world list (after deletes). */
  const refresh = useCallback(
    async (showSkeletonOnStart = false) => {
      const request = ++requestId.current;
      if (showSkeletonOnStart) {
        setLoading(true);
        setWorlds(null);
      }
      setError(null);
      try {
        const list = await listWorlds(instance.id);
        if (request === requestId.current) setWorlds(list);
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

  const showTable =
    !showSkeleton &&
    error === null &&
    worlds !== null &&
    worlds.length > 0 &&
    filteredWorlds.length > 0;

  let footerText = "Loading worlds";
  if (!loading && !showSkeleton) {
    if (error !== null) {
      footerText = "Worlds not loaded";
    } else if (worlds === null) {
      footerText = "Loading worlds";
    } else if (worlds.length === 0) {
      footerText = "0 worlds";
    } else if (filteredWorlds.length === 0) {
      footerText = `0 of ${worlds.length} worlds`;
    } else {
      footerText = `Showing 1 to ${filteredWorlds.length} of ${worlds.length} worlds`;
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <WorldsServersHeader instanceId={instance.id} active="worlds" />

      <div className="flex h-10 shrink-0 flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="worlds"
          disabled={worlds !== null && worlds.length === 0}
          className="min-w-48 flex-1"
        />
        <Button
          type="button"
          variant="secondary"
          className="px-3"
          onClick={() => void handleOpenSavesFolder()}
        >
          <FolderOpen strokeWidth={1.75} aria-hidden />
          Open folder
        </Button>
      </div>

      <DataTableFrame className="worlds-frame min-h-0 flex-1">
        {showSkeleton ? (
          <WorldsTableSkeleton />
        ) : loading && worlds === null && error === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : error !== null ? (
          <ErrorState
            message="Couldn't read the saves folder. The list may be out of date."
            details={error}
            onRetry={() => void refresh(true)}
            className="flex-1 border-0"
          />
        ) : worlds === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : worlds.length === 0 ? (
          <EmptyState
            title="No worlds yet"
            description="Launch the game to create one."
            action={{
              label: playing ? "Starting…" : "Play",
              icon: playing ? (
                <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
              ) : (
                <Play strokeWidth={1.75} aria-hidden />
              ),
              onClick: onPlay,
              disabled: playing,
            }}
            className="flex-1"
          />
        ) : filteredWorlds.length === 0 ? (
          <EmptyState
            title={`No worlds match “${query.trim()}”`}
            description="Try a different name or clear the search."
            action={{
              label: "Clear search",
              onClick: () => setQuery(""),
              variant: "secondary",
            }}
            className="flex-1"
          />
        ) : showTable ? (
          <>
            <DataTableHead className="worlds-grid">
              <span aria-hidden />
              <span className="truncate">World</span>
              <span className="worlds-col-meta truncate">Last played</span>
              <span className="worlds-col-meta truncate">Size</span>
              <span aria-hidden />
              <span aria-hidden />
            </DataTableHead>
            <VirtualList
              items={filteredWorlds}
              getItemKey={(world) => world.folder}
              estimateSize={() => 64}
              className="min-h-0 flex-1"
              ariaLabel="Worlds"
            >
              {(world) => {
                const busy = busyFolder === world.folder;
                return (
                  <DataTableRow
                    className="worlds-grid dt-row-grid"
                    removing={busy && deleting?.folder === world.folder}
                  >
                    <WorldIcon instanceId={instance.id} world={world} />

                    <div className="min-w-0">
                      <p className="truncate text-body font-medium text-foreground">
                        {world.name}
                      </p>
                      <p className="dt-secondary truncate text-meta text-muted-foreground">
                        {world.gameMode ?? "Unknown mode"}
                      </p>
                    </div>

                    <span className="worlds-col-meta dt-cell tabular-nums">
                      {formatLastPlayed(world.lastPlayed)}
                    </span>
                    <span className="worlds-col-meta dt-cell tabular-nums">
                      {formatWorldSize(world.size)}
                    </span>

                    <div className="flex justify-end">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => void handleOpenWorldFolder(world)}
                            aria-label={`Open the folder of ${world.name}`}
                          >
                            <FolderOpen strokeWidth={1.75} aria-hidden />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">Open world folder</TooltipContent>
                      </Tooltip>
                    </div>

                    <div className="flex justify-end">
                      <DropdownMenu>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={busy}
                                aria-label={`${world.name} actions`}
                              >
                                {busy && deleting?.folder !== world.folder ? (
                                  <LoaderCircle
                                    className="animate-spin"
                                    strokeWidth={1.75}
                                    aria-hidden
                                  />
                                ) : (
                                  <EllipsisVertical strokeWidth={1.75} aria-hidden />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                          </TooltipTrigger>
                          <TooltipContent side="bottom">More actions</TooltipContent>
                        </Tooltip>
                        <DropdownMenuContent align="end" className="min-w-44">
                          <DropdownMenuItem
                            disabled={busy}
                            onSelect={() => void handleBackup(world)}
                          >
                            <Archive strokeWidth={1.75} aria-hidden />
                            Back up world
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={busy}
                            onSelect={() => setDeleting(world)}
                          >
                            <Trash2 strokeWidth={1.75} aria-hidden />
                            Delete world
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </DataTableRow>
                );
              }}
            </VirtualList>
          </>
        ) : null}
      </DataTableFrame>

      <p
        role="status"
        aria-live="polite"
        className="shrink-0 text-meta text-muted-foreground"
      >
        {footerText}
      </p>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && busyFolder === null) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete world “{deleting?.name}”?</AlertDialogTitle>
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
      <span
        className="flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground"
        aria-hidden
      >
        <Globe className="size-5" strokeWidth={1.75} />
      </span>
    );
  }
  return (
    <img
      src={icon}
      alt=""
      className="size-10 rounded-md border border-border object-cover"
      loading="lazy"
    />
  );
}

/** Skeleton rows shaped like the world table, shown while the list loads. */
function WorldsTableSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <span className="sr-only">Loading worlds</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="dt-row worlds-grid dt-row-grid"
          aria-hidden
        >
          <div className="skeleton size-10 rounded-md" />
          <div className="flex min-w-0 flex-col gap-2">
            <div className="skeleton h-3.5 w-32 max-w-full rounded" />
            <div className="skeleton h-2.5 w-24 max-w-full rounded" />
          </div>
          <div className="worlds-col-meta skeleton h-3 w-20 rounded" />
          <div className="worlds-col-meta skeleton h-3 w-12 rounded" />
          <div className="skeleton ml-auto size-10 rounded-md" />
          <div className="skeleton ml-auto size-10 rounded-md" />
        </div>
      ))}
    </div>
  );
}
