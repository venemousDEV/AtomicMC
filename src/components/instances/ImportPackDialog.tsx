// Import dialog for modpacks and zipped instances. Accepts files via
// drag-and-drop (the webview reports dropped paths) or a native file
// picker, then runs the backend import while showing the same progress
// data as the install dialog ("install-progress" events).

import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { CircleAlert, CircleCheck, FileArchive, LoaderCircle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Instance } from "@/lib/instances";
import {
  formatBytes,
  formatSpeed,
  onInstallProgress,
  overallFraction,
  STAGE_LABELS,
  type InstallProgress,
} from "@/lib/install";
import { cancelImport, importPack, pickImportFile } from "@/lib/packs";

interface ImportPackDialogProps {
  /** The dialog is closed while this is false. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the new instance after a successful import. */
  onImported: (instance: Instance) => void;
}

/** Whether a file path looks like something we can import. */
function isSupportedFile(path: string): boolean {
  const lower = path.toLowerCase();
  return lower.endsWith(".mrpack") || lower.endsWith(".zip");
}

/** How often (ms) the speed is recalculated — avoids a jumpy number. */
const SPEED_SAMPLE_MS = 300;

/** Lets the user drop or pick a modpack, and shows import progress. */
export function ImportPackDialog({ open, onOpenChange, onImported }: ImportPackDialogProps) {
  // While an import runs, the drop zone is replaced by the progress view.
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<InstallProgress | null>(null);
  const [percent, setPercent] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Ref that flips synchronously when an import starts, so a second drop
  // in the same tick cannot start a parallel import.
  const importingRef = useRef(false);
  // The progress bar must never jump backwards, so the best percent so far
  // is kept outside React state.
  const highestPercent = useRef(0);
  const speedSample = useRef<{ stage: string; bytes: number; at: number } | null>(null);
  // Keep the latest callback without restarting any effect below.
  const onImportedRef = useRef(onImported);
  useEffect(() => {
    onImportedRef.current = onImported;
  }, [onImported]);

  /** Resets the dialog for a fresh import. */
  function resetState() {
    setProgress(null);
    setPercent(0);
    setSpeed(0);
    setError(null);
    setDone(false);
    setCancelling(false);
    setDragOver(false);
    highestPercent.current = 0;
    speedSample.current = null;
  }

  /** Runs the import for one path: subscribes to progress, then starts. */
  async function startImport(path: string) {
    if (importingRef.current) return;
    if (!isSupportedFile(path)) {
      setError("Only .mrpack modpacks and .zip instance archives can be imported.");
      return;
    }
    importingRef.current = true;
    setImporting(true);
    resetState();

    let unlisten: UnlistenFn | undefined;
    try {
      // Subscribe before starting so no early event is missed.
      unlisten = await onInstallProgress((next) => {
        setProgress(next);
        const fraction = overallFraction(next);
        if (fraction > highestPercent.current) {
          highestPercent.current = fraction;
          setPercent(Math.round(fraction * 100));
        }
        // Speed: bytes gained since the last sample, per second.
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
      });
      const instance = await importPack(path);
      setDone(true);
      setPercent(100);
      toast.success(`Imported “${instance.name}”`);
      onImportedRef.current(instance);
    } catch (err: unknown) {
      const message = String(err);
      setError(
        message.toLowerCase().includes("cancel")
          ? "The import was cancelled. The unfinished instance was kept — delete it if you do not need it."
          : message,
      );
    } finally {
      unlisten?.();
      importingRef.current = false;
      setImporting(false);
    }
  }

  // Drag-and-drop: the webview reports which paths were dropped. While an
  // import runs the listener is released; it comes back when the import
  // ends (the effect depends on `importing`).
  useEffect(() => {
    if (!open || importing) return;
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    const setup = async () => {
      unlisten = await getCurrentWebview().onDragDropEvent((event) => {
        if (disposed) return;
        if (event.payload.type === "enter") setDragOver(true);
        else if (event.payload.type === "leave") setDragOver(false);
        else if (event.payload.type === "drop") {
          setDragOver(false);
          // Only the first supported file of a multi-file drop is used.
          const dropped = event.payload.paths.find(isSupportedFile);
          if (dropped) void startImport(dropped);
          else toast.error("Drop a .mrpack modpack or a .zip instance archive");
        }
      });
    };
    void setup();

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [open, importing]);

  // Fresh state every time the dialog opens.
  useEffect(() => {
    if (open) resetState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** Opens the native file picker and imports what was chosen. */
  async function handleBrowse() {
    const path = await pickImportFile();
    if (path) await startImport(path);
  }

  /** Asks the backend to stop; the running import then rejects. */
  async function handleCancel() {
    if (cancelling) return;
    setCancelling(true);
    await cancelImport();
  }

  const running = importing && !done && error === null;
  const stage = progress?.stage ?? "pack-files";

  return (
    <Dialog
      open={open}
      // While an import runs, closing is only possible via Cancel.
      onOpenChange={(next) => {
        if (!next && running) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg" showCloseButton={!running}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {done ? (
              <CircleCheck className="size-5 text-emerald-500" />
            ) : error ? (
              <CircleAlert className="size-5 text-destructive" />
            ) : null}
            {running ? "Importing pack" : "Import a pack"}
          </DialogTitle>
          <DialogDescription>
            {running
              ? "Creating the instance, installing Minecraft and downloading the pack's files."
              : "Drop a Modrinth modpack (.mrpack) or a Prism/MultiMC instance zip here."}
          </DialogDescription>
        </DialogHeader>

        {running ? (
          <div className="flex flex-col gap-3">
            {/* The progress bar itself. */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${percent}%` }}
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Import progress"
              />
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{STAGE_LABELS[stage] ?? stage}</span>
              <span className="font-medium tabular-nums">{percent}%</span>
            </div>

            <p
              className="truncate font-mono text-muted-foreground text-xs"
              title={progress?.currentFile ?? undefined}
            >
              {progress?.currentFile ?? "Starting…"}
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
        ) : error ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {error}
          </div>
        ) : (
          <div
            // Drop target: dragging a file over the window lands here.
            className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
              dragOver ? "border-primary bg-primary/5" : "border-muted"
            }`}
          >
            <FileArchive className="size-8 text-muted-foreground" />
            <p className="text-muted-foreground text-sm">
              Drag a pack here, or
              <Button variant="link" size="sm" className="px-1" onClick={() => void handleBrowse()}>
                browse files…
              </Button>
            </p>
            <p className="text-muted-foreground text-xs">
              Supports Modrinth .mrpack and Prism/MultiMC instance zips
            </p>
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
            <Button onClick={() => onOpenChange(false)}>{done ? "Done" : "Close"}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
