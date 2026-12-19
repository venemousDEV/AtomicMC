// The "Mods" tab of an instance: a searchable, selectable table of the mods
// installed in the instance. Each row has a hover-revealed checkbox, an
// enable/disable switch, the mod name and file, version, state and a menu
// with Remove. Selecting rows swaps the toolbar for a bulk action bar.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EllipsisVertical,
  FolderOpen,
  ListFilter,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  DataTableBulkBar,
  DataTableFrame,
  DataTableHead,
  DataTableRow,
  DataTableToolbarSlot,
  RowCheckbox,
} from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchField } from "@/components/ui/search-field";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { VirtualList } from "@/components/ui/virtual-list";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  listInstalledMods,
  removeMod,
  setModEnabled,
  type InstalledMod,
} from "@/lib/mods";

type ModFilter = "all" | "enabled" | "disabled";

/** A mod file parked as disabled while its Undo toast is counting down. */
interface ParkedMod {
  mod: InstalledMod;
  /** The file's current name on disk once parked (disabled files end in .disabled). */
  diskName: string;
  /** Whether the file was enabled before parking, so Undo can re-enable it. */
  wasEnabled: boolean;
}

/** Stable identity for a mod across enable/disable filename changes. */
function modKey(mod: InstalledMod): string {
  return `${mod.kind}/${mod.filename.replace(/\.disabled$/, "")}`;
}

/** Waits briefly so the row's leave animation can finish before a refresh. */
function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function matchesFilter(mod: InstalledMod, filter: ModFilter): boolean {
  if (filter === "enabled") return mod.enabled;
  if (filter === "disabled") return !mod.enabled;
  return true;
}

interface ModsPanelProps {
  /** The instance whose mods are listed. */
  instance: Instance;
  /** Reports the number of installed mods for the rail count. */
  onCountChange?: (count: number) => void;
}

