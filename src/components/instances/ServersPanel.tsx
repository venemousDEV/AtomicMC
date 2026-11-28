// The "Servers" tab of the instance page: shows and edits the instance's
// multiplayer server list (servers.dat). The backend does not ping servers,
// so the list shows only the name, address and stored icon.

import { useCallback, useEffect, useState } from "react";
import {
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Server as ServerIconGlyph,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FramedTable } from "@/components/instances/FramedTable";
import { ServerFormSlideOver } from "@/components/instances/ServerFormSlideOver";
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
import type { Instance } from "@/lib/instances";
import { listServers, saveServers, type GameServer } from "@/lib/servers";

/** The column template shared by the table header and every row. */
const TABLE_COLUMNS = "grid-cols-[40px_minmax(0,1fr)_160px]";

interface ServersPanelProps {
  /** The instance whose server list is edited. */
  instance: Instance;
}

/** The servers tab: a framed list with add, edit and remove actions. */
export function ServersPanel({ instance }: ServersPanelProps) {
  const [servers, setServers] = useState<GameServer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  /** Whether the add/edit slide-over is open. */
  const [formOpen, setFormOpen] = useState(false);
  /** The index of the server being edited; null when adding a server. */
  const [editIndex, setEditIndex] = useState<number | null>(null);
  /** The index of the server waiting for remove confirmation. */
  const [removeIndex, setRemoveIndex] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);

  /** Loads the server list from servers.dat. */
  const refresh = useCallback(
    async (showSkeleton = false) => {
      if (showSkeleton) setServers(null);
      setError(null);
      setRefreshing(true);
      try {
        setServers(await listServers(instance.id));
      } catch (err: unknown) {
        setError(String(err));
      } finally {
        setRefreshing(false);
      }
    },
    [instance.id],
  );

  // Load once when the tab is shown.
  useEffect(() => {
    void refresh(true);
  }, [refresh]);

  /** Opens the blank add form. */
  function openAddForm() {
    setEditIndex(null);
    setFormOpen(true);
  }

  /** Opens the form for one server. */
  function openEditForm(index: number) {
    setEditIndex(index);
    setFormOpen(true);
  }

  /** Closes the add/edit form. */
  function closeForm() {
    setFormOpen(false);
    setEditIndex(null);
  }

  /** Adds or edits a server and writes the whole list to servers.dat. */
  async function handleSaveServer(server: GameServer): Promise<boolean> {
    if (servers === null) return false;

    const nextServers =
      editIndex === null
        ? [...servers, server]
        : servers.map((current, index) => (index === editIndex ? server : current));

    try {
      await saveServers(instance.id, nextServers);
      setServers(nextServers);
      toast.success(editIndex === null ? `Added server “${server.name}”` : `Saved server “${server.name}”`);
      return true;
    } catch (err: unknown) {
      toast.error(editIndex === null ? "Could not add the server" : "Could not save the server", {
        description: String(err),
      });
      return false;
    }
  }

  /** Removes a server after the confirmation dialog was accepted. */
  async function handleRemove() {
    if (removeIndex === null || servers === null) return;
    const target = servers[removeIndex];
    const nextServers = servers.filter((_, index) => index !== removeIndex);

    setRemoving(true);
    try {
      await saveServers(instance.id, nextServers);
      setServers(nextServers);
      setRemoveIndex(null);
      toast.success(`Removed server “${target.name}”`);
    } catch (err: unknown) {
      toast.error(`Could not remove ${target.name}`, { description: String(err) });
    } finally {
      setRemoving(false);
    }
  }

  const editingServer = editIndex === null ? null : (servers?.[editIndex] ?? null);
  const removeTarget = removeIndex === null ? null : (servers?.[removeIndex] ?? null);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Header row: the list title and its primary add action. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="text-[15px] font-bold leading-5 text-foreground">Multiplayer Servers</h2>
          {servers !== null && (
            <span className="text-[12px] leading-4 text-muted-foreground tabular-nums">
              {servers.length} configured
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label="Reload the server list"
            title="Reload the server list"
          >
            <RefreshCw className={refreshing ? "animate-spin" : undefined} />
          </Button>
          <Button type="button" onClick={openAddForm} disabled={servers === null}>
            <Plus />
            Add server
          </Button>
        </div>
      </div>

      {/* The one framed list: its body swaps by state. */}
      <FramedTable
        template={TABLE_COLUMNS}
        headers={[
          { label: "" },
          { label: "Server" },
          { label: "Actions", className: "pr-2 text-right" },
        ]}
      >
        {error !== null ? (
          <ErrorState
            message={`Could not load the servers. ${error}`}
            onRetry={() => void refresh(true)}
            className="m-4 flex-1 border-0"
          />
        ) : servers === null ? (
          <div
            aria-busy="true"
            aria-live="polite"
            className="flex min-h-0 flex-1 flex-col divide-y divide-outline-variant"
          >
            <span className="sr-only">Loading servers</span>
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="grid grid-cols-[40px_minmax(0,1fr)_160px] items-center px-4 py-3"
              >
                <div className="skeleton size-10 animate-pulse rounded-md bg-surface-variant" />
                <div className="flex min-w-0 items-center gap-2 pr-3">
                  <div className="skeleton h-3.5 w-28 max-w-full animate-pulse rounded bg-surface-variant" />
                  <div className="skeleton h-3.5 w-36 max-w-full animate-pulse rounded bg-surface-variant" />
                </div>
                <div className="skeleton ml-auto h-8 w-28 animate-pulse rounded-md bg-surface-variant" />
              </div>
            ))}
          </div>
        ) : servers.length === 0 ? (
          <EmptyState
            title="No servers yet"
            description="Add a server to this instance's multiplayer list."
            action={{ label: "Add server", onClick: openAddForm }}
            className="m-4 flex-1 border-0"
          />
        ) : (
          <VirtualList
            items={servers}
            getItemKey={(server, index) => `${index}:${server.name}:${server.ip}`}
            estimateSize={() => 64}
            className="min-h-0 flex-1"
            rowClassName="border-b border-outline-variant last:border-b-0"
            measure
            ariaLabel="Multiplayer servers"
          >
            {(server, index) => (
              <div
                className={cn(
                  "grid items-center px-4 py-3 transition-state hover:bg-surface-container-high/40",
                  TABLE_COLUMNS,
                )}
              >
                {server.icon !== "" ? (
                  <img
                    src={`data:image/png;base64,${server.icon}`}
                    alt=""
                    className="size-10 shrink-0 rounded-md border border-border bg-surface-container object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div
                    className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-surface-container-high text-muted-foreground"
                    aria-hidden
                  >
                    <ServerIconGlyph className="size-5" strokeWidth={1.75} />
                  </div>
                )}

                <div className="flex min-w-0 items-center gap-2 pr-3">
                  <p
                    className="max-w-[55%] truncate text-[13px] font-bold leading-[18px] text-foreground"
                    title={server.name}
                  >
                    {server.name}
                  </p>
                  <p
                    className="min-w-0 flex-1 truncate font-mono text-[11px] leading-4 text-muted-foreground"
                    title={server.ip}
                  >
                    {server.ip}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditForm(index)}
                    aria-label={`Edit ${server.name}`}
                  >
                    <Pencil />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive-text hover:bg-destructive hover:text-destructive-foreground"
                    onClick={() => setRemoveIndex(index)}
                    aria-label={`Remove ${server.name}`}
                  >
                    <Trash2 />
                    Remove
                  </Button>
                </div>
              </div>
            )}
          </VirtualList>
        )}

        <div className="flex shrink-0 items-center justify-end border-t border-outline-variant bg-surface-variant/30 px-4 py-2 text-[12px] leading-4 text-muted-foreground">
          Server list synchronized with <code className="ml-1 font-mono text-[11px] text-link">servers.dat</code>
        </div>
      </FramedTable>

      <ServerFormSlideOver
        open={formOpen}
        onOpenChange={(open) => {
          if (open) setFormOpen(true);
          else closeForm();
        }}
        server={editingServer}
        onSave={handleSaveServer}
      />

      <AlertDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveIndex(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove server '{removeTarget?.name}'?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the server from this instance's multiplayer list. This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={removing}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={(event) => {
                // Keep the dialog open until the removal finished or failed.
                event.preventDefault();
                void handleRemove();
              }}
            >
              {removing ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Removing…
                </>
              ) : (
                "Remove server"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
