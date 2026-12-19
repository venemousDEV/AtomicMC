// Full page for one Minecraft instance. The route selects a vertical tab and
// the page keeps the instance's play, install and settings behavior.

import { useCallback, useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { Navigate, useNavigate, useParams } from "react-router";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { ErrorState } from "@/components/ErrorState";
import { CrashDoctorPanel } from "@/components/instances/CrashDoctorPanel";
import { GameLogPanel } from "@/components/instances/GameLogPanel";
import { InstanceOverview } from "@/components/instances/InstanceOverview";
import { InstancePageHeader } from "@/components/instances/InstancePageHeader";
import { PixelWipe } from "@/components/reactbits/PixelWipe";
import { InstanceSettingsPanel } from "@/components/instances/InstanceSettingsPanel";
import {
  InstanceTabNav,
  isInstanceTab,
  railIndexForTab,
  type InstanceRailCounts,
  type InstanceTab,
} from "@/components/instances/InstanceTabNav";
import { useInstallProgress } from "@/components/instances/InstallProgressProvider";
import { ModsPanel } from "@/components/instances/ModsPanel";
import { PacksPanel } from "@/components/instances/PacksPanel";
import { ScreenshotsPanel } from "@/components/instances/ScreenshotsPanel";
import { ServersPanel } from "@/components/instances/ServersPanel";
import { TimeMachinePanel } from "@/components/instances/TimeMachinePanel";
import { WorldsPanel } from "@/components/instances/WorldsPanel";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n } from "@/i18n";
import { diagnoseLastRun } from "@/lib/crashDoctor";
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
import { listResourcePacks, listShaderPacks } from "@/lib/instancePacks";
import { listInstalledMods } from "@/lib/mods";
import { exportInstanceMrpack, exportInstanceZip } from "@/lib/packs";
import { listScreenshots } from "@/lib/screenshots";
import { listSyncGroups } from "@/lib/sharing";

