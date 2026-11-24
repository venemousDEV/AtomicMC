// The "Worlds" tab of the instance settings dialog: lists the worlds in the
// instance's saves folder with their name, size and last-played time, plus
// backup, open-folder and delete actions.

import { useCallback, useEffect, useState } from "react";
import { Archive, FolderOpen, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
  type World,
} from "@/lib/worlds";

interface WorldsPanelProps {
  /** The instance whose worlds are listed. */
  instance: Instance;
}

/** The worlds tab: one row per world with its actions. */
export function WorldsPanel({ instance }: WorldsPanelProps) {
  const [worlds, setWorlds] = useState<World[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  /** The world whose backup/delete is currently running. */
  const [busyFolder, setBusyFolder] = useState<string | null>(null);
  /** The world the delete confirmation dialog is open for. */
  const [deleting, setDeleting] = useState<World | null>(null);

  /** Reloads the world list (after backups and deletes). */
  const refresh = useCallback(async () => {
    setReloading(true);
    try {
      setWorlds(await listWorlds(instance.id));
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

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          Backups are saved in the instance&apos;s <code>backups/</code> folder.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openInstancePath(instance.id, "minecraft/saves")}
            aria-label="Open the saves folder"
          >
            <FolderOpen />
            Open folder
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refresh()}
            disabled={reloading}
            aria-label="Refresh the world list"
          >
            {reloading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
            Refresh
          </Button>
        </div>
      </div>

      {error !== null && (
        <div className="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3">
          <p className="text-destructive text-sm">Loading the worlds failed: {error}</p>
          <Button size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {worlds !== null && error === null && worlds.length === 0 && (
        <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
          No worlds yet. They appear here after you start a game in this instance.
        </p>
      )}

      {worlds !== null && worlds.length > 0 && (
        <VirtualList
          items={worlds}
          getItemKey={(world) => world.folder}
          estimateSize={() => 60}
          className="max-h-72 rounded-md border"
          rowClassName="border-b border-border/50"
          measure
          ariaLabel="Worlds"
        >
          {(world) => (
            <div className="flex items-center gap-3 p-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={world.folder}>
                  {world.name}
                </p>
                <p className="text-muted-foreground truncate text-xs">
                  {formatWorldSize(world.size)}
                  {world.lastPlayed !== null &&
                    ` · last played ${new Date(world.lastPlayed).toLocaleString()}`}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleBackup(world)}
                disabled={busyFolder === world.folder}
                aria-label={`Back up ${world.name}`}
              >
                {busyFolder === world.folder ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Archive />
                )}
                Backup
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void openInstancePath(instance.id, `minecraft/saves/${world.folder}`)
                }
                aria-label={`Open the folder of ${world.name}`}
              >
                <FolderOpen />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => setDeleting(world)}
                aria-label={`Delete ${world.name}`}
              >
                <Trash2 />
              </Button>
            </div>
          )}
        </VirtualList>
      )}

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the world folder from this instance.
              This action cannot be undone — make a backup first if unsure.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyFolder !== null}>Cancel</AlertDialogCancel>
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
