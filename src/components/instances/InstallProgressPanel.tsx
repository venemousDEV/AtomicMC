// Non-blocking docked panel for installs, launches and a running game.
// It is mounted in the app shell, not in a dialog, so the rest of the window
// stays usable while work continues.

import { useEffect, useRef, useState } from "react";
import {
  Box,
  CircleAlert,
  FileText,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import { useNavigate } from "react-router";

import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useInstallProgress } from "@/components/instances/InstallProgressProvider";
import {
  formatBytes,
  formatSpeed,
  STAGE_LABELS,
} from "@/lib/install";

/** The glass surface, border and shadow shared by every panel state. */
const PANEL_CLASS =
  "glass fixed right-5 bottom-5 z-40 flex w-[360px] max-w-[calc(100vw-2.5rem)] flex-col gap-3 rounded-md border p-4 shadow-xl dark:shadow-2xl";

/** Docked install, failure and running-game panel. */
export function InstallProgressPanel() {
  const navigate = useNavigate();
  const {
    job,
    runningGame,
    stoppingGame,
    retry,
    dismiss,
    cancel,
    stopGame,
  } = useInstallProgress();
  const [collapsed, setCollapsed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const previousStage = useRef<string | null>(null);

  const stage = job?.progress?.stage ?? "preparing";
  const stageLabel =
    stage === "preparing"
      ? job?.request.mode === "launch"
        ? "Preparing to play"
        : "Preparing install"
      : (STAGE_LABELS[stage] ?? stage);
  const instanceName = job?.request.instanceName ?? runningGame?.name ?? "";
  const failedTitle =
    job?.request.mode === "launch" ? "Could not start Minecraft" : "Install failed";

  // New work and failures open the panel; the user can collapse it again.
  useEffect(() => {
    setCollapsed(false);
  }, [job?.id, runningGame?.id]);
  useEffect(() => {
    if (job?.error != null) setCollapsed(false);
  }, [job?.error]);

  // Announce only stage changes, not every byte or percentage update.
  useEffect(() => {
    if (job !== null) {
      if (previousStage.current === stage) return;
      previousStage.current = stage;
      setAnnouncement(`${job.request.instanceName}: ${stageLabel}`);
      return;
    }
    previousStage.current = null;
    if (runningGame !== null) {
      setAnnouncement(`${runningGame.name} is running`);
    }
  }, [job, runningGame, stage, stageLabel]);

  if (job === null && runningGame === null) return null;

  const errorAnnouncement =
    job?.error == null ? "" : `${failedTitle} for ${instanceName}. ${job.error}`;

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {errorAnnouncement}
      </div>

      {collapsed ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Expand progress panel"
          className="glass fixed right-5 bottom-5 z-40 flex min-h-8 max-w-[calc(100vw-2.5rem)] items-center gap-2.5 rounded-full border border-border px-3.5 py-1.5 shadow-xl transition-state outline-none hover:border-ring focus-visible:ring-2 focus-visible:ring-ring dark:shadow-2xl"
        >
          {job !== null ? (
            <LoaderCircle className="size-3.5 shrink-0 animate-spin text-link" aria-hidden />
          ) : (
            <span className="size-1.5 shrink-0 rounded-full bg-indicator" aria-hidden />
          )}
          <span className="max-w-56 truncate text-[12px] font-bold leading-4 text-foreground">
            {job !== null ? stageLabel : `${runningGame?.name} · Running`}
          </span>
          {job !== null && (
            <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-link">
              {job.percent}%
            </span>
          )}
          <span className="h-3 w-px bg-border" aria-hidden />
          <Maximize2 className="size-3 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      ) : job?.error != null ? (
        <aside
          aria-label={`Install failed for ${instanceName}`}
          className={`${PANEL_CLASS} border-destructive-text/40`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2.5">
              <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-destructive-text/40 bg-destructive/15 text-destructive-text">
                <CircleAlert className="size-4" strokeWidth={1.75} aria-hidden />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[12px] font-bold leading-4 text-foreground">
                  {failedTitle}
                </h2>
                <p className="truncate text-[11px] leading-4 text-muted-foreground">
                  {instanceName}
                </p>
                <p
                  className="mt-0.5 line-clamp-3 break-words text-[11px] leading-snug text-destructive-text"
                  title={job.error}
                >
                  {job.error}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={dismiss}
              aria-label="Dismiss"
              title="Dismiss"
            >
              <X />
            </Button>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={dismiss}>
              Dismiss
            </Button>
            <Button type="button" size="sm" onClick={retry}>
              <RotateCcw />
              Retry
            </Button>
          </div>
        </aside>
      ) : job !== null ? (
        <aside aria-label={`Install progress for ${instanceName}`} className={`${PANEL_CLASS} border-border`}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <LoaderCircle className="size-4 shrink-0 animate-spin text-link" aria-hidden />
              <div className="min-w-0">
                <h2 className="truncate text-[12px] font-bold leading-4 text-foreground">
                  {instanceName}
                </h2>
                <p className="truncate text-[12px] leading-4 text-muted-foreground">
                  {stageLabel}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setCollapsed(true)}
                aria-label="Collapse to pill"
                title="Collapse"
              >
                <Minimize2 />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void cancel()}
                disabled={job.cancelling}
              >
                {job.cancelling ? (
                  <>
                    <LoaderCircle className="animate-spin" />
                    Cancelling…
                  </>
                ) : (
                  "Cancel"
                )}
              </Button>
            </div>
          </div>

          <Progress value={job.percent} aria-label={`Install progress for ${instanceName}`} />

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-[11px] leading-4">
              <span
                className="truncate font-mono text-foreground"
                title={job.progress?.currentFile ?? undefined}
              >
                {job.progress?.currentFile ?? "Starting…"}
              </span>
              <span className="shrink-0 font-mono font-bold tabular-nums text-link">
                {job.percent}%
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 font-mono text-[11px] leading-4 text-muted-foreground">
              <span className="shrink-0 tabular-nums">
                {job.speed > 0 ? formatSpeed(job.speed) : "—"}
              </span>
              <span className="truncate text-right tabular-nums">
                {job.progress !== null && job.progress.bytesTotal > 0
                  ? `${formatBytes(job.progress.bytesDone)} / ${formatBytes(job.progress.bytesTotal)}`
                  : job.progress !== null
                    ? `${job.progress.filesDone} / ${job.progress.filesTotal} files`
                    : "Preparing…"}
              </span>
            </div>
          </div>
        </aside>
      ) : runningGame !== null ? (
        <aside aria-label={`${runningGame.name} is running`} className={`${PANEL_CLASS} border-border`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface-container text-link">
                <Box className="size-4" strokeWidth={1.5} aria-hidden />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[12px] font-bold leading-4 text-foreground">
                  {runningGame.name}
                </h2>
                <StatusBadge status="running" className="mt-0.5 px-1.5 text-[10px]" />
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse to pill"
              title="Collapse"
            >
              <Minimize2 />
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                navigate(`/instances/${encodeURIComponent(runningGame.id)}/logs`)
              }
            >
              <FileText />
              Show logs
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void stopGame(runningGame.id)}
              disabled={stoppingGame}
            >
              {stoppingGame ? <LoaderCircle className="animate-spin" /> : <Square />}
              Stop
            </Button>
          </div>
        </aside>
      ) : null}
    </>
  );
}
