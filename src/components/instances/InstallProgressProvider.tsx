// Shared install and game-running state for the docked progress panel.
// Keeping it above the routed pages means an install continues while the user
// navigates around the launcher.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { toast } from "@/components/ui/toaster";

import {
  cancelInstall,
  installVersion,
  onInstallProgress,
  overallFraction,
  type InstallProgress,
} from "@/lib/install";
import { listInstances } from "@/lib/instances";
import {
  killInstance,
  listRunningInstances,
  onGameExited,
} from "@/lib/launch";

/** How often the download speed is recalculated. */
const SPEED_SAMPLE_MS = 300;

/** Whether the job only installs files or installs and then starts the game. */
export type InstallJobMode = "install" | "launch";

/** One install or launch requested by a page. */
export interface InstallJobRequest {
  versionId: string;
  instanceId: string;
  instanceName: string;
  mode: InstallJobMode;
  /** Defaults to installVersion; launches pass launchInstance here. */
  start?: () => Promise<void>;
  /** Runs after success, even if the requesting page is no longer visible. */
  onComplete?: () => void;
}

/** Live state shown by the docked panel. */
export interface InstallJobState {
  id: number;
  request: InstallJobRequest;
  progress: InstallProgress | null;
  percent: number;
  speed: number;
  error: string | null;
  cancelling: boolean;
}

/** One running game shown by the docked panel. */
export interface RunningGame {
  id: string;
  name: string;
}

interface InstallProgressContextValue {
  job: InstallJobState | null;
  runningGame: RunningGame | null;
  stoppingGame: boolean;
  /** Starts a job, or returns false when another one is already running. */
  startJob: (request: InstallJobRequest) => boolean;
  /** Retries the failed job with the same command and completion callback. */
  retry: () => void;
  /** Closes a failed job; running jobs are collapsed instead of dismissed. */
  dismiss: () => void;
  /** Cancels the current backend install. */
  cancel: () => Promise<void>;
  /** Stops a running game. */
  stopGame: (instanceId: string) => Promise<void>;
}

const InstallProgressContext = createContext<InstallProgressContextValue | null>(null);

/** Removes the JavaScript error prefix from a backend message. */
function readableError(error: unknown): string {
  return String(error).replace(/^Error:\s*/, "");
}