/** Shows one instance and the content selected by the route. */
export default function InstancePage() {
  const { id = "", tab } = useParams<{ id: string; tab?: string }>();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [instance, setInstance] = useState<Instance | null>(null);
  const [installed, setInstalled] = useState(false);
  const [running, setRunning] = useState(false);
  const [shared, setShared] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [quickActionBusy, setQuickActionBusy] = useState(false);
  const [counts, setCounts] = useState<InstanceRailCounts>({});
  const { job, startJob } = useInstallProgress();
  const showSkeleton = useDelayedLoading(loading);
  const previousTab = useRef<InstanceTab | null>(null);
  const previousRailIndex = useRef(0);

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
  const activeRailIndex = railIndexForTab(activeTab);
  // The first section is animated by the page enter; later tab changes enter
  // from below when moving down the rail and from above when moving up.
  const tabChanged = previousTab.current !== null && previousTab.current !== activeTab;
  const sectionEnterClass = tabChanged
    ? activeRailIndex < previousRailIndex.current
      ? "section-enter-up"
      : "section-enter-down"
    : undefined;

  useEffect(() => {
    previousTab.current = activeTab;
    previousRailIndex.current = activeRailIndex;
  }, [activeTab, activeRailIndex]);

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
      // Sharing is optional: a failure here must never block the page.
      try {
        const groups = await listSyncGroups();
        setShared(groups.some((group) => group.members.includes(loaded.id)));
      } catch (err: unknown) {
        console.error("Could not check the sharing groups", err);
      }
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

  // Optional counts shown on the rail; a failed count never breaks the page.
  useEffect(() => {
    if (instance === null) return;
    const instanceId = instance.id;
    let cancelled = false;

    async function loadCounts() {
      const [modsResult, resourceResult, shaderResult, shotsResult] =
        await Promise.allSettled([
          listInstalledMods(instanceId),
          listResourcePacks(instanceId),
          listShaderPacks(instanceId),
          listScreenshots(instanceId),
        ]);
      if (cancelled) return;

      const next: InstanceRailCounts = {};
      if (modsResult.status === "fulfilled") {
        next.mods = modsResult.value.filter((mod) => mod.kind === "mod").length;
      }
      const resourceCount =
        resourceResult.status === "fulfilled" ? resourceResult.value.length : null;
      const shaderCount =
        shaderResult.status === "fulfilled" ? shaderResult.value.length : null;
      if (resourceCount !== null || shaderCount !== null) {
        next.packs = (resourceCount ?? 0) + (shaderCount ?? 0);
      }
      if (shotsResult.status === "fulfilled") {
        next.screenshots = shotsResult.value.length;
      }
      setCounts(next);
    }

    void loadCounts();
    return () => {
      cancelled = true;
    };
  }, [instance?.id]);

  // Keep the running state and play-time statistics up to date.
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    void onGameExited((event) => {
      if (disposed || event.instanceId !== id) return;
      setRunning(false);
      // A non-zero exit is a crash: ask Crash Doctor whether it can explain it.
      if (event.code !== null && event.code !== 0) {
        void diagnoseLastRun(id)
          .then((found) => {
            if (disposed || found.length === 0) return;
            toast.error(t("crashDoctor.crashed"), {
              action: {
                label: t("crashDoctor.findOutWhy"),
                onClick: () =>
                  navigate(`/instances/${encodeURIComponent(id)}/logs`),
              },
            });
          })
          .catch((err: unknown) => {
            console.error("Could not diagnose the crashed game", err);
          });
      }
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
  }, [id, navigate, t]);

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

  if (loading || showSkeleton) {
    return (
      <div className="instance-page flex h-full min-h-0 flex-col">
        {showSkeleton && <InstancePageSkeleton />}
      </div>
    );
  }

  if (instance === null || loadError !== null) {
    return (
      <div className="instance-page flex h-full min-h-0 items-center justify-center">
        <ErrorState
          message="This instance could not be found."
          details={loadError ?? undefined}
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
    <div className="instance-page flex h-full min-h-0 flex-col gap-4 bg-background">
      <InstancePageHeader
        instance={instance}
        installed={installed}
        running={running}
        shared={shared}
        busy={starting || installing || stopping}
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

      <div className="instance-body flex min-h-0 min-w-0 flex-1">
        <InstanceTabNav
          instanceId={instance.id}
          activeTab={activeTab}
          counts={counts}
        />

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <section
            key={activeTab}
            className={cn(
              "min-h-0 min-w-0 flex-1",
              activeTab === "settings" ||
              activeTab === "mods" ||
              activeTab === "logs"
                ? "flex flex-col overflow-hidden"
                : "overflow-y-auto",
              sectionEnterClass,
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
            {activeTab === "mods" && (
              <ModsPanel
                instance={instance}
                onCountChange={(count) =>
                  setCounts((current) =>
                    current.mods === count ? current : { ...current, mods: count },
                  )
                }
              />
            )}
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
            {activeTab === "time-machine" && (
              <TimeMachinePanel
                instance={instance}
                running={running}
                onInstanceUpdated={setInstance}
              />
            )}
            {activeTab === "servers" && <ServersPanel instance={instance} />}
            {activeTab === "logs" && (
              <div className="flex min-h-0 flex-1 flex-col gap-4">
                <CrashDoctorPanel
                  instance={instance}
                  onInstanceUpdated={setInstance}
                  onOpenMods={(project) =>
                    navigate(
                      `/instances/${encodeURIComponent(instance.id)}/mods/browse?q=${encodeURIComponent(project)}`,
                    )
                  }
                  onOpenJavaSettings={() =>
                    navigate(`/instances/${encodeURIComponent(instance.id)}/settings`)
                  }
                  onOpenTimeMachine={() =>
                    navigate(`/instances/${encodeURIComponent(instance.id)}/time-machine`)
                  }
                />
                <GameLogPanel
                  instanceId={instance.id}
                  running={running}
                  starting={starting}
                  onPlay={handlePlay}
                />
              </div>
            )}
            {activeTab === "settings" && (
              <InstanceSettingsPanel
                instance={instance}
                onSaved={setInstance}
                onSharedChange={setShared}
              />
            )}
          </section>
          {/* React Bits PixelTransition (via PixelWipe): a pixel wall wipes
              over the section when the rail selection changes. */}
          <PixelWipe signal={activeTab} />
        </div>
      </div>
    </div>
  );
}

/** Placeholder page shown while the instance loads longer than 100ms. */
function InstancePageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex h-full min-h-0 flex-col gap-4"
    >
      <span className="sr-only">Loading instance</span>

      <div className="flex shrink-0 items-center gap-4" aria-hidden>
        <div className="skeleton size-12 shrink-0 rounded-md" />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="skeleton h-4 w-44 max-w-full rounded-sm" />
          <div className="skeleton h-3 w-60 max-w-full rounded-sm" />
        </div>
      </div>

      <div className="instance-body flex min-h-0 min-w-0 flex-1" aria-hidden>
        <div className="instance-rail">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="skeleton h-10 rounded-md" />
          ))}
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
          <div className="skeleton h-6 w-24 rounded-sm" />
          <div className="data-table-frame flex min-h-0 flex-1 flex-col overflow-hidden">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="flex min-h-16 items-center gap-4 border-b border-border px-4 py-3 last:border-b-0"
              >
                <div className="skeleton size-9 shrink-0 rounded-md" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="skeleton h-3 w-2/5 max-w-full rounded-sm" />
                  <div className="skeleton h-2.5 w-1/4 max-w-full rounded-sm" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
