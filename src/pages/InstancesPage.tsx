// Instances page: grouped instance cards or a framed list, backed by the
// real instance commands. It keeps the existing play, install, group, export,
// duplicate, rename, settings and delete behavior while following the shared
// components and layout from DESIGN.md.

import { useCallback, useEffect, useMemo, useState } from "react";
import { FolderInput, FolderPlus, LayoutGrid, List, Plus, Search } from "lucide-react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeleteConfirmDialog } from "@/components/instances/DeleteConfirmDialog";
import { DeleteGroupDialog } from "@/components/instances/DeleteGroupDialog";
import { InstanceCard } from "@/components/instances/InstanceCard";
import { InstanceGroupSection } from "@/components/instances/InstanceGroupSection";
import {
  InstanceListView,
  type InstanceSection,
} from "@/components/instances/InstanceListView";
import { InstallProgressDialog } from "@/components/instances/InstallProgressDialog";
import { NewGroupDialog } from "@/components/instances/NewGroupDialog";
import { RenameGroupDialog } from "@/components/instances/RenameGroupDialog";
import { formatLoaderName } from "@/components/instances/instanceFormat";
import { listGroups, setInstanceGroup } from "@/lib/groups";
import {
  duplicateInstance,
  listInstances,
  openInstancePath,
  updateInstance,
  type Instance,
} from "@/lib/instances";
import { isVersionInstalled } from "@/lib/install";
import {
  killInstance,
  launchInstance,
  listRunningInstances,
  onGameExited,
} from "@/lib/launch";
import { exportInstanceMrpack, exportInstanceZip } from "@/lib/packs";
import { clearGameLogs, useHasGameLogs } from "@/hooks/useGameLogs";

/** localStorage key that remembers which group sections are collapsed. */
const COLLAPSED_KEY = "atomicmc.collapsedGroups";
/** localStorage key that remembers grid or list view. */
const VIEW_KEY = "atomicmc.instancesView";
/** Section key of the built-in "ungrouped" section (not a real group). */
const UNGROUPED_KEY = "__ungrouped";

/** The two layouts offered by the page header. */
type ViewMode = "grid" | "list";

