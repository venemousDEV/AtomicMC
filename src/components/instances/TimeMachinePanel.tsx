// Time Machine tab for one instance: a horizontal timeline of snapshots, the
// selected snapshot's details with a Restore button, the full list grouped by
// day, and the per-instance scope control with the disk space in use.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import {
  Camera,
  History,
  LoaderCircle,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { RestoreSnapshotDialog } from "@/components/instances/RestoreSnapshotDialog";
import ActivityRibbon from "@/components/reactbits/ActivityRibbon";
import ChapterRail from "@/components/reactbits/ChapterRail";
import HoldButton from "@/components/reactbits/HoldButton";
import SloshGauge from "@/components/reactbits/SloshGauge";
import TimeWheel from "@/components/reactbits/TimeWheel";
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
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n, type MessageKey } from "@/i18n";
import { getConfig, type LauncherConfig, type TimeMachineScope } from "@/lib/config";
import { formatBytes } from "@/lib/install";
import {
  getInstance,
  updateInstance,
  type Instance,
} from "@/lib/instances";
import { onGameExited } from "@/lib/launch";
import {
  createSnapshot,
  deleteSnapshot,
  listSnapshots,
  onTimeMachineWarning,
  timeMachineUsage,
  type SnapshotInfo,
  type SnapshotReason,
} from "@/lib/timeMachine";

/** The snapshot tank is drawn against this friendly reference size. */
const USAGE_REFERENCE_BYTES = 1024 * 1024 * 1024;

/** The scope control adds "default" on top of the three stored levels. */
type ScopeChoice = TimeMachineScope | "default";

/** Scopes in the order shown in the segmented control. */
const SCOPE_ORDER: readonly ScopeChoice[] = [
  "default",
  "modsAndConfigs",
  "plusWorlds",
  "everything",
];

/** Short labels for every scope choice. */
const SCOPE_LABELS: Record<ScopeChoice, MessageKey> = {
  default: "timeMachine.scope.default",
  modsAndConfigs: "timeMachine.scope.modsAndConfigs",
  plusWorlds: "timeMachine.scope.plusWorlds",
  everything: "timeMachine.scope.everything",
};

/** One-line explanation of what each stored scope saves. */
const SCOPE_HELP: Record<TimeMachineScope, MessageKey> = {
  modsAndConfigs: "timeMachine.scopeHelp.modsAndConfigs",
  plusWorlds: "timeMachine.scopeHelp.plusWorlds",
  everything: "timeMachine.scopeHelp.everything",
};

/** Plain-word title for why a snapshot was taken. */
const REASON_LABELS: Record<SnapshotReason, MessageKey> = {
  manual: "timeMachine.reason.manual",
  beforeChange: "timeMachine.reason.beforeChange",
  gameExit: "timeMachine.reason.gameExit",
  beforeRestore: "timeMachine.reason.beforeRestore",
};

/** One day's snapshots in the list below the timeline. */
interface DayGroup {
  key: string;
  label: string;
  items: SnapshotInfo[];
}

/** A date without the time, used to group snapshots by day. */
function dayKey(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Day heading: Today, Yesterday or a short date. */
function dayLabel(
  ms: number,
  todayLabel: string,
  yesterdayLabel: string,
): string {
  const date = new Date(ms);
  const now = new Date();
  const startOfDay = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / dayMs);
  if (daysAgo === 0) return todayLabel;
  if (daysAgo === 1) return yesterdayLabel;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Time of day shown on each list row ("14:05"). */
function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Full date and time of a snapshot. */
function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Splits snapshots (newest first) into day groups, keeping that order. */
function groupByDay(
  snapshots: SnapshotInfo[],
  todayLabel: string,
  yesterdayLabel: string,
): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const snapshot of snapshots) {
    const key = dayKey(snapshot.createdMs);
    const last = groups[groups.length - 1];
    if (last !== undefined && last.key === key) {
      last.items.push(snapshot);
    } else {
      groups.push({
        key,
        label: dayLabel(snapshot.createdMs, todayLabel, yesterdayLabel),
        items: [snapshot],
      });
    }
  }
  return groups;
}

