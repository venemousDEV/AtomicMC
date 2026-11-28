// The "Mods" tab of the instance page: one framed table of the files
// installed in the instance (mods, resource packs, shaders). Each row has an
// enable/disable switch (rename to `<name>.disabled`) and a three-dot menu
// with Remove. The header links to the full Browse mods page.

import { useCallback, useEffect, useState } from "react";
import {
  LoaderCircle,
  MoreHorizontal,
  Palette,
  Plus,
  Puzzle,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { cn } from "cn";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FramedTable } from "@/components/instances/FramedTable";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { VirtualList } from "@/components/ui/virtual-list";
import type { Instance } from "@/lib/instances";
import {
  formatModSize,
  listInstalledMods,
  removeMod,
  setModEnabled,
  type InstalledMod,
} from "@/lib/mods";

/** The column template shared by the table header and every row. */
const TABLE_COLUMNS = "grid-cols-[32px_minmax(0,1fr)_100px_80px_56px_32px]";

/** A small file icon that depends on what kind of file the row is. */
function ModKindIcon({ kind }: { kind: string }) {
  if (kind === "resourcepack") return <Palette className="size-3.5" aria-hidden />;
  if (kind === "shader") return <Sparkles className="size-3.5" aria-hidden />;
  return <Puzzle className="size-3.5" aria-hidden />;
}

interface ModsPanelProps {
  /** The instance whose mods are listed. */
  instance: Instance;
}

