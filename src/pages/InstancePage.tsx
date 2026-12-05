// Full page for one Minecraft instance. The route selects a vertical tab and
// the page keeps the instance's play, install and settings behavior.

import { useCallback, useEffect, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { Navigate, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { cn } from "cn";

import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { GameLogPanel } from "@/components/instances/GameLogPanel";
import { InstanceOverview } from "@/components/instances/InstanceOverview";
import { InstancePageHeader } from "@/components/instances/InstancePageHeader";
import { InstanceSettingsPanel } from "@/components/instances/InstanceSettingsPanel";
import {
  InstanceTabNav,
  isInstanceTab,
  type InstanceTab,
} from "@/components/instances/InstanceTabNav";
import { useInstallProgress } from "@/components/instances/InstallProgressProvider";
import { ModsPanel } from "@/components/instances/ModsPanel";
import { PacksPanel } from "@/components/instances/PacksPanel";
import { ScreenshotsPanel } from "@/components/instances/ScreenshotsPanel";
import { ServersPanel } from "@/components/instances/ServersPanel";
import { WorldsPanel } from "@/components/instances/WorldsPanel";
import {
  duplicateInstance,
  getInstance,
  openInstancePath,
  updateInstance,
  type Instance,
} from "@/lib/instances";
import { isVersionInstalled } from "@/lib/install";
import {
  clearGameLogs,
} from "@/hooks/useGameLogs";
import {
  killInstance,
  launchInstance,
  listRunningInstances,
  onGameExited,
} from "@/lib/launch";
import { exportInstanceMrpack, exportInstanceZip } from "@/lib/packs";

/** Shows one instance and the content selected by the route. */
export default function InstancePage() {
  const { id = "", tab } = useParams<{ id: string; tab?: string }>();
  const navigate = useNavigate();
  const [instance, setInstance] = useState<Instance | null>(null);
  const [installed, setInstalled] = useState(false);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [quickActionBusy, setQuickActionBusy] = useState(false);
  const { job, startJob } = useInstallProgress();

  const starting =
    job !== null &&
    job.error === null &&
    job.request.mode === "launch" &&
    job.request.instanceId === id;
  const installing =
    job !== null &&
    job.error === null &&
    job.request.mode === "install" &&
    job.request.instanceId === id;
  const activeTab: InstanceTab = isInstanceTab(tab) ? tab : "overview";

  // An unknown tab falls back to Overview without leaving the current URL in
  // a broken state.
  useEffect(() => {
    if (tab !== undefined && !isInstanceTab(tab)) {
      navigate(`/instances/${encodeURIComponent(id)}/overview`, { replace: true });
    }
  }, [id, navigate, tab]);

  /** Loads the instance and the state used by its header actions. */
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await getInstance(id);
      const [runningIds, filesInstalled] = await Promise.all([
        listRunningInstances(),
        isVersionInstalled(loaded.mcVersion),
      ]);
      setInstance(loaded);
      setRunning(runningIds.includes(id));
      setInstalled(filesInstalled);
    } catch (err: unknown) {
      setInstance(null);
      setLoadError(String(err));
      console.error("Could not load the instance page", err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the running state and play-time statistics up to date.
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    void onGameExited((event) => {
      if (disposed || event.instanceId !== id) return;
      setRunning(false);
      void getInstance(id)
        .then((updated) => {
          if (!disposed) setInstance(updated);
        })
        .catch((err: unknown) => {
          console.error("Could not refresh the instance after the game stopped", err);
        });
    })
      .then((stopListening) => {
        if (disposed) stopListening();
        else unlisten = stopListening;
      })
      .catch((err: unknown) => {
        console.error("Could not subscribe to game exit events", err);
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [id]);

  // The installed-files check depends on the selected Minecraft version.
  useEffect(() => {
    if (instance === null) return;
    let cancelled = false;
    void isVersionInstalled(instance.mcVersion)
      .then((value) => {
        if (!cancelled) setInstalled(value);
      })
      .catch((err: unknown) => {
        console.error("Could not check the installed Minecraft files", err);
      });
    return () => {
      cancelled = true;
    };
  }, [instance?.mcVersion]);

  /** Saves a name typed directly into the page header. */
  async function handleRename(name: string): Promise<boolean> {
    if (instance === null) return false;
    const trimmed = name.trim();
    if (trimmed === "") {
      toast.error("Enter an instance name");
      return false;
    }
    if (trimmed === instance.name) return true;

    try {
      const updated = await updateInstance({ ...instance, name: trimmed });
      setInstance(updated);
      toast.success(`Renamed “${instance.name}” to “${updated.name}”`);
      return true;
    } catch (err: unknown) {
      toast.error("Could not rename the instance", { description: String(err) });
      return false;
    }
  }

  /** Starts the game with the default account. */
  function handlePlay() {
    if (instance === null || starting || stopping) return;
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
        setInstalled(true);
        setRunning(true);
        void getInstance(instance.id)
          .then((updated) => setInstance(updated))
          .catch((err: unknown) => {
            console.error("Could not refresh the instance after launch", err);
          });
      },
    });
  }

  /** Stops the running game. */
  async function handleStop() {
    if (instance === null || stopping) return;
    setStopping(true);
    try {
      await killInstance(instance.id);
      setRunning(false);
      toast.success(`Stopped “${instance.name}”`);
    } catch (err: unknown) {
      toast.error("Could not stop the game", { description: String(err) });
    } finally {
      setStopping(false);
    }
  }

  /** Opens this instance's Minecraft folder. */
  async function handleOpenFolder() {
    if (instance === null) return;
    try {
      await openInstancePath(instance.id, "minecraft");
    } catch (err: unknown) {
      toast.error("Could not open the instance folder", { description: String(err) });
    }
  }

  /** Duplicates this instance and opens the copy's settings. */
  async function handleDuplicate() {
    if (instance === null || quickActionBusy) return;
    setQuickActionBusy(true);
    try {
      const copy = await duplicateInstance(instance.id, `${instance.name} copy`);
      toast.success(`Duplicated “${instance.name}”`);
      navigate(`/instances/${encodeURIComponent(copy.id)}/settings`);
    } catch (err: unknown) {
      toast.error("Could not duplicate the instance", { description: String(err) });
    } finally {
      setQuickActionBusy(false);
    }
  }

  /** Exports the instance as a modpack or a plain zip archive. */
  async function handleExport(kind: "mrpack" | "zip") {
    if (instance === null || quickActionBusy) return;
    setQuickActionBusy(true);
    try {
      const saved =
        kind === "mrpack"
          ? await exportInstanceMrpack(instance)
          : await exportInstanceZip(instance);
      if (saved) toast.success(`Exported “${instance.name}”`);
    } catch (err: unknown) {
      toast.error("Could not export the instance", { description: String(err) });
    } finally {
      setQuickActionBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="h-full min-h-0 p-6">
        <LoadingSkeleton variant="rows" count={6} />
      </div>
    );
  }

  if (instance === null || loadError !== null) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-6">
        <ErrorState
          message="This instance could not be found."
          onRetry={() => void load()}
          secondaryAction={{
            label: "Back to instances",
            onClick: () => navigate("/"),
          }}
          className="w-full max-w-lg"
        />
      </div>
    );
  }

  if (tab !== undefined && !isInstanceTab(tab)) {
    return <Navigate to={`/instances/${encodeURIComponent(id)}/overview`} replace />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <InstancePageHeader
        instance={instance}
        installed={installed}
        running={running}
        busy={starting || installing || stopping}
        onBack={() => navigate("/")}
        onRename={handleRename}
        onPlay={handlePlay}
        onStop={() => void handleStop()}
        onInstall={() => {
          startJob({
            versionId: instance.mcVersion,
            instanceId: instance.id,
            instanceName: instance.name,
            mode: "install",
            onComplete: () => setInstalled(true),
          });
        }}
        onOpenFolder={() => void handleOpenFolder()}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <InstanceTabNav instanceId={instance.id} activeTab={activeTab} />

        <section
          className={cn(
            "min-h-0 min-w-0 flex-1",
            activeTab === "settings" ? "overflow-hidden" : "overflow-y-auto p-6",
          )}
        >
          {activeTab === "overview" && (
            <InstanceOverview
              instance={instance}
              busy={quickActionBusy}
              onSaved={setInstance}
              onDuplicate={() => void handleDuplicate()}
              onExport={(kind) => void handleExport(kind)}
              onOpenFolder={() => void handleOpenFolder()}
            />
          )}
          {activeTab === "mods" && <ModsPanel instance={instance} />}
          {activeTab === "resource-packs" && (
            <PacksPanel instance={instance} kind="resource" />
          )}
          {activeTab === "shader-packs" && (
            <PacksPanel instance={instance} kind="shader" />
          )}
          {activeTab === "worlds" && (
            <WorldsPanel
              instance={instance}
              onPlay={handlePlay}
              playing={starting}
            />
          )}
          {activeTab === "screenshots" && <ScreenshotsPanel instance={instance} />}
          {activeTab === "servers" && <ServersPanel instance={instance} />}
          {activeTab === "logs" && (
            <GameLogPanel
              instanceId={instance.id}
              running={running}
              starting={starting}
              onPlay={handlePlay}
            />
          )}
          {activeTab === "settings" && (
            <InstanceSettingsPanel instance={instance} onSaved={setInstance} />
          )}
        </section>
      </div>

    </div>
  );
}