/** Reads the collapsed-sections list from localStorage (best effort). */
function loadCollapsedSections(): string[] {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

/** Reads the saved view mode; grid is the default. */
function loadViewMode(): ViewMode {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

/** Shows all game instances in grid or list view. */
export default function InstancesPage() {
  const navigate = useNavigate();
  const [instances, setInstances] = useState<Instance[]>([]);
  // Known group names, in the order the registry saved them.
  const [groups, setGroups] = useState<string[]>([]);
  // Section keys ("__ungrouped" or a group name) that are folded up.
  const [collapsed, setCollapsed] = useState<string[]>(loadCollapsedSections);
  // Grid is the default; the choice is remembered between visits.
  const [viewMode, setViewMode] = useState<ViewMode>(loadViewMode);
  // Search text shown in the page header.
  const [query, setQuery] = useState("");
  // Version id → whether its client jar is already installed.
  const [installedVersions, setInstalledVersions] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Ids of instances whose game is running right now.
  const [runningIds, setRunningIds] = useState<string[]>([]);
  // Id of the instance currently being started (install + spawn).
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  // Live log state is kept outside this page's normal render path.
  const hasLogs = useHasGameLogs();
  // Install / launch-before-play whose progress dialog is open.
  const [prepareTarget, setPrepareTarget] = useState<{
    instance: Instance;
    mode: "install" | "launch";
  } | null>(null);
  // Id of the card or row currently being dragged between groups.
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // Open group dialog: none, new, or rename/delete of a specific group.
  const [groupDialog, setGroupDialog] = useState<
    { kind: "new" } | { kind: "rename"; name: string } | { kind: "delete"; name: string } | null
  >(null);
  // Instance waiting for delete confirmation.
  const [deleting, setDeleting] = useState<Instance | null>(null);
  // Id of the instance whose duplicate/export action is running.
  const [busyId, setBusyId] = useState<string | null>(null);
  // Id of the instance whose name is being renamed in place.
  const [renamingId, setRenamingId] = useState<string | null>(null);

  // One place to reload the list — used on mount and after every change.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, running, groupNames] = await Promise.all([
        listInstances(),
        listRunningInstances(),
        listGroups(),
      ]);
      setInstances(list);
      setRunningIds(running);
      setGroups(groupNames);
      // Ask once per distinct version whether its files are already there.
      const versions = [...new Set(list.map((instance) => instance.mcVersion))];
      const flags = await Promise.all(
        versions.map(async (versionId) => [versionId, await isVersionInstalled(versionId)] as const),
      );
      setInstalledVersions(Object.fromEntries(flags));
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Live game exit events clear the Running state.
  useEffect(() => {
    let disposed = false;
    let unlistenExit: UnlistenFn | undefined;

    void onGameExited((event) => {
      if (disposed) return;
      setRunningIds((previous) => previous.filter((id) => id !== event.instanceId));
      toast.info(
        event.code === null || event.code === undefined
          ? "Minecraft was stopped"
          : `Minecraft exited (code ${event.code})`,
      );
    })
      .then((stopListening) => {
        // React Strict Mode may clean up before `listen()` resolves.
        if (disposed) stopListening();
        else unlistenExit = stopListening;
      })
      .catch((reason: unknown) => {
        console.error("Could not subscribe to game exit events", reason);
      });

    return () => {
      disposed = true;
      unlistenExit?.();
    };
  }, []);

  /** Changes the view and remembers it for the next visit. */
  function changeViewMode(next: ViewMode) {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Storage may be unavailable; the current view still works.
    }
  }

  /** Copies an instance; the copy is named "<name> copy". */
  async function handleDuplicate(instance: Instance) {
    setBusyId(instance.id);
    try {
      const copy = await duplicateInstance(instance.id, `${instance.name} copy`);
      toast.success(`Duplicated “${instance.name}”`);
      await load();
      navigate(`/instances/${encodeURIComponent(copy.id)}/settings`);
    } catch (err: unknown) {
      toast.error("Failed to duplicate the instance", { description: String(err) });
    } finally {
      setBusyId(null);
    }
  }

  /** Writes an export archive; the save dialog lives in lib/packs. */
  async function handleExport(instance: Instance, kind: "mrpack" | "zip") {
    setBusyId(instance.id);
    try {
      const saved =
        kind === "mrpack"
          ? await exportInstanceMrpack(instance)
          : await exportInstanceZip(instance);
      // saved === false means the user closed the save dialog.
      if (saved) toast.success(`Exported “${instance.name}”`);
    } catch (err: unknown) {
      toast.error("Could not export the instance", { description: String(err) });
    } finally {
      setBusyId(null);
    }
  }

  /** Starts the game; if the version is missing, the backend installs first. */
  async function handlePlay(instance: Instance) {
    // Fresh console for the new session.
    clearGameLogs(instance.id);

    if (installedVersions[instance.mcVersion] !== true) {
      setPrepareTarget({ instance, mode: "launch" });
      return;
    }

    setLaunchingId(instance.id);
    try {
      await launchInstance(instance.id, null);
      setRunningIds((previous) =>
        previous.includes(instance.id) ? previous : [...previous, instance.id],
      );
      navigate(`/instances/${encodeURIComponent(instance.id)}/logs`);
    } catch (err: unknown) {
      toast.error("Could not start Minecraft", { description: String(err) });
    } finally {
      setLaunchingId(null);
    }
  }

  /** Stops a running game; "game-exited" clears the Running state. */
  async function handleKill(instance: Instance) {
    try {
      await killInstance(instance.id);
      toast.success(`Stopped “${instance.name}”`);
    } catch (err: unknown) {
      toast.error("Could not stop the game", { description: String(err) });
    }
  }

  /** Opens the instance's game directory in Windows Explorer. */
  async function handleOpenFolder(instance: Instance) {
    try {
      await openInstancePath(instance.id, "minecraft");
    } catch (err: unknown) {
      toast.error("Could not open the instance folder", { description: String(err) });
    }
  }

  /** Saves a name entered directly on a card or list row. */
  async function handleRenameSave(instance: Instance, name: string): Promise<boolean> {
    const trimmed = name.trim();
    if (trimmed === "") {
      toast.error("Enter an instance name");
      return false;
    }
    if (trimmed === instance.name) return true;

    try {
      const updated = await updateInstance({ ...instance, name: trimmed });
      setInstances((previous) =>
        previous.map((candidate) => (candidate.id === updated.id ? updated : candidate)),
      );
      toast.success(`Renamed “${instance.name}” to “${updated.name}”`);
      return true;
    } catch (err: unknown) {
      toast.error("Could not rename the instance", { description: String(err) });
      return false;
    }
  }

  /** Called by the progress dialog when install/launch finished. */
  function handlePrepareFinished() {
    if (prepareTarget?.mode === "launch") {
      const started = prepareTarget.instance;
      setRunningIds((previous) =>
        previous.includes(started.id) ? previous : [...previous, started.id],
      );
      navigate(`/instances/${encodeURIComponent(started.id)}/logs`);
      setPrepareTarget(null);
    }
    void load();
  }

  /** Folds a section up or down and remembers that in localStorage. */
  function toggleCollapsed(key: string) {
    setCollapsed((previous) => {
      const next = previous.includes(key)
        ? previous.filter((other) => other !== key)
        : [...previous, key];
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      } catch {
        // Storage may be unavailable; the UI still works, it just forgets.
      }
      return next;
    });
  }

  /** Moves one instance to a group and updates the page immediately. */
  async function moveInstanceToGroup(instance: Instance, group: string | null) {
    if (instance.group === group) return;
    try {
      const updated = await setInstanceGroup(instance.id, group);
      setInstances((previous) =>
        previous.map((candidate) => (candidate.id === updated.id ? updated : candidate)),
      );
      toast.success(
        group === null
          ? `Moved “${updated.name}” to ungrouped`
          : `Moved “${updated.name}” to “${group}”`,
      );
    } catch (err: unknown) {
      toast.error("Could not move the instance", { description: String(err) });
    }
  }

  /** Moves the dragged card or row into `group` (null = ungrouped). */
  async function handleDropInstance(group: string | null) {
    const id = draggingId;
    setDraggingId(null);
    if (id === null) return;
    const instance = instances.find((candidate) => candidate.id === id);
    if (!instance) return;
    await moveInstanceToGroup(instance, group);
  }

  /** Keeps only instances matching the header search box. */
  const filteredInstances = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return instances;

    return instances.filter((instance) => {
      const haystack = [
        instance.name,
        instance.mcVersion,
        instance.loader,
        formatLoaderName(instance.loader),
        instance.group ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [instances, query]);

  /** Builds group sections: registered groups first, then ungrouped last. */
  const sections = useMemo<InstanceSection[]>(() => {
    const result: InstanceSection[] = groups.map((name) => ({
      key: name,
      name,
      instances: [],
    }));
    const byName = new Map(result.map((section) => [section.name as string, section]));
    const extra: InstanceSection[] = [];
    const extraByName = new Map<string, InstanceSection>();
    const ungrouped: InstanceSection = { key: UNGROUPED_KEY, name: null, instances: [] };

    for (const instance of filteredInstances) {
      if (instance.group === null) {
        ungrouped.instances.push(instance);
        continue;
      }
      let section = byName.get(instance.group) ?? extraByName.get(instance.group);
      if (!section) {
        section = { key: instance.group, name: instance.group, instances: [] };
        extraByName.set(instance.group, section);
        extra.push(section);
      }
      section.instances.push(instance);
    }

    // Unregistered groups in alphabetical order, then "ungrouped" last.
    extra.sort((a, b) => (a.name ?? "").toLowerCase().localeCompare((b.name ?? "").toLowerCase()));
    if (groups.length > 0 || ungrouped.instances.length > 0) {
      result.push(...extra, ungrouped);
    }
    return result;
  }, [groups, filteredInstances]);

  /** The list always has one table, even when no real groups exist. */
  const listSections =
    sections.length > 0
      ? sections
      : [{ key: UNGROUPED_KEY, name: null, instances: filteredInstances }];

  /** Shared grid renderer used for the ungrouped layout and each group. */
  function renderCards(list: Instance[]) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {list.map((instance) => (
          <InstanceCard
            key={instance.id}
            instance={instance}
            groups={groups}
            busy={busyId === instance.id}
            installed={installedVersions[instance.mcVersion] === true}
            running={runningIds.includes(instance.id)}
            launching={launchingId === instance.id}
            hasLog={hasLogs.has(instance.id)}
            dragging={draggingId === instance.id}
            renaming={renamingId === instance.id}
            onDragStart={(target) => setDraggingId(target.id)}
            onDragEnd={() => setDraggingId(null)}
            onSettings={(target) => navigate(`/instances/${encodeURIComponent(target.id)}/settings`)}
            onDelete={setDeleting}
            onDuplicate={(target) => void handleDuplicate(target)}
            onRename={(target) => setRenamingId(target.id)}
            onOpenFolder={(target) => void handleOpenFolder(target)}
            onMoveToGroup={(target, group) => void moveInstanceToGroup(target, group)}
            onExport={(target, kind) => void handleExport(target, kind)}
            onInstall={(target) => setPrepareTarget({ instance: target, mode: "install" })}
            onPlay={(target) => void handlePlay(target)}
            onKill={(target) => void handleKill(target)}
            onShowLog={(target) =>
              navigate(`/instances/${encodeURIComponent(target.id)}/logs`)
            }
            onRenameStart={(target) => setRenamingId(target.id)}
            onRenameCancel={() => setRenamingId(null)}
            onRenameSave={(target, name) => handleRenameSave(target, name)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="flex min-h-full min-w-0 flex-col">
      <PageHeader
        title="Instances"
        actions={
          <>
            <form
              role="search"
              onSubmit={(event) => event.preventDefault()}
              className="relative w-56"
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search instances"
                aria-label="Search instances"
                disabled={loading || error !== null || instances.length === 0}
                className="h-8 pl-9"
              />
            </form>

            <Tabs
              value={viewMode}
              onValueChange={(value) => {
                if (value === "grid" || value === "list") changeViewMode(value);
              }}
              className="block"
            >
              <TabsList aria-label="Instance view">
                <TabsTrigger value="grid" aria-label="Grid view">
                  <LayoutGrid />
                </TabsTrigger>
                <TabsTrigger value="list" aria-label="List view">
                  <List />
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <Button type="button" onClick={() => navigate("/instances/new")}>
              <Plus />
              Create instance
            </Button>
          </>
        }
      />

      {error !== null ? (
        <ErrorState
          message="Couldn't load instances"
          onRetry={() => void load()}
          className="min-h-[320px]"
        />
      ) : loading ? (
        <LoadingSkeleton
          variant={viewMode === "grid" ? "cards" : "rows"}
          count={viewMode === "grid" ? 6 : 7}
        />
      ) : instances.length === 0 ? (
        <>
          <div className="mb-3 flex items-center justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setGroupDialog({ kind: "new" })}
            >
              <FolderPlus />
              New group
            </Button>
          </div>
          <EmptyState
            title="No instances yet"
            action={{ label: "Create instance", onClick: () => navigate("/instances/new") }}
            secondaryAction={{
              label: "Import modpack",
              onClick: () => navigate("/instances/new?source=import"),
            }}
            className="min-h-[320px]"
          />
        </>
      ) : filteredInstances.length === 0 ? (
        <EmptyState
          title="No matching instances"
          description={`No instances match “${query.trim()}”.`}
          action={{ label: "Clear search", onClick: () => setQuery("") }}
          className="min-h-[320px]"
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setGroupDialog({ kind: "new" })}
            >
              <FolderPlus />
              New group
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate("/instances/new?source=import")}
            >
              <FolderInput />
              Import modpack
            </Button>
          </div>

          {viewMode === "grid" ? (
            groups.length === 0 ? (
              renderCards(filteredInstances)
            ) : (
              <div className="flex min-w-0 flex-col gap-6">
                {sections.map((section) => (
                  <InstanceGroupSection
                    key={section.key}
                    name={section.name}
                    count={section.instances.length}
                    collapsed={collapsed.includes(section.key)}
                    dragActive={draggingId !== null}
                    onToggle={() => toggleCollapsed(section.key)}
                    onDropInstance={(group) => void handleDropInstance(group)}
                    onRename={
                      section.name === null
                        ? undefined
                        : () => setGroupDialog({ kind: "rename", name: section.name! })
                    }
                    onDelete={
                      section.name === null
                        ? undefined
                        : () => setGroupDialog({ kind: "delete", name: section.name! })
                    }
                  >
                    {section.instances.length === 0 ? (
                      <p className="rounded-md border border-dashed border-border py-8 text-center text-[12px] text-muted-foreground">
                        No instances in this group
                      </p>
                    ) : (
                      renderCards(section.instances)
                    )}
                  </InstanceGroupSection>
                ))}
              </div>
            )
          ) : (
            <InstanceListView
              sections={listSections}
              showGroupHeaders={groups.length > 0}
              collapsed={collapsed}
              groups={groups}
              dragActive={draggingId !== null}
              draggingId={draggingId}
              installedVersions={installedVersions}
              runningIds={runningIds}
              launchingId={launchingId}
              busyId={busyId}
              renamingId={renamingId}
              onToggleGroup={toggleCollapsed}
              onDropInstance={(group) => void handleDropInstance(group)}
              onRenameGroup={(name) => setGroupDialog({ kind: "rename", name })}
              onDeleteGroup={(name) => setGroupDialog({ kind: "delete", name })}
              onSettings={(target) => navigate(`/instances/${encodeURIComponent(target.id)}/settings`)}
              onDelete={setDeleting}
              onDuplicate={(instance) => void handleDuplicate(instance)}
              onRename={(instance) => setRenamingId(instance.id)}
              onOpenFolder={(instance) => void handleOpenFolder(instance)}
              onMoveToGroup={(instance, group) => void moveInstanceToGroup(instance, group)}
              onExport={(instance, kind) => void handleExport(instance, kind)}
              onInstall={(instance) =>
                setPrepareTarget({ instance, mode: "install" })
              }
              onPlay={(instance) => void handlePlay(instance)}
              onKill={(instance) => void handleKill(instance)}
              onDragStart={(instance) => setDraggingId(instance.id)}
              onDragEnd={() => setDraggingId(null)}
              onRenameStart={(instance) => setRenamingId(instance.id)}
              onRenameCancel={() => setRenamingId(null)}
              onRenameSave={(instance, name) => handleRenameSave(instance, name)}
            />
          )}
        </div>
      )}

      <DeleteConfirmDialog
        instance={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => void load()}
      />

      <NewGroupDialog
        open={groupDialog?.kind === "new"}
        onOpenChange={(open) => {
          if (!open) setGroupDialog(null);
        }}
        onCreated={() => void load()}
      />
      <RenameGroupDialog
        group={groupDialog?.kind === "rename" ? groupDialog.name : null}
        onClose={() => setGroupDialog(null)}
        onRenamed={() => void load()}
      />
      <DeleteGroupDialog
        group={groupDialog?.kind === "delete" ? groupDialog.name : null}
        onClose={() => setGroupDialog(null)}
        onDeleted={() => void load()}
      />

      <InstallProgressDialog
        versionId={prepareTarget?.instance.mcVersion ?? null}
        instanceName={prepareTarget?.instance.name}
        mode={prepareTarget?.mode ?? "install"}
        // For Play the dialog runs the whole launch, so the same progress
        // bar covers the install that happens before the game starts.
        start={
          prepareTarget?.mode === "launch"
            ? async () => {
                await launchInstance(prepareTarget.instance.id, null);
              }
            : undefined
        }
        onClose={() => setPrepareTarget(null)}
        onInstalled={handlePrepareFinished}
      />
    </div>
  );
}