interface TimeMachinePanelProps {
  /** The instance whose snapshots are shown. */
  instance: Instance;
  /** True while this instance's game is running (restore is refused then). */
  running: boolean;
  /** Called with the saved instance after the scope (or version) changed. */
  onInstanceUpdated: (instance: Instance) => void;
}

/** The Time Machine tab of an instance page. */
export function TimeMachinePanel({
  instance,
  running,
  onInstanceUpdated,
}: TimeMachinePanelProps) {
  const { t } = useI18n();
  const instanceId = instance.id;

  const [snapshots, setSnapshots] = useState<SnapshotInfo[] | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** The snapshot shown in the scrubber and details card. */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [savingScope, setSavingScope] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<SnapshotInfo | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SnapshotInfo | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** Identifies the newest load so slower old replies are ignored. */
  const requestId = useRef(0);
  const showSkeleton = useDelayedLoading(loading);

  /** Loads snapshots, disk usage and the launcher default scope. */
  const reload = useCallback(
    async (showSkeletonOnStart = false) => {
      const request = ++requestId.current;
      if (showSkeletonOnStart) {
        setLoading(true);
        setSnapshots(null);
      }
      setError(null);
      try {
        const [list, bytes, cfg] = await Promise.all([
          listSnapshots(instanceId),
          timeMachineUsage(instanceId),
          getConfig(),
        ]);
        if (request !== requestId.current) return;
        setSnapshots(list);
        setUsage(bytes);
        setConfig(cfg);
        // Keep the selected snapshot when it still exists; otherwise select
        // the newest one.
        setSelectedId((current) =>
          current !== null && list.some((snapshot) => snapshot.id === current)
            ? current
            : (list[0]?.id ?? null),
        );
      } catch (err: unknown) {
        if (request !== requestId.current) return;
        setError(String(err));
      } finally {
        if (showSkeletonOnStart && request === requestId.current) {
          setLoading(false);
        }
      }
    },
    [instanceId],
  );

  // Load once when the tab is shown.
  useEffect(() => {
    void reload(true);
    return () => {
      requestId.current += 1;
    };
  }, [reload]);

  // Refresh when this instance's game ends: the backend takes a GameExit
  // snapshot (for the world scopes) before announcing the exit.
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    void onGameExited((event) => {
      if (disposed || event.instanceId !== instanceId) return;
      void reload();
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((err: unknown) => {
        console.error("Could not subscribe to game exit events", err);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [instanceId, reload]);

  // Automatic snapshots that fail only warn: the game or change still went
  // ahead. Show a calm notice with the reason.
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    void onTimeMachineWarning((event) => {
      if (disposed || event.instanceId !== instanceId) return;
      toast.warning(t("timeMachine.warningTitle"), {
        id: `time-machine-warning-${instanceId}`,
        description: event.message,
      });
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((err: unknown) => {
        console.error("Could not subscribe to Time Machine warnings", err);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [instanceId, t]);

  const list = snapshots ?? [];

  // The scrubber puts the oldest snapshot on the left and the newest on the
  // right, the opposite of the newest-first order used everywhere else.
  const ordered = useMemo(
    () => (snapshots === null ? [] : [...snapshots].reverse()),
    [snapshots],
  );
  const selected =
    list.find((snapshot) => snapshot.id === selectedId) ?? list[0] ?? null;
  const selectedIndex =
    selected === null ? 0 : ordered.findIndex((item) => item.id === selected.id);

  const groups = useMemo(
    () =>
      groupByDay(
        snapshots ?? [],
        t("timeMachine.today"),
        t("timeMachine.yesterday"),
      ),
    [snapshots, t],
  );

  // One chapter per snapshot for the rail (oldest to newest), and one point
  // per snapshot for the disk usage ribbon.
  const railChapters = useMemo(
    () =>
      ordered.map((snapshot, index) => ({
        title: snapshot.label,
        start: index,
      })),
    [ordered],
  );
  const usagePoints = useMemo(
    () =>
      ordered.map((snapshot) => ({
        label: formatTime(snapshot.createdMs),
        value: snapshot.totalBytes,
      })),
    [ordered],
  );
  const dayOptions = useMemo(
    () => groups.map((group) => group.label),
    [groups],
  );
  const selectedDayLabel =
    groups.find((group) =>
      group.items.some((snapshot) => snapshot.id === selected?.id),
    )?.label ??
    dayOptions[0] ??
    "";
  const usageValue = Math.min(
    100,
    Math.max(0, Math.round(((usage ?? 0) / USAGE_REFERENCE_BYTES) * 100)),
  );
  const usageText = t("timeMachine.using", { size: formatBytes(usage ?? 0) });

  const scopeValue: ScopeChoice = instance.timeMachineScope ?? "default";
  const effectiveScope: TimeMachineScope =
    instance.timeMachineScope ?? config?.timeMachineScope ?? "modsAndConfigs";
  const scopeHelp =
    scopeValue === "default"
      ? t("timeMachine.scopeFollowingDefault", {
          scope: t(SCOPE_LABELS[effectiveScope]),
        })
      : t(SCOPE_HELP[effectiveScope]);

  /** Takes a manual snapshot now and selects it. */
  async function handleCreate() {
    if (creating) return;
    setCreating(true);
    try {
      const created = await createSnapshot(
        instanceId,
        t("timeMachine.manualLabel"),
      );
      toast.success(t("timeMachine.created", { label: created.label }));
      await reload();
      setSelectedId(created.id);
    } catch (err: unknown) {
      toast.error(t("timeMachine.createFailed"), { description: String(err) });
    } finally {
      setCreating(false);
    }
  }

  /** Saves the per-instance scope right away (null = use launcher default). */
  async function changeScope(next: ScopeChoice) {
    if (savingScope || next === scopeValue) return;
    setSavingScope(true);
    try {
      const updated = await updateInstance({
        ...instance,
        timeMachineScope: next === "default" ? null : next,
      });
      onInstanceUpdated(updated);
      toast.success(t("timeMachine.scopeSaved"));
    } catch (err: unknown) {
      toast.error(t("timeMachine.scopeFailed"), {
        description: String(err),
      });
    } finally {
      setSavingScope(false);
    }
  }

  /** Deletes the snapshot the confirm dialog is open for. */
  async function handleDelete() {
    if (deleteTarget === null || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await deleteSnapshot(instanceId, target.id);
      toast.success(t("timeMachine.deleted", { label: target.label }));
      setDeleteTarget(null);
      await reload();
    } catch (err: unknown) {
      toast.error(t("timeMachine.deleteFailed"), {
        description: String(err),
      });
    } finally {
      setDeleting(false);
    }
  }

  /** Refreshes after a restore: the instance version or loader may differ. */
  async function handleRestored(restored: SnapshotInfo) {
    try {
      const updated = await getInstance(instanceId);
      onInstanceUpdated(updated);
    } catch (err: unknown) {
      console.error("Could not refresh the instance after the restore", err);
    }
    await reload();
    setSelectedId(restored.id);
  }

  const createButton = (variant: "secondary" | "default") => (
    <Button
      type="button"
      variant={variant}
      onClick={() => void handleCreate()}
      disabled={creating || loading || error !== null}
    >
      {creating ? (
        <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
      ) : (
        <Camera strokeWidth={1.75} aria-hidden />
      )}
      {creating ? t("timeMachine.creating") : t("timeMachine.create")}
    </Button>
  );

  return (
    <div className="flex max-w-3xl flex-col gap-6 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-title font-medium text-foreground">
            {t("timeMachine.title")}
          </h2>
          <p className="mt-0.5 text-secondary text-muted-foreground">
            {t("timeMachine.subtitle")}
          </p>
        </div>
        {createButton("secondary")}
      </div>

      {showSkeleton ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">{t("timeMachine.loading")}</span>
          <div className="skeleton h-24 w-full rounded-xl" />
          <div className="skeleton h-40 w-full rounded-xl" />
          <div className="skeleton h-16 w-full rounded-xl" />
        </div>
      ) : error !== null ? (
        <ErrorState
          message={t("timeMachine.loadFailed")}
          details={error}
          onRetry={() => void reload(true)}
        />
      ) : snapshots === null ? null : snapshots.length === 0 ||
        selected === null ? (
        <EmptyState
          icon={
            <History
              className="size-8 text-muted-foreground"
              strokeWidth={1.5}
              aria-hidden
            />
          }
          title={t("timeMachine.emptyTitle")}
          description={t("timeMachine.emptyDescription")}
          action={{
            label: creating
              ? t("timeMachine.creating")
              : t("timeMachine.create"),
            onClick: () => void handleCreate(),
            disabled: creating,
            icon: creating ? (
              <LoaderCircle
                className="animate-spin"
                strokeWidth={1.75}
                aria-hidden
              />
            ) : (
              <Camera strokeWidth={1.75} aria-hidden />
            ),
          }}
          className="rounded-xl border border-border bg-card"
        />
      ) : (
        <>
          <section
            aria-label={t("timeMachine.timeline")}
            className="flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-start gap-3">
              {/* React Bits ChapterRail: one chapter per snapshot, the
                  playhead selects the snapshot shown below. */}
              <ChapterRail
                chapters={railChapters}
                duration={ordered.length}
                value={selectedIndex}
                valueText={t("timeMachine.timelineValue", {
                  index: selectedIndex + 1,
                  count: ordered.length,
                  label: selected.label,
                  when: formatWhen(selected.createdMs),
                })}
                onChange={(seconds) => {
                  const index = Math.min(
                    ordered.length - 1,
                    Math.max(0, Math.round(seconds)),
                  );
                  const picked = ordered[index];
                  if (picked !== undefined) setSelectedId(picked.id);
                }}
                format={(seconds) =>
                  `${Math.min(ordered.length, Math.round(seconds) + 1)} / ${ordered.length}`
                }
                showTime={false}
                snap
                step={1}
                accentColor="var(--primary)"
                surfaceColor="var(--card)"
                inkColor="var(--foreground)"
                ariaLabel={t("timeMachine.timeline")}
                className="min-w-0 flex-1 basis-[280px]"
              />
              <div className="flex shrink-0 flex-col gap-1.5">
                <span className="text-meta text-muted-foreground">
                  Jump to day
                </span>
                {/* React Bits TimeWheel (list mode): jump to a day group. */}
                <TimeWheel
                  options={dayOptions}
                  value={selectedDayLabel}
                  onChange={(label) => {
                    const group = groups.find((item) => item.label === label);
                    const newest = group?.items[0];
                    if (newest !== undefined) setSelectedId(newest.id);
                  }}
                  rowHeight={32}
                  visibleRows={3}
                  fontSize={16}
                  surfaceColor="var(--card)"
                  selectionColor="var(--muted)"
                  inkColor="var(--foreground)"
                  ariaLabel="Jump to day"
                />
              </div>
            </div>
            {/* React Bits ActivityRibbon: snapshot size over time. */}
            <ActivityRibbon
              data={usagePoints}
              index={selectedIndex}
              onIndexChange={(index) => {
                const picked = ordered[index];
                if (picked !== undefined) setSelectedId(picked.id);
              }}
              label={t("timeMachine.fieldSize")}
              unit=""
              formatValue={formatBytes}
              color="var(--primary)"
              height={72}
              showGrid={false}
              showDelta
              showRange={ordered.length > 1}
            />
          </section>

          <section
            aria-labelledby="time-machine-selected-title"
            className="flex flex-col gap-4 rounded-xl border border-control-border bg-card p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-meta text-muted-foreground">
                  {t("timeMachine.selected")}
                </p>
                <h3
                  id="time-machine-selected-title"
                  className="text-title font-medium break-words text-foreground"
                >
                  {selected.label}
                </h3>
                <p className="text-secondary text-muted-foreground">
                  {formatWhen(selected.createdMs)}
                </p>
              </div>
              <Button
                type="button"
                onClick={() => setRestoreTarget(selected)}
              >
                <RotateCcw strokeWidth={1.75} aria-hidden />
                {t("timeMachine.restore")}
              </Button>
            </div>

            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border pt-4 text-meta sm:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-muted-foreground">
                  {t("timeMachine.fieldWhy")}
                </dt>
                <dd className="text-foreground">
                  {t(REASON_LABELS[selected.reason])}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-muted-foreground">
                  {t("timeMachine.fieldSize")}
                </dt>
                <dd className="text-foreground">
                  {formatBytes(selected.totalBytes)} ·{" "}
                  {selected.fileCount === 1
                    ? t("timeMachine.fileCountOne")
                    : t("timeMachine.fileCountMany", {
                        count: selected.fileCount,
                      })}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-muted-foreground">
                  {t("timeMachine.fieldWorlds")}
                </dt>
                <dd className="break-words text-foreground">
                  {selected.worlds.length > 0
                    ? selected.worlds.join(", ")
                    : t("timeMachine.noWorlds")}
                </dd>
              </div>
            </dl>
          </section>

          <section
            aria-labelledby="time-machine-list-title"
            className="flex flex-col gap-3"
          >
            <h3
              id="time-machine-list-title"
              className="text-body font-medium text-foreground"
            >
              {t("timeMachine.allSnapshots")}
            </h3>
            {groups.map((group) => (
              <div key={group.key} className="flex flex-col gap-2">
                <h4 className="text-meta font-medium text-muted-foreground">
                  {group.label}
                </h4>
                <ul className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
                  {group.items.map((snapshot) => {
                    const active = snapshot.id === selected.id;
                    return (
                      <li
                        key={snapshot.id}
                        className={cn(
                          "flex items-center gap-2 border-t border-border pr-2 pl-2 transition-state first:border-t-0",
                          active && "bg-muted",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedId(snapshot.id)}
                          aria-pressed={active}
                          className="flex min-w-0 flex-1 flex-col items-start gap-0.5 rounded-md px-2 py-3 text-left outline-none transition-state focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="max-w-full truncate text-body font-medium text-foreground">
                            {snapshot.label}
                          </span>
                          <span className="max-w-full truncate text-meta text-muted-foreground">
                            {formatTime(snapshot.createdMs)} ·{" "}
                            {t(REASON_LABELS[snapshot.reason])} ·{" "}
                            {formatBytes(snapshot.totalBytes)}
                          </span>
                        </button>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("timeMachine.deleteLabel", {
                                label: snapshot.label,
                              })}
                              onClick={() => setDeleteTarget(snapshot)}
                            >
                              <Trash2 strokeWidth={1.75} aria-hidden />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {t("timeMachine.delete")}
                          </TooltipContent>
                        </Tooltip>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}

      {!showSkeleton && error === null && config !== null && (
        <section
          aria-labelledby="time-machine-scope-title"
          className="flex flex-col gap-3 border-t border-border pt-4"
        >
          <div className="min-w-0">
            <h3
              id="time-machine-scope-title"
              className="text-body font-medium text-foreground"
            >
              {t("timeMachine.scopeTitle")}
            </h3>
            <p className="mt-0.5 text-meta text-muted-foreground">
              {scopeHelp}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SegmentedControl<ScopeChoice>
              value={scopeValue}
              onValueChange={(next) => void changeScope(next)}
              ariaLabel={t("timeMachine.scopeTitle")}
              disabled={savingScope}
              options={SCOPE_ORDER.map((choice) => ({
                value: choice,
                label: t(SCOPE_LABELS[choice]),
              }))}
            />
            <div className="flex items-center gap-2">
              {/* React Bits SloshGauge: snapshot disk usage, read-only. */}
              <SloshGauge
                value={usageValue}
                interactive={false}
                showValue={false}
                width={32}
                height={48}
                radius={10}
                ticks={0}
                tilt={0.2}
                liquidColor="var(--primary)"
                glassColor="var(--card)"
                ariaLabel={usageText}
              />
              <span className="text-meta text-muted-foreground">
                {usageText}
              </span>
            </div>
          </div>
        </section>
      )}

      <RestoreSnapshotDialog
        instanceId={instanceId}
        snapshot={restoreTarget}
        running={running}
        onClose={() => setRestoreTarget(null)}
        onRestored={(restored) => void handleRestored(restored)}
      />

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("timeMachine.deleteDialogTitle", {
                label: deleteTarget?.label ?? "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("timeMachine.deleteDialogBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={deleting}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <HoldButton disabled={deleting} onHold={() => void handleDelete()}>
              {deleting ? (
                <>
                  <LoaderCircle
                    className="animate-spin"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  {t("timeMachine.deleting")}
                </>
              ) : (
                t("timeMachine.delete")
              )}
            </HoldButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
