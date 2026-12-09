// Instances page: Continue hero banner above a 12px-gap card grid (56px
// icons, lazy screenshot covers) or a framed list (40px icons), backed by
// the existing Tauri command wrappers in src/lib.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  ChevronsDownUp,
  ChevronsUpDown,
  FolderInput,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from "lucide-react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { ContinueHeroBanner } from "@/components/instances/ContinueHeroBanner";
import { DeleteConfirmDialog } from "@/components/instances/DeleteConfirmDialog";
import { DeleteGroupDialog } from "@/components/instances/DeleteGroupDialog";
import { useInstallProgress } from "@/components/instances/InstallProgressProvider";
import { InstanceCard } from "@/components/instances/InstanceCard";
import { InstanceGroupSection } from "@/components/instances/InstanceGroupSection";
import {
  InstanceListView,
  type InstanceSection,
} from "@/components/instances/InstanceListView";
import { NewGroupDialog } from "@/components/instances/NewGroupDialog";
import { RenameGroupDialog } from "@/components/instances/RenameGroupDialog";
import { formatLoaderName } from "@/components/instances/instanceFormat";
import { AppLogoMark } from "@/components/shell/AppLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFlipList } from "@/hooks/useFlipList";
import { clearGameLogs, useHasGameLogs } from "@/hooks/useGameLogs";
import { listGroups, setInstanceGroup } from "@/lib/groups";
import { isVersionInstalled, STAGE_LABELS } from "@/lib/install";
import {
  getStoredInstanceView,
  setStoredInstanceView,
  type InstanceViewMode,
} from "@/lib/instanceView";
import {
  duplicateInstance,
  listInstances,
  openInstancePath,
  updateInstance,
  type Instance,
} from "@/lib/instances";
import {
  killInstance,
  launchInstance,
  listRunningInstances,
  onGameExited,
} from "@/lib/launch";
import { exportInstanceMrpack, exportInstanceZip } from "@/lib/packs";

/** localStorage key that remembers which group sections are collapsed. */
const COLLAPSED_KEY = "atomicmc.collapsedGroups";

/** localStorage key that remembers the chosen sort order. */
const SORT_KEY = "atomicmc.instancesSort";

/** Section key of the built-in "ungrouped" section (not a real group). */
const UNGROUPED_KEY = "__ungrouped";

/** Supported sort modes for the Instances page. */
type SortMode = "name" | "lastPlayed" | "playTime" | "version";

const SORT_LABELS: Record<SortMode, string> = {
  name: "Name",
  lastPlayed: "Last played",
  playTime: "Play time",
  version: "Version",
};

function isSortMode(value: string): value is SortMode {
  return (
    value === "name" ||
    value === "lastPlayed" ||
    value === "playTime" ||
    value === "version"
  );
}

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

/** Reads the saved sort mode from localStorage (defaults to Name). */
function loadSortMode(): SortMode {
  try {
    const raw = localStorage.getItem(SORT_KEY);
    return raw !== null && isSortMode(raw) ? raw : "name";
  } catch {
    return "name";
  }
}

/** Compares two instances according to the selected sort mode. */
function compareInstances(a: Instance, b: Instance, sortMode: SortMode): number {
  switch (sortMode) {
    case "lastPlayed": {
      const aTime = a.lastPlayed ?? -1;
      const bTime = b.lastPlayed ?? -1;
      if (bTime !== aTime) return bTime - aTime;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    }
    case "playTime": {
      if (b.playTime !== a.playTime) return b.playTime - a.playTime;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    }
    case "version": {
      const cmp = b.mcVersion.localeCompare(a.mcVersion, undefined, {
        numeric: true,
        sensitivity: "base",
      });
      if (cmp !== 0) return cmp;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    }
    case "name":
    default:
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  }
}

/** Picks the most recently played instance, or the first instance if none was played. */
function pickContinueInstance(instances: Instance[]): Instance | null {
  if (instances.length === 0) return null;
  let latest: Instance | null = null;
  for (const instance of instances) {
    if (instance.lastPlayed === null) continue;
    if (latest === null || (latest.lastPlayed ?? -1) < instance.lastPlayed) {
      latest = instance;
    }
  }
  return latest ?? instances[0];
}