/** Shared provider for one install at a time and the currently running games. */
export function InstallProgressProvider({ children }: { children: ReactNode }) {
  const [job, setJob] = useState<InstallJobState | null>(null);
  const [runningGames, setRunningGames] = useState<Record<string, string>>({});
  const [activeRunningId, setActiveRunningId] = useState<string | null>(null);
  const [stoppingGameId, setStoppingGameId] = useState<string | null>(null);

  const nextJobId = useRef(0);
  const activeJob = useRef<{ id: number; request: InstallJobRequest } | null>(null);
  const cancelling = useRef(false);
  const highestPercent = useRef(0);
  const speedSample = useRef<{ stage: string; bytes: number; at: number } | null>(null);

  /** Marks a game as running after its launch command succeeds. */
  const markGameRunning = useCallback((instanceId: string, instanceName: string) => {
    setRunningGames((current) => ({ ...current, [instanceId]: instanceName }));
    setActiveRunningId(instanceId);
  }, []);

  // Load games that were already running when the shell mounted.
  useEffect(() => {
    let disposed = false;
    void Promise.all([listRunningInstances(), listInstances()])
      .then(([runningIds, instances]) => {
        if (disposed) return;
        const names = new Map(instances.map((instance) => [instance.id, instance.name]));
        setRunningGames(
          Object.fromEntries(
            runningIds.map((instanceId) => [
              instanceId,
              names.get(instanceId) ?? "Minecraft",
            ]),
          ),
        );
      })
      .catch((error: unknown) => {
        console.error("Could not load running games", error);
      });

    return () => {
      disposed = true;
    };
  }, []);

  // Game exit events keep the panel correct no matter which page is visible.
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    void onGameExited((event) => {
      if (disposed) return;
      setRunningGames((current) => {
        const next = { ...current };
        delete next[event.instanceId];
        return next;
      });
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((error: unknown) => {
        console.error("Could not listen for game exits", error);
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // If the visible game exits, show another running game when there is one.
  useEffect(() => {
    setActiveRunningId((current) => {
      if (current !== null && runningGames[current] !== undefined) return current;
      return Object.keys(runningGames)[0] ?? null;
    });
  }, [runningGames]);

  /** Applies one backend progress event to the current job. */
  const handleProgress = useCallback((id: number, next: InstallProgress) => {
    if (activeJob.current?.id !== id) return;
    setJob((current) => (current?.id === id ? { ...current, progress: next } : current));

    const fraction = overallFraction(next);
    if (fraction > highestPercent.current) {
      highestPercent.current = fraction;
      const percent = Math.round(fraction * 100);
      setJob((current) => (current?.id === id ? { ...current, percent } : current));
    }

    // Byte counters restart for each stage, so the speed sample does too.
    const now = Date.now();
    const sample = speedSample.current;
    if (sample === null || sample.stage !== next.stage) {
      speedSample.current = { stage: next.stage, bytes: next.bytesDone, at: now };
      setJob((current) => (current?.id === id ? { ...current, speed: 0 } : current));
      return;
    }

    const seconds = (now - sample.at) / 1000;
    if (seconds * 1000 < SPEED_SAMPLE_MS) return;
    const gained = next.bytesDone - sample.bytes;
    const speed = gained > 0 ? gained / seconds : 0;
    speedSample.current = { stage: next.stage, bytes: next.bytesDone, at: now };
    setJob((current) => (current?.id === id ? { ...current, speed } : current));
  }, []);

  /** Runs the backend command and turns its result into panel state. */
  const runJob = useCallback(
    async (id: number, request: InstallJobRequest) => {
      let unlisten: UnlistenFn | undefined;
      try {
        // Subscribe first so an early Java or client event is not missed.
        unlisten = await onInstallProgress((next) => handleProgress(id, next));
        if (activeJob.current?.id !== id) return;

        const start = request.start ?? (() => installVersion(request.versionId));
        await start();
        if (activeJob.current?.id !== id) return;

        activeJob.current = null;
        cancelling.current = false;
        if (request.mode === "launch") {
          markGameRunning(request.instanceId, request.instanceName);
        }
        try {
          request.onComplete?.();
        } catch (error: unknown) {
          // The backend work succeeded; a page callback must not turn it into
          // a failed install.
          console.error("Could not refresh the page after the install", error);
        }
        setJob((current) => (current?.id === id ? null : current));
      } catch (error: unknown) {
        if (activeJob.current?.id !== id) return;
        activeJob.current = null;
        cancelling.current = false;
        const message = readableError(error);
        setJob((current) =>
          current?.id === id
            ? {
                ...current,
                cancelling: false,
                error: message.toLowerCase().includes("cancel")
                  ? "The install was cancelled. Nothing broken was left behind."
                  : message,
              }
            : current,
        );
      } finally {
        unlisten?.();
      }
    },
    [handleProgress, markGameRunning],
  );

  /** Starts a job and opens the docked panel. */
  const startJob = useCallback(
    (request: InstallJobRequest): boolean => {
      if (activeJob.current !== null) {
        toast.info("Finish or cancel the current install first");
        return false;
      }

      const id = ++nextJobId.current;
      activeJob.current = { id, request };
      highestPercent.current = 0;
      speedSample.current = null;
      cancelling.current = false;
      setJob({
        id,
        request,
        progress: null,
        percent: 0,
        speed: 0,
        error: null,
        cancelling: false,
      });
      void runJob(id, request);
      return true;
    },
    [runJob],
  );

  /** Retries the last failed request. */
  const retry = useCallback(() => {
    if (job?.error == null) return;
    startJob(job.request);
  }, [job, startJob]);

  /** Dismisses a failure without hiding a running job. */
  const dismiss = useCallback(() => {
    setJob((current) => (current?.error == null ? current : null));
  }, []);

  /** Cancels the running backend install. */
  const cancel = useCallback(async () => {
    const active = activeJob.current;
    if (active === null || cancelling.current) return;

    cancelling.current = true;
    setJob((current) =>
      current?.id === active.id ? { ...current, cancelling: true } : current,
    );
    try {
      await cancelInstall(active.request.versionId);
    } catch (error: unknown) {
      // The install usually finished just before Cancel was clicked.
      if (activeJob.current?.id === active.id) activeJob.current = null;
      cancelling.current = false;
      setJob((current) =>
        current?.id === active.id
          ? { ...current, cancelling: false, error: readableError(error) }
          : current,
      );
    }
  }, []);

  /** Stops one game; the exit event also removes it from the panel. */
  const stopGame = useCallback(
    async (instanceId: string) => {
      if (stoppingGameId !== null) return;
      setStoppingGameId(instanceId);
      const name = runningGames[instanceId] ?? "Minecraft";
      try {
        await killInstance(instanceId);
        setRunningGames((current) => {
          const next = { ...current };
          delete next[instanceId];
          return next;
        });
        toast.success(`Stopped “${name}”`);
      } catch (error: unknown) {
        toast.error("Could not stop the game", { description: readableError(error) });
      } finally {
        setStoppingGameId(null);
      }
    },
    [runningGames, stoppingGameId],
  );

  const runningGame =
    activeRunningId === null
      ? null
      : {
          id: activeRunningId,
          name: runningGames[activeRunningId] ?? "Minecraft",
        };

  const value = useMemo<InstallProgressContextValue>(
    () => ({
      job,
      runningGame,
      stoppingGame: stoppingGameId !== null,
      startJob,
      retry,
      dismiss,
      cancel,
      stopGame,
    }),
    [job, runningGame, stoppingGameId, startJob, retry, dismiss, cancel, stopGame],
  );

  return (
    <InstallProgressContext.Provider value={value}>
      {children}
    </InstallProgressContext.Provider>
  );
}

/** Reads the shared install and running-game state. */
export function useInstallProgress(): InstallProgressContextValue {
  const context = useContext(InstallProgressContext);
  if (context === null) {
    throw new Error("useInstallProgress must be used inside InstallProgressProvider");
  }
  return context;
}