/** The mod list tab: searchable table + the Browse mods page link. */
export function ModsPanel({ instance }: ModsPanelProps) {
  const navigate = useNavigate();
  const [mods, setMods] = useState<InstalledMod[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** The file whose toggle is currently running. */
  const [busyFile, setBusyFile] = useState<string | null>(null);
  /** The mod waiting for the remove confirmation; null while closed. */
  const [removeTarget, setRemoveTarget] = useState<InstalledMod | null>(null);
  const [removing, setRemoving] = useState(false);

  /** Reloads the installed-file list. `showSkeleton` is used on first load. */
  const refresh = useCallback(
    async (showSkeleton = false) => {
      if (showSkeleton) setMods(null);
      setError(null);
      try {
        setMods(await listInstalledMods(instance.id));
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

  /** Toggles a file between `<name>` and `<name>.disabled`. */
  async function handleToggle(mod: InstalledMod) {
    setBusyFile(mod.filename);
    try {
      await setModEnabled(instance.id, mod.kind, mod.filename, !mod.enabled);
      await refresh();
    } catch (err: unknown) {
      toast.error(`Could not ${mod.enabled ? "disable" : "enable"} ${mod.name}`, {
        description: String(err),
      });
    } finally {
      setBusyFile(null);
    }
  }

  /** Deletes the file after the confirmation dialog was accepted. */
  async function handleRemove() {
    if (removeTarget === null) return;
    setRemoving(true);
    try {
      await removeMod(instance.id, removeTarget.kind, removeTarget.filename);
      toast.success(`Removed “${removeTarget.name}”`);
      setRemoveTarget(null);
      // Refresh in the background; a list error is shown by the table itself.
      void refresh();
    } catch (err: unknown) {
      toast.error(`Could not remove ${removeTarget.name}`, { description: String(err) });
    } finally {
      setRemoving(false);
    }
  }

  const browseHref = `/instances/${encodeURIComponent(instance.id)}/mods/browse`;
  const needle = query.trim().toLowerCase();
  const filteredMods = (mods ?? []).filter(
    (mod) =>
      needle === "" ||
      mod.name.toLowerCase().includes(needle) ||
      mod.filename.toLowerCase().includes(needle),
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Header row: filter box + the primary browse action. */}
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
            placeholder="Filter mods..."
            aria-label="Filter installed mods"
            className="pl-8"
          />
        </div>

        <Button asChild>
          <Link to={browseHref}>
            <Plus />
            Browse mods
          </Link>
        </Button>
      </div>

      {/* The one framed table: header stays, the body swaps by state. */}
      <FramedTable
        template={TABLE_COLUMNS}
        headers={[
          { label: "" },
          { label: "Mod" },
          { label: "Version" },
          { label: "Size" },
          { label: "State", className: "text-center" },
          { label: "" },
        ]}
      >
        {error !== null ? (
          <ErrorState
            message={`Could not load the installed mods. ${error}`}
            onRetry={() => void refresh(true)}
            className="m-4 flex-1 border-0"
          />
        ) : mods === null ? (
          <ModTableSkeleton />
        ) : mods.length === 0 ? (
          <EmptyState
            title="No mods installed"
            description="Install mods from Modrinth to add them to this instance."
            action={{ label: "Browse mods", onClick: () => navigate(browseHref) }}
            className="m-4 flex-1 border-0"
          />
        ) : filteredMods.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-[13px] leading-[18px] text-muted-foreground">
              No installed mods match “{query.trim()}”.
            </p>
            <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </div>
        ) : (
          <VirtualList
            items={filteredMods}
            getItemKey={(mod) => `${mod.kind}/${mod.filename}`}
            estimateSize={() => 60}
            className="min-h-0 flex-1"
            rowClassName="border-b border-outline-variant last:border-b-0"
            measure
            ariaLabel="Installed mods"
          >
            {(mod) => (
              <div
                className={cn(
                  "grid items-center px-4 py-2 transition-state hover:bg-surface-container-high/40",
                  !mod.enabled && "bg-surface-variant/20",
                  TABLE_COLUMNS,
                )}
              >
                <div
                  className={cn(
                    "flex size-6 items-center justify-center rounded-sm border border-border bg-surface-variant",
                    mod.enabled ? "text-link" : "text-muted-foreground",
                  )}
                >
                  <ModKindIcon kind={mod.kind} />
                </div>

                <div className="min-w-0 pr-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <p
                      className={cn(
                        "truncate text-[13px] font-bold leading-[18px]",
                        mod.enabled ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {mod.name}
                    </p>
                    {!mod.enabled && (
                      <span className="shrink-0 text-[11px] leading-4 text-muted-foreground">
                        (Disabled)
                      </span>
                    )}
                  </div>
                  <p
                    className="truncate font-mono text-[11px] leading-4 text-muted-foreground"
                    title={mod.filename}
                  >
                    {mod.filename}
                  </p>
                </div>

                <span className="truncate pr-2 text-[12px] leading-4 text-muted-foreground tabular-nums">
                  {mod.version ?? "—"}
                </span>
                <span className="truncate pr-2 text-[12px] leading-4 text-muted-foreground tabular-nums">
                  {formatModSize(mod.size)}
                </span>

                <div className="flex justify-center">
                  <Switch
                    checked={mod.enabled}
                    onCheckedChange={() => void handleToggle(mod)}
                    disabled={busyFile === mod.filename}
                    aria-label={mod.enabled ? `Disable ${mod.name}` : `Enable ${mod.name}`}
                    // Invisible 32px-tall hit area around the small track.
                    className="relative after:absolute after:-inset-1.5 after:content-['']"
                  />
                </div>

                <div className="flex justify-end">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`${mod.name} options`}
                        title={`${mod.name} options`}
                        disabled={busyFile === mod.filename}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setRemoveTarget(mod)}
                      >
                        <Trash2 />
                        Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            )}
          </VirtualList>
        )}
      </FramedTable>

      <AlertDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove mod '{removeTarget?.name}'?</AlertDialogTitle>
            <AlertDialogDescription>
              Its file will be deleted from this instance. You can install it again from Browse
              mods.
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
                "Remove"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Skeleton rows shaped like the mod table, shown while the list loads. */
function ModTableSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="divide-y divide-outline-variant">
      <span className="sr-only">Loading installed mods</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className={cn("grid items-center px-4 py-3", TABLE_COLUMNS)}>
          <div className="skeleton size-6 animate-pulse rounded-sm bg-surface-variant" />
          <div className="flex min-w-0 flex-col gap-1.5 pr-3">
            <div className="skeleton h-3.5 w-32 max-w-full animate-pulse rounded bg-surface-variant" />
            <div className="skeleton h-2.5 w-48 max-w-full animate-pulse rounded bg-surface-variant" />
          </div>
          <div className="skeleton h-3 w-12 animate-pulse rounded bg-surface-variant" />
          <div className="skeleton h-3 w-12 animate-pulse rounded bg-surface-variant" />
          <div className="skeleton mx-auto h-5 w-9 animate-pulse rounded-full bg-surface-variant" />
          <div className="skeleton ml-auto size-6 animate-pulse rounded bg-surface-variant" />
        </div>
      ))}
    </div>
  );
}