/** Shows all game instances in grid or list view. */
export default function InstancesPage() {
  const navigate = useNavigate();
  const [instances, setInstances] = useState<Instance[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<string[]>(loadCollapsedSections);
  const [viewMode, setViewMode] = useState<InstanceViewMode>(getStoredInstanceView);
  const [sortMode, setSortMode] = useState<SortMode>(loadSortMode);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [installedVersions, setInstalledVersions] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const hasLogs = useHasGameLogs();

  const { job, startJob } = useInstallProgress();
  const launchingId =
    job !== null && job.error === null && job.request.mode === "launch"
      ? job.request.instanceId
      : null;

  const activeJob = useMemo(() => {
    if (job === null || job.error !== null) return null;
    const stage = job.progress?.stage ?? "preparing";
    const stageLabel =
      stage === "preparing"
        ? job.request.mode === "launch"
          ? "Preparing to play"
          : "Preparing install"
        : (STAGE_LABELS[stage] ?? stage);
    return {
      instanceId: job.request.instanceId,
      progress: {
        percent: job.percent,
        stageLabel,
      },
    };
  }, [job]);

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [groupDialog, setGroupDialog] = useState<
    { kind: "new" } | { kind: "rename"; name: string } | { kind: "delete"; name: string } | null
  >(null);
  const [deleting, setDeleting] = useState<Instance | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);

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
      setSelectedId((current) =>
        current !== null && list.some((item) => item.id === current) ? current : null,
      );

      const versions = [...new Set(list.map((instance) => instance.mcVersion))];
      const flags = await Promise.all(
        versions.map(
          async (versionId) => [versionId, await isVersionInstalled(versionId)] as const,
        ),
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

  function changeViewMode(next: InstanceViewMode) {
    setViewMode(next);
    setStoredInstanceView(next);
  }

  function changeSortMode(next: SortMode) {
    setSortMode(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      // Storage may be unavailable; the UI still works for this session.
    }
  }

  function handleOpenInstance(instance: Instance) {
    navigate(`/instances/${encodeURIComponent(instance.id)}/overview`);
  }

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

  async function handleExport(instance: Instance, kind: "mrpack" | "zip") {
    setBusyId(instance.id);
    try {
      const saved =
        kind === "mrpack"
          ? await exportInstanceMrpack(instance)
          : await exportInstanceZip(instance);
      if (saved) toast.success(`Exported “${instance.name}”`);
    } catch (err: unknown) {
      toast.error("Could not export the instance", { description: String(err) });
    } finally {
      setBusyId(null);
    }
  }

  function handlePlay(instance: Instance) {
    setSelectedId(instance.id);
    startJob({
      versionId: instance.mcVersion,
      instanceId: instance.id,
      instanceName: instance.name,
      mode: "launch",
      start: async () => {
        clearGameLogs(instance.id);
        await launchInstance(instance.id, null);
      },
      onComplete: () => {
        setInstalledVersions((previous) => ({
          ...previous,
          [instance.mcVersion]: true,
        }));
        setRunningIds((previous) =>
          previous.includes(instance.id) ? previous : [...previous, instance.id],
        );
      },
    });
  }

  function handleInstall(instance: Instance) {
    setSelectedId(instance.id);
    startJob({
      versionId: instance.mcVersion,
      instanceId: instance.id,
      instanceName: instance.name,
      mode: "install",
      onComplete: () => {
        setInstalledVersions((previous) => ({
          ...previous,
          [instance.mcVersion]: true,
        }));
      },
    });
  }

  async function handleKill(instance: Instance) {
    try {
      await killInstance(instance.id);
      toast.success(`Stopped “${instance.name}”`);
    } catch (err: unknown) {
      toast.error("Could not stop the game", { description: String(err) });
    }
  }

  async function handleOpenFolder(instance: Instance) {
    try {
      await openInstancePath(instance.id, "minecraft");
    } catch (err: unknown) {
      toast.error("Could not open the instance folder", { description: String(err) });
    }
  }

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

  function saveCollapsed(next: string[]) {
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
    } catch {
      // Storage may be unavailable; the UI still works, it just forgets.
    }
  }

  function toggleCollapsed(key: string) {
    setCollapsed((previous) => {
      const next = previous.includes(key)
        ? previous.filter((other) => other !== key)
        : [...previous, key];
      saveCollapsed(next);
      return next;
    });
  }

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

  async function handleDropInstance(group: string | null) {
    const id = draggingId;
    setDraggingId(null);
    if (id === null) return;
    const instance = instances.find((candidate) => candidate.id === id);
    if (!instance) return;
    await moveInstanceToGroup(instance, group);
  }

  const visibleInstances = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered =
      needle === ""
        ? instances
        : instances.filter((instance) => {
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

    return [...filtered].sort((a, b) => compareInstances(a, b, sortMode));
  }, [instances, query, sortMode]);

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

    for (const instance of visibleInstances) {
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

    extra.sort((a, b) =>
      (a.name ?? "").toLowerCase().localeCompare((b.name ?? "").toLowerCase()),
    );
    if (groups.length > 0 || ungrouped.instances.length > 0) {
      result.push(...extra, ungrouped);
    }
    return result;
  }, [groups, visibleInstances]);

  const listSections =
    sections.length > 0
      ? sections
      : [{ key: UNGROUPED_KEY, name: null, instances: visibleInstances }];

  const allSectionKeys = useMemo(() => sections.map((section) => section.key), [sections]);
  const allCollapsed =
    allSectionKeys.length > 0 && allSectionKeys.every((key) => collapsed.includes(key));

  function toggleAllSections() {
    if (allCollapsed) {
      setCollapsed([]);
      saveCollapsed([]);
    } else {
      setCollapsed(allSectionKeys);
      saveCollapsed(allSectionKeys);
    }
  }

  const flipSignature = useMemo(
    () =>
      groups.length === 0
        ? visibleInstances.map((item) => item.id).join(",")
        : sections
            .map(
              (section) =>
                `${section.key}:${section.instances.map((item) => item.id).join(",")}`,
            )
            .join("|"),
    [groups.length, sections, visibleInstances],
  );
  const registerFlipItem = useFlipList(flipSignature, viewMode);

  const runningCount = useMemo(
    () => instances.filter((instance) => runningIds.includes(instance.id)).length,
    [instances, runningIds],
  );

  const continueInstance = useMemo(() => pickContinueInstance(instances), [instances]);
  const showHero =
    !loading &&
    error === null &&
    viewMode === "grid" &&
    continueInstance !== null &&
    visibleInstances.length > 0;

  // Keep at most one filled primary button on the page at any time.
  // When the hero Play or EmptyState CTA owns primary, Create instance is tonal.
  const emptyOwnsPrimary = !loading && error === null && instances.length === 0;
  const headerCreateVariant = showHero || emptyOwnsPrimary ? "tonal" : "default";

  function renderCards(list: Instance[], startIndex = 0) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {list.map((instance, index) => {
          const inlineProgress =
            activeJob !== null && activeJob.instanceId === instance.id
              ? activeJob.progress
              : null;

          return (
            <InstanceCard
              key={instance.id}
              instance={instance}
              groups={groups}
              selected={selectedId === instance.id}
              busy={busyId === instance.id}
              installed={installedVersions[instance.mcVersion] === true}
              running={runningIds.includes(instance.id)}
              launching={launchingId === instance.id}
              installProgress={inlineProgress}
              hasLog={hasLogs.has(instance.id)}
              dragging={draggingId === instance.id}
              renaming={renamingId === instance.id}
              flipRef={registerFlipItem(instance.id)}
              staggerIndex={startIndex + index}
              onSelect={(target) => setSelectedId(target.id)}
              onOpen={handleOpenInstance}
              onDragStart={(target) => setDraggingId(target.id)}
              onDragEnd={() => setDraggingId(null)}
              onSettings={(target) =>
                navigate(`/instances/${encodeURIComponent(target.id)}/settings`)
              }
              onDelete={setDeleting}
              onDuplicate={(target) => void handleDuplicate(target)}
              onRename={(target) => setRenamingId(target.id)}
              onOpenFolder={(target) => void handleOpenFolder(target)}
              onMoveToGroup={(target, group) => void moveInstanceToGroup(target, group)}
              onExport={(target, kind) => void handleExport(target, kind)}
              onInstall={handleInstall}
              onPlay={(target) => handlePlay(target)}
              onKill={(target) => void handleKill(target)}
              onShowLog={(target) =>
                navigate(`/instances/${encodeURIComponent(target.id)}/logs`)
              }
              onRenameStart={(target) => setRenamingId(target.id)}
              onRenameCancel={() => setRenamingId(null)}
              onRenameSave={(target, name) => handleRenameSave(target, name)}
            />
          );
        })}
      </div>
    );
  }

  let gridCardOffset = 0;

  return (
    <div className="flex min-h-full min-w-0 flex-col">
      <PageHeader
        title="Instances"
        actions={
          <>
            <form
              role="search"
              onSubmit={(event) => event.preventDefault()}
              className="relative w-48 sm:w-56"
            >
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden
              />
              <Input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search instances"
                aria-label="Search instances"
                disabled={loading || error !== null || instances.length === 0}
                className={query !== "" ? "h-8 pr-8 pl-9" : "h-8 pl-9"}
              />
              {query !== "" && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  title="Clear search"
                  className="absolute top-0 right-0 inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-state hover:text-foreground active:scale-[0.94]"
                >
                  <X className="size-3.5" strokeWidth={1.75} aria-hidden />
                </button>
              )}
            </form>

            <Select
              value={sortMode}
              onValueChange={(value) => {
                if (isSortMode(value)) changeSortMode(value);
              }}
              disabled={loading || error !== null || instances.length === 0}
            >
              <SelectTrigger
                size="sm"
                aria-label="Sort instances"
                title={`Sort by ${SORT_LABELS[sortMode]}`}
                className="w-[128px]"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                  <ArrowUpDown
                    className="size-3.5 shrink-0 text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="name">Name</SelectItem>
                <SelectItem value="lastPlayed">Last played</SelectItem>
                <SelectItem value="playTime">Play time</SelectItem>
                <SelectItem value="version">Version</SelectItem>
              </SelectContent>
            </Select>

            <SegmentedControl
              value={viewMode}
              onValueChange={changeViewMode}
              ariaLabel="Instance view"
              iconOnly
              options={[
                {
                  value: "grid",
                  label: "Grid view",
                  icon: <LayoutGrid className="size-4" strokeWidth={1.75} aria-hidden />,
                },
                {
                  value: "list",
                  label: "List view",
                  icon: <List className="size-4" strokeWidth={1.75} aria-hidden />,
                },
              ]}
            />

            <Button
              type="button"
              variant={headerCreateVariant}
              onClick={() => navigate("/instances/new")}
            >
              <Plus strokeWidth={1.75} />
              Create instance
            </Button>
          </>
        }
      />

      {error !== null ? (
        <ErrorState
          message="Couldn't load instances"
          onRetry={() => void load()}
          className="view-enter min-h-[320px]"
        />
      ) : loading ? (
        <LoadingSkeleton
          variant={viewMode === "grid" ? "cards" : "rows"}
          count={viewMode === "grid" ? 6 : 7}
        />
      ) : instances.length === 0 ? (
        <div className="view-enter flex flex-col">
          <div className="mb-3 flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setGroupDialog({ kind: "new" })}
            >
              <FolderPlus strokeWidth={1.75} />
              New group
            </Button>
          </div>
          <EmptyState
            icon={<AppLogoMark size={64} className="rounded-[14px]" />}
            title="No instances yet"
            description="Create a new Minecraft instance or import an existing modpack."
            action={{
              label: "Create instance",
              onClick: () => navigate("/instances/new"),
              icon: <Plus strokeWidth={1.75} />,
            }}
            secondaryAction={{
              label: "Import modpack",
              onClick: () => navigate("/instances/new?source=import"),
            }}
            className="min-h-[320px]"
          />
        </div>
      ) : (
        <div className="view-enter flex min-w-0 flex-col gap-5">
          {showHero && continueInstance !== null && (
            <ContinueHeroBanner
              instance={continueInstance}
              installed={installedVersions[continueInstance.mcVersion] === true}
              running={runningIds.includes(continueInstance.id)}
              launching={launchingId === continueInstance.id}
              hasLog={hasLogs.has(continueInstance.id)}
              installProgress={
                activeJob !== null && activeJob.instanceId === continueInstance.id
                  ? activeJob.progress
                  : null
              }
              onOpen={handleOpenInstance}
              onPlay={handlePlay}
              onInstall={handleInstall}
              onKill={(target) => void handleKill(target)}
              onShowLog={(target) =>
                navigate(`/instances/${encodeURIComponent(target.id)}/logs`)
              }
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase tabular-nums">
                {query.trim() === ""
                  ? `${instances.length} ${instances.length === 1 ? "instance" : "instances"}`
                  : `${visibleInstances.length} of ${instances.length} shown`}
              </span>
              {runningCount > 0 && (
                <StatusBadge
                  status="running"
                  label={`${runningCount} running`}
                  className="tabular-nums"
                />
              )}
              {groups.length > 0 && visibleInstances.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={toggleAllSections}
                >
                  {allCollapsed ? (
                    <ChevronsUpDown strokeWidth={1.75} />
                  ) : (
                    <ChevronsDownUp strokeWidth={1.75} />
                  )}
                  {allCollapsed ? "Expand all" : "Collapse all"}
                </Button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setGroupDialog({ kind: "new" })}
              >
                <FolderPlus strokeWidth={1.75} />
                New group
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => navigate("/instances/new?source=import")}
              >
                <FolderInput strokeWidth={1.75} />
                Import modpack
              </Button>
            </div>
          </div>

          {visibleInstances.length === 0 ? (
            <EmptyState
              title="No matching instances"
              description={`No instances match “${query.trim()}”.`}
              action={{ label: "Clear search", onClick: () => setQuery("") }}
              className="view-enter min-h-[320px]"
            />
          ) : viewMode === "grid" ? (
            <div key="grid-view" className="view-enter">
              {groups.length === 0 ? (
                renderCards(visibleInstances)
              ) : (
                <div className="flex min-w-0 flex-col gap-6">
                  {sections.map((section) => {
                    const offset = gridCardOffset;
                    gridCardOffset += section.instances.length;

                    return (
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
                          renderCards(section.instances, offset)
                        )}
                      </InstanceGroupSection>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div key="list-view" className="view-enter">
              <InstanceListView
                sections={listSections}
                showGroupHeaders={groups.length > 0}
                collapsed={collapsed}
                groups={groups}
                selectedId={selectedId}
                dragActive={draggingId !== null}
                draggingId={draggingId}
                installedVersions={installedVersions}
                runningIds={runningIds}
                launchingId={launchingId}
                activeJob={activeJob}
                hasLogs={hasLogs}
                busyId={busyId}
                renamingId={renamingId}
                registerFlipItem={registerFlipItem}
                onToggleGroup={toggleCollapsed}
                onDropInstance={(group) => void handleDropInstance(group)}
                onRenameGroup={(name) => setGroupDialog({ kind: "rename", name })}
                onDeleteGroup={(name) => setGroupDialog({ kind: "delete", name })}
                onSelect={(target) => setSelectedId(target.id)}
                onOpen={handleOpenInstance}
                onSettings={(target) =>
                  navigate(`/instances/${encodeURIComponent(target.id)}/settings`)
                }
                onDelete={setDeleting}
                onDuplicate={(instance) => void handleDuplicate(instance)}
                onRename={(instance) => setRenamingId(instance.id)}
                onOpenFolder={(instance) => void handleOpenFolder(instance)}
                onMoveToGroup={(instance, group) => void moveInstanceToGroup(instance, group)}
                onExport={(instance, kind) => void handleExport(instance, kind)}
                onInstall={handleInstall}
                onPlay={(instance) => handlePlay(instance)}
                onKill={(instance) => void handleKill(instance)}
                onShowLog={(instance) =>
                  navigate(`/instances/${encodeURIComponent(instance.id)}/logs`)
                }
                onDragStart={(instance) => setDraggingId(instance.id)}
                onDragEnd={() => setDraggingId(null)}
                onRenameStart={(instance) => setRenamingId(instance.id)}
                onRenameCancel={() => setRenamingId(null)}
                onRenameSave={(instance, name) => handleRenameSave(instance, name)}
              />
            </div>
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
    </div>
  );
}