/** The mod list tab: searchable table, bulk actions, states and removal. */
export function ModsPanel({ instance, onCountChange }: ModsPanelProps) {
  const navigate = useNavigate();
  const [mods, setMods] = useState<InstalledMod[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ModFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(() => new Set());
  const [removingKeys, setRemovingKeys] = useState<Set<string>>(() => new Set());
  const [removeTargets, setRemoveTargets] = useState<InstalledMod[] | null>(null);
  const [removing, setRemoving] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [staggerFirstLoad, setStaggerFirstLoad] = useState(true);

  const onCountChangeRef = useRef(onCountChange);
  onCountChangeRef.current = onCountChange;

  const showSkeleton = useDelayedLoading(loading);
  const browseHref = `/instances/${encodeURIComponent(instance.id)}/mods/browse`;

  /** Reloads the installed mod list; parameter controls the skeleton. */
  const refresh = useCallback(
    async (showSkeletonOnStart = false) => {
      if (showSkeletonOnStart) {
        setLoading(true);
        setMods(null);
        setStaggerFirstLoad(true);
      }
      setError(null);
      try {
        const installed = await listInstalledMods(instance.id);
        // The mods tab only lists mods; packs have their own tab.
        const list = installed.filter((mod) => mod.kind === "mod");
        setMods(list);
        onCountChangeRef.current?.(list.length);
        setSelected((current) => {
          if (current.size === 0) return current;
          const keys = new Set(list.map(modKey));
          const next = new Set(
            Array.from(current).filter((key) => keys.has(key)),
          );
          return next.size === current.size ? current : next;
        });
      } catch (err: unknown) {
        setError(String(err));
        setSelected(new Set());
      } finally {
        if (showSkeletonOnStart) setLoading(false);
      }
    },
    [instance.id],
  );

  // Load once when the tab is shown.
  useEffect(() => {
    setSelected(new Set());
    setQuery("");
    setFilter("all");
    void refresh(true);
  }, [refresh]);

  // Changing the search or filter starts a fresh selection of visible rows and
  // never staggers the results.
  useEffect(() => {
    setSelected(new Set());
    if (query !== "" || filter !== "all") setStaggerFirstLoad(false);
  }, [query, filter]);

  // Stagger only the first load; later refreshes update instantly.
  useEffect(() => {
    if (loading || mods === null) return;
    const timer = window.setTimeout(() => setStaggerFirstLoad(false), 450);
    return () => window.clearTimeout(timer);
  }, [loading, mods]);

  const needle = query.trim().toLowerCase();
  const filteredMods = useMemo(
    () =>
      (mods ?? []).filter(
        (mod) =>
          matchesFilter(mod, filter) &&
          (needle === "" ||
            mod.name.toLowerCase().includes(needle) ||
            mod.filename.toLowerCase().includes(needle) ||
            (mod.version ?? "").toLowerCase().includes(needle)),
      ),
    [mods, needle, filter],
  );

  const selectedMods = useMemo(
    () => (mods ?? []).filter((mod) => selected.has(modKey(mod))),
    [mods, selected],
  );
  const selectedCount = selectedMods.length;
  const visibleSelectedCount = filteredMods.filter((mod) =>
    selected.has(modKey(mod)),
  ).length;
  const allVisibleSelected =
    filteredMods.length > 0 && visibleSelectedCount === filteredMods.length;
  const someVisibleSelected =
    visibleSelectedCount > 0 && !allVisibleSelected;

  const canEnable = selectedMods.some((mod) => !mod.enabled);
  const canDisable = selectedMods.some((mod) => mod.enabled);

  /** Adds or removes one row from the selection. */
  function toggleSelected(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  /** Selects or clears every currently visible mod. */
  function toggleSelectAll(checked: boolean | "indeterminate") {
    setSelected((current) => {
      const next = new Set(current);
      if (checked === true) {
        for (const mod of filteredMods) next.add(modKey(mod));
      } else {
        for (const mod of filteredMods) next.delete(modKey(mod));
      }
      return next;
    });
  }

  /** Clears the search and the active filter. */
  function clearAllFilters() {
    setQuery("");
    setFilter("all");
  }

  /** Opens the instance's mods folder in the system file manager. */
  async function handleOpenModsFolder() {
    try {
      await openInstancePath(instance.id, "minecraft/mods");
    } catch (err: unknown) {
      toast.error("Could not open the mods folder", {
        description: String(err),
      });
    }
  }

  /** Toggles one file between enabled and disabled. */
  async function handleToggle(mod: InstalledMod) {
    const key = modKey(mod);
    setPendingKeys((current) => new Set(current).add(key));
    try {
      await setModEnabled(instance.id, mod.kind, mod.filename, !mod.enabled);
      await refresh();
    } catch (err: unknown) {
      toast.error(`Could not ${mod.enabled ? "disable" : "enable"} ${mod.name}`, {
        description: String(err),
      });
    } finally {
      setPendingKeys((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  /** Enables or disables every selected mod that needs the change. */
  async function handleBulkEnabled(enabled: boolean) {
    const targets = selectedMods.filter((mod) => mod.enabled !== enabled);
    if (targets.length === 0) return;
    setBulkBusy(true);
    const failed: InstalledMod[] = [];
    for (const mod of targets) {
      try {
        await setModEnabled(instance.id, mod.kind, mod.filename, enabled);
      } catch {
        failed.push(mod);
      }
    }
    setBulkBusy(false);
    if (failed.length > 0) {
      toast.error(
        `Could not ${enabled ? "enable" : "disable"} ${failed.length} of ${targets.length} mods`,
        { description: failed.map((mod) => mod.name).join(", ") },
      );
    }
    await refresh();
  }

  /** Re-enables the files parked by a removal when Undo is pressed. */
  async function undoParked(parked: ParkedMod[]) {
    for (const entry of parked) {
      if (!entry.wasEnabled) continue;
      try {
        await setModEnabled(instance.id, entry.mod.kind, entry.diskName, true);
      } catch {
        // Leave the file parked; the refresh below shows its real state.
      }
    }
    await refresh();
  }

  /** Deletes the parked files once the Undo window has ended. */
  async function commitParked(parked: ParkedMod[]) {
    for (const entry of parked) {
      try {
        await removeMod(instance.id, entry.mod.kind, entry.diskName);
      } catch {
        // Already gone or locked; the refresh below reconciles the list.
      }
    }
    await refresh();
  }

  /** Parks the files in the remove confirmation as disabled, drops their rows
   *  from the list, and shows an Undo toast whose fuse commits the deletion. */
  async function handleRemove() {
    const targets = removeTargets;
    if (targets === null || targets.length === 0) return;
    setRemoving(true);
    const parked: ParkedMod[] = [];
    const failed: InstalledMod[] = [];
    for (const mod of targets) {
      try {
        if (mod.enabled) {
          // Disabling is a rename, so the file survives until Undo expires.
          await setModEnabled(instance.id, mod.kind, mod.filename, false);
          parked.push({ mod, diskName: `${mod.filename}.disabled`, wasEnabled: true });
        } else {
          parked.push({ mod, diskName: mod.filename, wasEnabled: false });
        }
      } catch {
        failed.push(mod);
      }
    }

    if (parked.length > 0) {
      const keys = new Set(parked.map((entry) => modKey(entry.mod)));
      if (failed.length === 0) setRemoveTargets(null);
      setSelected((current) => {
        const next = new Set(current);
        for (const key of keys) next.delete(key);
        return next;
      });
      setRemovingKeys((current) => new Set([...current, ...keys]));
      // Let the leave transition finish before the rows drop out of the list.
      await wait(150);
      if (mods !== null) {
        onCountChangeRef.current?.(
          mods.filter((mod) => !keys.has(modKey(mod))).length,
        );
      }
      setMods((current) =>
        current === null
          ? current
          : current.filter((mod) => !keys.has(modKey(mod))),
      );
      setRemovingKeys((current) => {
        const next = new Set(current);
        for (const key of keys) next.delete(key);
        return next;
      });
    }

    setRemoving(false);

    if (parked.length > 0) {
      toast.success(
        parked.length === 1
          ? `Removed “${parked[0].mod.name}”`
          : `Removed ${parked.length} mods`,
        {
          // React Bits FuseButton in the toast counts down the undo window.
          undo: {
            window: 6000,
            onUndo: () => void undoParked(parked),
            onCommit: () => void commitParked(parked),
          },
        },
      );
    }

    if (failed.length === 0) return;
    toast.error(
      failed.length === 1
        ? `Could not remove ${failed[0].name}`
        : `Could not remove ${failed.length} mods`,
      { description: failed.map((mod) => mod.name).join(", ") },
    );
    // Keep the dialog open for the files that are still there.
    setRemoveTargets(parked.length === 0 ? targets : failed);
  }

  let footerText = "Loading mods";
  if (!loading && !showSkeleton) {
    if (error !== null) {
      footerText = "Mods not loaded";
    } else if (mods === null) {
      footerText = "Loading mods";
    } else if (mods.length === 0) {
      footerText = "0 mods";
    } else if (filteredMods.length === 0) {
      footerText = `0 of ${mods.length} mods`;
    } else {
      footerText = `Showing 1 to ${filteredMods.length} of ${mods.length} mods`;
    }
  }

  const filterChipLabel = filter === "enabled" ? "Enabled" : "Disabled";

  const toolbar = (
    <div className="flex h-10 w-full min-w-0 items-center gap-2">
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="installed mods"
        className="min-w-0 flex-1"
      />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            className="px-3"
            aria-label="Filters"
          >
            <ListFilter strokeWidth={1.75} aria-hidden />
            <span className="mods-filter-label">Filters</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-40">
          <DropdownMenuRadioGroup
            value={filter}
            onValueChange={(value) => setFilter(value as ModFilter)}
          >
            <DropdownMenuRadioItem value="all">All mods</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="enabled">Enabled</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="disabled">Disabled</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="More actions"
              >
                <EllipsisVertical strokeWidth={1.75} aria-hidden />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">More actions</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onSelect={() => void handleOpenModsFolder()}>
            <FolderOpen strokeWidth={1.75} aria-hidden />
            Open mods folder
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void refresh(true)}>
            <RefreshCw strokeWidth={1.75} aria-hidden />
            Reload list
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button asChild>
        <Link to={browseHref}>
          <Plus strokeWidth={1.75} aria-hidden />
          Add mods
        </Link>
      </Button>
    </div>
  );

  const bulk = (
    <DataTableBulkBar
      count={selectedCount}
      onClear={() => {
        if (!bulkBusy) setSelected(new Set());
      }}
      className="mods-bulk-bar min-w-0"
    >
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={!canEnable || bulkBusy}
        onClick={() => void handleBulkEnabled(true)}
      >
        Enable
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={!canDisable || bulkBusy}
        onClick={() => void handleBulkEnabled(false)}
      >
        Disable
      </Button>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={bulkBusy}
        onClick={() => setRemoveTargets(selectedMods)}
      >
        Remove
      </Button>
    </DataTableBulkBar>
  );

  const showTable =
    !showSkeleton &&
    error === null &&
    mods !== null &&
    mods.length > 0 &&
    filteredMods.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <h2 className="shrink-0 text-title font-medium text-foreground">Mods</h2>

      <div className="shrink-0">
        <DataTableToolbarSlot
          showBulk={selectedCount > 0}
          toolbar={toolbar}
          bulk={bulk}
        />
      </div>

      {filter !== "all" && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="flex h-10 items-center gap-1 rounded-md bg-muted pr-1 pl-3 text-secondary text-foreground">
            {filterChipLabel}
            <button
              type="button"
              onClick={() => setFilter("all")}
              aria-label={`Remove ${filterChipLabel} filter`}
              className="inline-flex size-10 items-center justify-center rounded-sm text-muted-foreground transition-state hover:text-foreground"
            >
              <X className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          </span>
        </div>
      )}

      <DataTableFrame
        hasSelection={selectedCount > 0}
        className="mods-frame min-h-0 flex-1"
      >
        {showSkeleton ? (
          <ModsTableSkeleton />
        ) : loading && mods === null && error === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : error !== null ? (
          <ErrorState
            message="Couldn't read the mods folder. The list may be out of date."
            details={error}
            onRetry={() => void refresh(true)}
            className="flex-1 border-0"
          />
        ) : mods === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : mods.length === 0 ? (
          <EmptyState
            title="No mods installed yet"
            description="Mods add features and speed-ups to this instance. Add your first one from Modrinth."
            action={{
              label: "Add mods",
              onClick: () => navigate(browseHref),
              icon: <Plus strokeWidth={1.75} aria-hidden />,
            }}
            className="flex-1"
          />
        ) : filteredMods.length === 0 ? (
          <EmptyState
            title={
              needle === ""
                ? "No mods match this filter"
                : `No mods match “${query.trim()}”`
            }
            description="Nothing in this instance matches your search and filters."
            action={{
              label: "Clear all filters",
              onClick: clearAllFilters,
              variant: "secondary",
            }}
            className="flex-1"
          />
        ) : showTable ? (
          <>
            <DataTableHead className="mods-grid">
              <div className="flex items-center justify-center">
                <Checkbox
                  checked={
                    allVisibleSelected
                      ? true
                      : someVisibleSelected
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={toggleSelectAll}
                  aria-label="Select all mods"
                />
              </div>
              <span aria-hidden />
              <span className="truncate">Name</span>
              <span className="dt-version truncate">Version</span>
              <span className="mods-col-status truncate">Status</span>
              <span aria-hidden />
            </DataTableHead>

            <VirtualList
              items={filteredMods}
              getItemKey={(mod) => modKey(mod)}
              estimateSize={() => 64}
              className="min-h-0 flex-1"
              ariaLabel="Installed mods"
            >
              {(mod, index) => {
                const key = modKey(mod);
                const isSelected = selected.has(key);
                const busy =
                  pendingKeys.has(key) || bulkBusy || removingKeys.has(key);

                return (
                  <DataTableRow
                    className="mods-grid dt-row-grid"
                    selected={isSelected}
                    removing={removingKeys.has(key)}
                    enterIndex={
                      staggerFirstLoad ? Math.min(index, 7) : undefined
                    }
                  >
                    <div className="flex items-center justify-center">
                      <RowCheckbox
                        checked={isSelected}
                        onCheckedChange={() => toggleSelected(key)}
                        ariaLabel={`Select ${mod.name}`}
                      />
                    </div>

                    <div className="flex items-center">
                      <Switch
                        checked={mod.enabled}
                        onCheckedChange={() => void handleToggle(mod)}
                        disabled={busy}
                        aria-label={
                          mod.enabled
                            ? `Disable ${mod.name}`
                            : `Enable ${mod.name}`
                        }
                      />
                    </div>

                    <div className="min-w-0">
                      <p
                        className={cn(
                          "truncate text-body font-medium",
                          mod.enabled
                            ? "text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {mod.name}
                      </p>
                      <p className="dt-secondary truncate font-mono text-meta text-muted-foreground">
                        {mod.filename}
                      </p>
                    </div>

                    <span className="dt-version dt-cell tabular-nums">
                      {mod.version ?? "—"}
                    </span>

                    <span className="mods-col-status dt-cell">
                      {mod.enabled ? "Enabled" : "Disabled"}
                    </span>

                    <div className="flex justify-end">
                      <DropdownMenu>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`${mod.name} actions`}
                                disabled={busy}
                              >
                                {removingKeys.has(key) ? (
                                  <LoaderCircle
                                    className="animate-spin"
                                    strokeWidth={1.75}
                                    aria-hidden
                                  />
                                ) : (
                                  <EllipsisVertical
                                    strokeWidth={1.75}
                                    aria-hidden
                                  />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                          </TooltipTrigger>
                          <TooltipContent side="bottom">
                            More actions
                          </TooltipContent>
                        </Tooltip>
                        <DropdownMenuContent align="end" className="min-w-40">
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setRemoveTargets([mod])}
                          >
                            <Trash2 strokeWidth={1.75} aria-hidden />
                            Remove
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
        open={removeTargets !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveTargets(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {removeTargets !== null && removeTargets.length === 1
                ? `Remove “${removeTargets[0].name}”?`
                : `Remove ${removeTargets?.length ?? 0} mods?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {removeTargets !== null && removeTargets.length === 1
                ? "Its file will be deleted from this instance. You can install it again from Add mods."
                : "Their files will be deleted from this instance. You can install them again from Add mods."}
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
                "Remove"
              )}
            </HoldButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Skeleton rows shaped like the mod table, shown while the list loads. */
function ModsTableSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="mods-skeleton min-h-0 flex-1 overflow-hidden"
    >
      <span className="sr-only">Loading mods</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="dt-row mods-grid dt-row-grid"
          aria-hidden
        >
          <div className="flex items-center justify-center">
            <div className="skeleton size-5 rounded-sm" />
          </div>
          <div className="flex items-center">
            <div className="skeleton h-5 w-9 rounded-full" />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <div className="skeleton h-3.5 w-32 max-w-full rounded" />
            <div className="skeleton h-2.5 w-48 max-w-full rounded" />
          </div>
          <div className="dt-version skeleton h-3 w-10 rounded" />
          <div className="mods-col-status skeleton h-3 w-14 rounded" />
          <div className="skeleton ml-auto size-6 rounded" />
        </div>
      ))}
    </div>
  );
}
