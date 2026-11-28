// Progress dialog for installing a Minecraft version (and, in "launch" mode,
// for the install that happens before the game starts). It listens to the
// backend's "install-progress" events and shows a progress bar, the current
// file, the download speed and a Cancel button. Errors are shown in place so
// the user does not have to guess what went wrong.

import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cancelInstall,
  formatBytes,
  formatSpeed,
  installVersion,
  onInstallProgress,
  overallFraction,
  STAGE_LABELS,
  type InstallProgress,
} from "@/lib/install";

interface InstallProgressDialogProps {
  /** Version to install; the dialog is closed while this is null. */
  versionId: string | null;
  /** Instance name, used in the description ("for 'My world'"). */
  instanceName?: string;
  /** "install" (default) downloads the version; "launch" installs then plays. */
  mode?: "install" | "launch";
  /** What to run; defaults to installing the version. */
  start?: () => Promise<void>;
  /** Called when the user dismisses the dialog. */
  onClose: () => void;
  /** Called once the task finished, so the page can refresh its state. */
  onInstalled: () => void;
}

/** How often (ms) the speed is recalculated — avoids a jumpy number. */
const SPEED_SAMPLE_MS = 300;

/** Shows install progress and lets the user cancel a running install. */
export function InstallProgressDialog({
  versionId,
  instanceName,
  mode = "install",
  start,
  onClose,
  onInstalled,
}: InstallProgressDialogProps) {
  const [progress, setProgress] = useState<InstallProgress | null>(null);
  const [percent, setPercent] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // The event handler runs outside React's render cycle, so per-install
  // bookkeeping lives in refs: the highest percentage reached (the bar must
  // never jump backwards) and the last bytes/time sample for the speed.
  const highestPercent = useRef(0);
  const speedSample = useRef<{ stage: string; bytes: number; at: number } | null>(null);
  // Keep the latest callback without restarting the install effect.
  const onInstalledRef = useRef(onInstalled);
  useEffect(() => {
    onInstalledRef.current = onInstalled;
  }, [onInstalled]);
  // Same for the task: a new closure per render must not restart the work.
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  }, [start]);

  useEffect(() => {
    if (!versionId) return;

    let disposed = false;
    let unlisten: (() => void) | null = null;

    // Fresh state for every install.
    setProgress(null);
    setPercent(0);
    setSpeed(0);
    setError(null);
    setDone(false);
    setCancelling(false);
    highestPercent.current = 0;
    speedSample.current = null;

    /** Turns one backend event into dialog state. */
    const handleProgress = (next: InstallProgress) => {
      if (disposed) return;
      setProgress(next);

      const fraction = overallFraction(next);
      if (fraction > highestPercent.current) {
        highestPercent.current = fraction;
        setPercent(Math.round(fraction * 100));
      }

      // Speed: bytes gained since the last sample, per second. Reset when a
      // new stage starts, because the byte counters restart at zero.
      const now = Date.now();
      const sample = speedSample.current;
      if (!sample || sample.stage !== next.stage) {
        speedSample.current = { stage: next.stage, bytes: next.bytesDone, at: now };
        setSpeed(0);
      } else {
        const seconds = (now - sample.at) / 1000;
        if (seconds * 1000 >= SPEED_SAMPLE_MS) {
          const gained = next.bytesDone - sample.bytes;
          setSpeed(gained > 0 ? gained / seconds : 0);
          speedSample.current = { stage: next.stage, bytes: next.bytesDone, at: now };
        }
      }
    };

    const run = async () => {
      try {
        // Subscribe before starting so no early event is missed.
        unlisten = await onInstallProgress(handleProgress);
        const startTask = startRef.current ?? (() => installVersion(versionId));
        await startTask();
        if (disposed) return;
        setDone(true);
        setPercent(100);
        onInstalledRef.current();
      } catch (err: unknown) {
        if (disposed) return;
        const message = String(err);
        setError(
          message.toLowerCase().includes("cancel")
            ? "The install was cancelled. Nothing broken was left behind."
            : message,
        );
      }
    };
    void run();

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [versionId]);

  /** Asks the backend to stop; the running install then rejects. */
  async function handleCancel() {
    if (!versionId || cancelling) return;
    setCancelling(true);
    try {
      await cancelInstall(versionId);
    } catch (err: unknown) {
      // No install running any more (it likely just finished): show why.
      setCancelling(false);
      setError(String(err));
    }
  }

  const stage = progress?.stage ?? "client";
  const running = !done && error === null;
  const launching = mode === "launch";
  const title = done
    ? launching
      ? "Minecraft is starting"
      : "Installed"
    : error
      ? launching
        ? "Could not start Minecraft"
        : "Install failed"
      : launching
        ? "Preparing to play"
        : "Installing Minecraft";

  return (
    <Dialog
      open={versionId !== null}
      // While the install runs the dialog stays open (closing would hide the
      // progress). Once it ended, Escape / clicking outside can dismiss it.
      onOpenChange={(open) => {
        if (!open && !running) onClose();
      }}
    >
      {/* No X button while installing: use Cancel instead. */}
      <DialogContent className="sm:max-w-lg" showCloseButton={!running}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {done ? (
              <CircleCheck className="size-5 text-link" />
            ) : error ? (
              <CircleAlert className="size-5 text-destructive" />
            ) : null}
            {title}
          </DialogTitle>
          <DialogDescription>
            {done
              ? launching
                ? `Minecraft ${versionId} is starting${instanceName ? ` for “${instanceName}”` : ""}.`
                : `Minecraft ${versionId} is ready${instanceName ? ` for “${instanceName}”` : ""}.`
              : error
                ? launching
                  ? `Minecraft ${versionId} could not be started${instanceName ? ` for “${instanceName}”` : ""}.`
                  : `Minecraft ${versionId} could not be installed${instanceName ? ` for “${instanceName}”` : ""}.`
                : launching
                  ? `Installing Minecraft ${versionId} if needed, then starting it${instanceName ? ` for “${instanceName}”` : ""}.`
                  : `Preparing Minecraft ${versionId}${instanceName ? ` for “${instanceName}”` : ""}. This can take a few minutes.`}
          </DialogDescription>
        </DialogHeader>

        {error ? (
          // Clear, readable error; the raw message is already human text.
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {error}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* The progress bar itself. */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                // The fill grows with scaleX, never with the width.
                className="progress-fill h-full w-full rounded-full bg-primary"
                style={{ transform: `scaleX(${percent / 100})` }}
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Install progress"
              />
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                {STAGE_LABELS[stage] ?? stage}
              </span>
              <span className="font-medium tabular-nums">{percent}%</span>
            </div>

            {/* Current file: names can be long, so truncate with a tooltip. */}
            <p
              className="truncate font-mono text-muted-foreground text-xs"
              title={progress?.currentFile ?? undefined}
            >
              {progress?.currentFile ?? (running ? "Starting…" : "")}
            </p>

            <div className="flex items-center justify-between text-muted-foreground text-xs tabular-nums">
              <span>
                {progress
                  ? `${progress.filesDone} / ${progress.filesTotal} files`
                  : "Preparing…"}
              </span>
              <span>
                {progress && progress.bytesTotal > 0
                  ? `${formatBytes(progress.bytesDone)} / ${formatBytes(progress.bytesTotal)}`
                  : ""}
                {speed > 0 ? ` · ${formatSpeed(speed)}` : ""}
              </span>
            </div>
          </div>
        )}

        <DialogFooter>
          {running ? (
            <Button variant="outline" onClick={() => void handleCancel()} disabled={cancelling}>
              {cancelling ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Cancelling…
                </>
              ) : (
                "Cancel"
              )}
            </Button>
          ) : (
            <Button onClick={onClose}>{done ? "Done" : "Close"}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
