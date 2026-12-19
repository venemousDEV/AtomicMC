// Import-file source for the new-instance page. It uses the native file
// picker (and keeps drag-and-drop support), then runs the existing backend
// import while displaying install-progress events.

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { FileArchive, LoaderCircle } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { ErrorState } from "@/components/ErrorState";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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

/** Actions that the page's bottom bar can ask the import panel to perform. */
export interface ImportInstancePanelHandle {
  /** Opens the native file picker. */
  chooseFile: () => Promise<void>;
  /** Retries the last selected file, or opens the picker when there is none. */
  retry: () => Promise<void>;
  /** Cancels a running import. */
  cancel: () => Promise<void>;
}

interface ImportInstancePanelProps {
  /** Called with the new instance after a successful import. */
  onImported: (instance: Instance) => void;
  /** Reports whether an import is currently running. */
  onBusyChange?: (busy: boolean) => void;
}

/** Whether a file path has one of the extensions the backend imports. */
function isSupportedFile(path: string): boolean {
  const lower = path.toLowerCase();
  return lower.endsWith(".mrpack") || lower.endsWith(".zip");
}

/** Removes the generic JavaScript error prefix from backend messages. */
function readableError(error: unknown): string {
  return String(error).replace(/^Error:\s*/, "");
}

/** File picker, progress, cancellation and retry for an imported instance. */
export const ImportInstancePanel = forwardRef<
  ImportInstancePanelHandle,
  ImportInstancePanelProps
