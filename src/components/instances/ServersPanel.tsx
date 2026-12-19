// The "Servers" side of the Worlds and servers tab: shows and edits the
// instance's multiplayer server list (servers.dat). The backend does not ping
// servers, so rows show only the name, address and stored icon.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  EllipsisVertical,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Server as ServerIconGlyph,
  Trash2,
} from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { ServerFormSlideOver } from "@/components/instances/ServerFormSlideOver";
import { WorldsServersHeader } from "@/components/instances/WorldsServersHeader";
import HoldButton from "@/components/reactbits/HoldButton";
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
import { DataTableFrame, DataTableHead, DataTableRow } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import type { Instance } from "@/lib/instances";
import { listServers, saveServers, type GameServer } from "@/lib/servers";

interface ServersPanelProps {
  /** The instance whose server list is edited. */
  instance: Instance;
}

/** The servers side of the Worlds and servers tab. */
export function ServersPanel({ instance }: ServersPanelProps) {
  const [servers, setServers] = useState<GameServer[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  /** Whether the add/edit slide-over is open. */
  const [formOpen, setFormOpen] = useState(false);
  /** The index of the server being edited; null when adding a server. */
  const [editIndex, setEditIndex] = useState<number | null>(null);
  /** The index of the server waiting for remove confirmation. */
  const [removeIndex, setRemoveIndex] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);

  const showSkeleton = useDelayedLoading(loading);
  const requestId = useRef(0);

  /** Loads the server list from servers.dat. */
  const refresh = useCallback(
    async (showSkeletonOnStart = false) => {
      const request = ++requestId.current;
      if (showSkeletonOnStart) {
        setLoading(true);
        setServers(null);
      }
      setError(null);
      setRefreshing(true);
      try {
        const list = await listServers(instance.id);
        if (request === requestId.current) setServers(list);
      } catch (err: unknown) {
        if (request === requestId.current) setError(String(err));
      } finally {
        if (request === requestId.current) {
          setRefreshing(false);
          if (showSkeletonOnStart) setLoading(false);
        }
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
      toast.success(
        editIndex === null
          ? `Added server “${server.name}”`
          : `Saved server “${server.name}”`,
      );
      return true;
    } catch (err: unknown) {
      toast.error(
        editIndex === null ? "Could not add the server" : "Could not save the server",
        { description: String(err) },
      );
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

  const needle = query.trim().toLowerCase();
  // Stable keys: name + address, with a counter only for exact duplicates so
  // the key does not change when another server is added or removed.
  const seenKeys = new Map<string, number>();
  const indexedServers = (servers ?? []).map((server, index) => {
    const base = `${server.name}\u0000${server.ip}`;
    const duplicate = seenKeys.get(base) ?? 0;
    seenKeys.set(base, duplicate + 1);
    return { server, index, key: duplicate === 0 ? base : `${base}\u0000${duplicate}` };
  });
  const filteredServers = indexedServers.filter(
    ({ server }) =>
      needle === "" ||
      server.name.toLowerCase().includes(needle) ||
      server.ip.toLowerCase().includes(needle),
  );

  const showTable =
    !showSkeleton &&
    error === null &&
    servers !== null &&
    servers.length > 0 &&
    filteredServers.length > 0;

  let footerText = "Loading servers";
  if (!loading && !showSkeleton) {
    if (error !== null) {
      footerText = "Servers not loaded";
    } else if (servers === null) {
      footerText = "Loading servers";
    } else if (servers.length === 0) {
      footerText = "0 servers";
    } else if (filteredServers.length === 0) {
      footerText = `0 of ${servers.length} servers`;
    } else {
      footerText = `Showing 1 to ${filteredServers.length} of ${servers.length} servers`;
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <WorldsServersHeader instanceId={instance.id} active="servers" />

      <div className="flex h-10 shrink-0 flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="servers"
          disabled={servers !== null && servers.length === 0}
          className="min-w-48 flex-1"
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={() => void refresh()}
              disabled={refreshing || loading}
              aria-label="Reload the server list"
            >
              <RefreshCw
                className={refreshing ? "animate-spin" : undefined}
                strokeWidth={1.75}
                aria-hidden
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Reload the server list</TooltipContent>
        </Tooltip>
        <Button type="button" onClick={openAddForm} disabled={servers === null}>
          <Plus strokeWidth={1.75} aria-hidden />
          Add server
        </Button>
      </div>

      <DataTableFrame className="servers-frame min-h-0 flex-1">
        {showSkeleton ? (
          <ServersTableSkeleton />
        ) : loading && servers === null && error === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : error !== null ? (
          <ErrorState
            message="Couldn't read the server list. The file may be out of date."
            details={error}
            onRetry={() => void refresh(true)}
            className="flex-1 border-0"
          />
        ) : servers === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : servers.length === 0 ? (
          <EmptyState
            title="No servers yet"
            description="Add a server to this instance's multiplayer list."
            action={{
              label: "Add server",
              onClick: openAddForm,
              icon: <Plus strokeWidth={1.75} aria-hidden />,
            }}
            className="flex-1"
          />
        ) : filteredServers.length === 0 ? (
          <EmptyState
            title={`No servers match “${query.trim()}”`}
            description="Try a different name or address."
            action={{
              label: "Clear search",
              onClick: () => setQuery(""),
              variant: "secondary",
            }}
            className="flex-1"
          />
        ) : showTable ? (
          <>
            <DataTableHead className="servers-grid">
              <span aria-hidden />
              <span className="truncate">Server</span>
              <span aria-hidden />
            </DataTableHead>
            <VirtualList
              items={filteredServers}
              getItemKey={({ key }) => key}
              estimateSize={() => 64}
              className="min-h-0 flex-1"
              ariaLabel="Multiplayer servers"
            >
              {({ server, index }) => (
                <DataTableRow className="servers-grid dt-row-grid">
                  {server.icon !== "" ? (
                    <img
                      src={`data:image/png;base64,${server.icon}`}
                      alt=""
                      className="size-10 shrink-0 rounded-md border border-border bg-muted object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <span
                      className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
                      aria-hidden
                    >
                      <ServerIconGlyph className="size-5" strokeWidth={1.75} />
                    </span>
                  )}

                  <div className="min-w-0">
                    <p className="truncate text-body font-medium text-foreground">
                      {server.name}
                    </p>
                    <p className="truncate font-mono text-meta text-muted-foreground">
                      {server.ip}
                    </p>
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
                              aria-label={`${server.name} actions`}
                            >
                              <EllipsisVertical strokeWidth={1.75} aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">More actions</TooltipContent>
                      </Tooltip>
                      <DropdownMenuContent align="end" className="min-w-44">
                        <DropdownMenuItem onSelect={() => openEditForm(index)}>
                          <Pencil strokeWidth={1.75} aria-hidden />
                          Edit server
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => setRemoveIndex(index)}
                        >
                          <Trash2 strokeWidth={1.75} aria-hidden />
                          Remove server
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </DataTableRow>
              )}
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
            <AlertDialogTitle>Remove server “{removeTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the server from this instance's multiplayer list. This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={removing}>
              Cancel
            </AlertDialogCancel>
            <HoldButton disabled={removing} onHold={() => void handleRemove()}>
              {removing ? (
                <>
                  <LoaderCircle
                    className="animate-spin"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  Removing…
                </>
              ) : (
                "Remove server"
              )}
            </HoldButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Skeleton rows shaped like the server list, shown while it loads. */
function ServersTableSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <span className="sr-only">Loading servers</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="dt-row servers-grid dt-row-grid" aria-hidden>
          <div className="skeleton size-10 rounded-md" />
          <div className="flex min-w-0 flex-col gap-2">
            <div className="skeleton h-3.5 w-28 max-w-full rounded" />
            <div className="skeleton h-2.5 w-40 max-w-full rounded" />
          </div>
          <div className="skeleton ml-auto size-10 rounded-md" />
        </div>
      ))}
    </div>
  );
}