>(function ImportInstancePanel({ onImported, onBusyChange }, ref) {
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<InstallProgress | null>(null);
  const [percent, setPercent] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  // A second drop must not start another import in the same tick.
  const importingRef = useRef(false);
  const mounted = useRef(true);
  const lastPath = useRef<string | null>(null);
  // The progress bar must never move backwards.
  const highestPercent = useRef(0);
  const speedSample = useRef<{ stage: string; bytes: number; at: number } | null>(null);
  // Keep callbacks current without restarting the drag-and-drop listener.
  const onImportedRef = useRef(onImported);
  const onBusyChangeRef = useRef(onBusyChange);

  useEffect(() => {
    onImportedRef.current = onImported;
    onBusyChangeRef.current = onBusyChange;
  }, [onBusyChange, onImported]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Opens the native picker and starts importing the chosen file. */
  async function handleBrowse() {
    try {
      const path = await pickImportFile();
      if (path !== null) await startImport(path);
    } catch (err: unknown) {
      if (mounted.current) setError(`Could not open the file picker. ${readableError(err)}`);
    }
  }

  /** Retries the same file after a failed import. */
  async function handleRetry() {
    const path = lastPath.current;
    if (path === null) await handleBrowse();
    else await startImport(path);
  }

  /** Cancels the running backend import. */
  async function handleCancel() {
    if (cancelling) return;
    setCancelling(true);
    try {
      await cancelImport();
    } finally {
      if (mounted.current) setCancelling(false);
    }
  }

  useImperativeHandle(
    ref,
    () => ({
      chooseFile: handleBrowse,
      retry: handleRetry,
      cancel: handleCancel,
    }),
    [],
  );

  /** Imports one file and keeps the progress view up to date. */
  async function startImport(path: string) {
    if (importingRef.current) return;
    if (!isSupportedFile(path)) {
      setError("Choose a .mrpack modpack or a .zip Prism/MultiMC instance archive.");
      return;
    }

    importingRef.current = true;
    setImporting(true);
    setSelectedPath(path);
    lastPath.current = path;
    setProgress(null);
    setPercent(0);
    setSpeed(0);
    setError(null);
    setCancelling(false);
    highestPercent.current = 0;
    speedSample.current = null;
    onBusyChangeRef.current?.(true);

    let unlisten: UnlistenFn | undefined;
    try {
      // Subscribe before starting so an early progress event is not missed.
      unlisten = await onInstallProgress((next) => {
        if (!mounted.current) return;
        setProgress(next);

        // The installer emits "done" before a Modrinth pack starts its own
        // file downloads. Hold that stage at 90% so the bar never reaches
        // 100% while pack files are still being downloaded.
        const fraction =
          next.stage === "done" ? Math.min(overallFraction(next), 0.9) : overallFraction(next);
        if (fraction > highestPercent.current) {
          highestPercent.current = fraction;
          setPercent(Math.round(fraction * 100));
        }

        const now = Date.now();
        const sample = speedSample.current;
        if (!sample || sample.stage !== next.stage) {
          speedSample.current = { stage: next.stage, bytes: next.bytesDone, at: now };
          setSpeed(0);
        } else {
          const seconds = (now - sample.at) / 1000;
          if (seconds * 1000 >= 300) {
            const gained = next.bytesDone - sample.bytes;
            setSpeed(gained > 0 ? gained / seconds : 0);
            speedSample.current = { stage: next.stage, bytes: next.bytesDone, at: now };
          }
        }
      });

      // The page may have been closed while the event subscription was opening.
      // Do not start a backend import after the panel is gone.
      if (!mounted.current) return;

      const instance = await importPack(path);
      if (!mounted.current) return;
      setPercent(100);
      toast.success(`Imported “${instance.name}”`);
      onImportedRef.current(instance);
    } catch (err: unknown) {
      if (!mounted.current) return;
      const message = readableError(err);
      setError(
        message.toLowerCase().includes("cancel")
          ? "The import was cancelled. The unfinished instance was kept; delete it if you do not need it."
          : `Could not import this file. ${message}`,
      );
    } finally {
      unlisten?.();
      importingRef.current = false;
      if (mounted.current) {
        setImporting(false);
        onBusyChangeRef.current?.(false);
      }
    }
  }

  // Drag-and-drop is kept from the old import dialog. The listener is
  // released while an import is running so a second file cannot be started.
  useEffect(() => {
    if (importing) return;
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    const setup = async () => {
      try {
        const stopListening = await getCurrentWebview().onDragDropEvent((event) => {
          if (disposed) return;
          if (event.payload.type === "enter") {
            setDragOver(true);
          } else if (event.payload.type === "leave") {
            setDragOver(false);
          } else if (event.payload.type === "drop") {
            setDragOver(false);
            const dropped = event.payload.paths.find(isSupportedFile);
            if (dropped !== undefined) void startImport(dropped);
            else setError("Drop a .mrpack modpack or a .zip Prism/MultiMC instance archive.");
          }
        });
        if (disposed) stopListening();
        else unlisten = stopListening;
      } catch (err: unknown) {
        console.error("Could not listen for dropped files", err);
      }
    };
    void setup();

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [importing]);

  const stage = progress?.stage ?? "pack-files";
  const stageLabel = stage === "done" ? "Finishing import" : (STAGE_LABELS[stage] ?? stage);

  return (
    <div className="flex w-full flex-col gap-4">
      {importing ? (
        <section
          aria-label="Import progress"
          className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-title font-medium text-foreground">Importing instance</h2>
            <span className="text-body font-medium text-foreground tabular-nums">
              {percent}%
            </span>
          </div>

          <Progress value={percent} aria-label="Import progress" />

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary text-muted-foreground">
            <span>{stageLabel}</span>
            <span className="tabular-nums">
              {progress
                ? `${progress.filesDone} / ${progress.filesTotal} files`
                : "Preparing…"}
            </span>
          </div>

          <p className="min-w-0 truncate font-mono text-meta text-muted-foreground">
            {progress?.currentFile ?? "Starting…"}
          </p>

          {progress !== null && progress.bytesTotal > 0 && (
            <p className="text-meta text-muted-foreground tabular-nums">
              {formatBytes(progress.bytesDone)} / {formatBytes(progress.bytesTotal)}
              {speed > 0 ? ` · ${formatSpeed(speed)}` : ""}
            </p>
          )}

          <div className="flex justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleCancel()}
              disabled={cancelling}
            >
              {cancelling ? (
                <>
                  <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
                  Cancelling…
                </>
              ) : (
                "Cancel import"
              )}
            </Button>
          </div>
        </section>
      ) : error !== null ? (
        <ErrorState
          message={error}
          onRetry={() => void handleRetry()}
          retryLabel="Try again"
          className="py-8"
        />
      ) : (
        <section
          aria-label="Import file"
          className={`flex flex-col items-center gap-4 rounded-lg border border-dashed px-6 py-12 text-center transition-state ${
            dragOver ? "border-primary bg-muted" : "border-border bg-card"
          }`}
        >
          <div className="flex size-12 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
            <FileArchive className="size-5" strokeWidth={1.75} aria-hidden />
          </div>
          <div className="flex max-w-md flex-col gap-1">
            <h2 className="text-title font-medium text-foreground">Choose an instance file</h2>
            <p className="text-secondary text-muted-foreground">
              Import a Modrinth modpack or a Prism/MultiMC instance archive.
            </p>
          </div>
          <Button type="button" variant="secondary" onClick={() => void handleBrowse()}>
            Choose file
          </Button>
          <p className="text-meta text-muted-foreground">
            Supported formats: .mrpack and .zip
          </p>
          {selectedPath !== null && (
            <p className="max-w-full font-mono text-meta break-all text-muted-foreground">
              {selectedPath}
            </p>
          )}
        </section>
      )}
    </div>
  );
});
