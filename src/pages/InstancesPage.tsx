// Instances page: a grid of instance cards backed by the real instance
// commands. Handles the three states every async view needs (AGENTS.md):
// loading, error and success, plus dialogs to create / edit / duplicate /
// delete instances. It also runs games: Play / Kill, the "Running" state and
// the live log console fed by "game-log" / "game-exited" events.

import { useCallback, useEffect, useState } from "react";
import { Import, LoaderCircle, Plus, RotateCw } from "lucide-react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { CreateInstanceDialog } from "@/components/instances/CreateInstanceDialog";
import { DeleteConfirmDialog } from "@/components/instances/DeleteConfirmDialog";
import { GameLogDialog } from "@/components/instances/GameLogDialog";
import { ImportPackDialog } from "@/components/instances/ImportPackDialog";
import { InstanceCard } from "@/components/instances/InstanceCard";
import { InstanceSettingsDialog } from "@/components/instances/InstanceSettingsDialog";
import { InstallProgressDialog } from "@/components/instances/InstallProgressDialog";
import {
  duplicateInstance,
  listInstances,
  type Instance,
} from "@/lib/instances";
import { isVersionInstalled } from "@/lib/install";
import { exportInstanceMrpack, exportInstanceZip } from "@/lib/packs";
import {
  killInstance,
  launchInstance,
  listRunningInstances,
  onGameExited,
  onGameLog,
  type GameLogLine,
} from "@/lib/launch";

/** Keep at most this many log lines per instance, so memory stays bounded. */
const MAX_LOG_LINES = 5000;

/** Shows all game instances in a grid, or loading / error / empty states. */
export default function InstancesPage() {
  const [instances, setInstances] = useState<Instance[]>([]);
  // Version id → whether its client jar is already installed.
  const [installedVersions, setInstalledVersions] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Ids of instances whose game is running right now.
  const [runningIds, setRunningIds] = useState<string[]>([]);
  // Id of the instance currently being started (install + spawn).
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  // Collected game output per instance id.
  const [logs, setLogs] = useState<Record<string, GameLogLine[]>>({});
  // Instance whose log console is open, if any.
  const [logTarget, setLogTarget] = useState<Instance | null>(null);
  // Install / launch-before-play whose progress dialog is open.
  const [prepareTarget, setPrepareTarget] = useState<{
    instance: Instance;
    mode: "install" | "launch";
  } | null>(null);

  // One place to reload the list — used on mount and after every change.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, running] = await Promise.all([listInstances(), listRunningInstances()]);
      setInstances(list);
      setRunningIds(running);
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

  // Live game events: append log lines and clear the Running state on exit.
  // The listeners live here because this page owns the log console.
  useEffect(() => {
    let disposed = false;
    let unlistenLog: UnlistenFn | undefined;
    let unlistenExit: UnlistenFn | undefined;

    const setup = async () => {
      unlistenLog = await onGameLog((event) => {
        if (disposed) return;
        setLogs((previous) => {
          const current = previous[event.instanceId] ?? [];
          const next = [...current, { stream: event.stream, line: event.line }];
          return {
            ...previous,
            [event.instanceId]:
              next.length > MAX_LOG_LINES ? next.slice(next.length - MAX_LOG_LINES) : next,
          };
        });
      });
      unlistenExit = await onGameExited((event) => {
        if (disposed) return;
        setRunningIds((previous) => previous.filter((id) => id !== event.instanceId));
        toast.info(
          event.code === null || event.code === undefined
            ? "Minecraft was stopped"
            : `Minecraft exited (code ${event.code})`,
        );
      });
    };
    void setup();

    return () => {
      disposed = true;
      unlistenLog?.();
      unlistenExit?.();
    };
  }, []);

  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // Chosen card actions; the corresponding dialog is open while not null.
  const [editing, setEditing] = useState<Instance | null>(null);
  const [deleting, setDeleting] = useState<Instance | null>(null);
  // Id of the card whose duplicate/delete is running (spinner in its menu).
  const [busyId, setBusyId] = useState<string | null>(null);

  /** Copies an instance; the copy is named "<name> copy". */
  async function handleDuplicate(instance: Instance) {
    setBusyId(instance.id);
    try {
      const copy = await duplicateInstance(instance.id, `${instance.name} copy`);
      toast.success(`Duplicated “${instance.name}”`);
      await load();
      setEditing(copy);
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
    setLogs((previous) => ({ ...previous, [instance.id]: [] }));

    if (installedVersions[instance.mcVersion] !== true) {
      // The progress dialog runs the launch (install + spawn) and shows the
      // download progress from "install-progress" events.
      setPrepareTarget({ instance, mode: "launch" });
      return;
    }

    setLaunchingId(instance.id);
    try {
      await launchInstance(instance.id, null);
      setRunningIds((previous) =>
        previous.includes(instance.id) ? previous : [...previous, instance.id],
      );
      // Show the live output right away.
      setLogTarget(instance);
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

  /** Called by the progress dialog when install/launch finished. */
  function handlePrepareFinished() {
    if (prepareTarget?.mode === "launch") {
      const started = prepareTarget.instance;
      setRunningIds((previous) =>
        previous.includes(started.id) ? previous : [...previous, started.id],
      );
      setLogTarget(started);
      setPrepareTarget(null);
    }
    // Refresh "installed" flags either way.
    void load();
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Instances</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <Import />
            Import
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus />
            Create instance
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-dashed p-6 text-center">
          <p className="text-destructive text-sm">Could not load instances: {error}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
            <RotateCw />
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed py-24 text-muted-foreground text-sm">
          <LoaderCircle className="size-4 animate-spin" />
          Loading instances…
        </div>
      ) : instances.length === 0 && !error ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed py-24">
          <p className="text-muted-foreground text-sm">No instances yet</p>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Import />
              Import
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus />
              Create instance
            </Button>
          </div>
        </div>
      ) : (
        // Auto-fill grid: tiles stay 220–260px wide, however many there are.
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {instances.map((instance) => (
            <InstanceCard
              key={instance.id}
              instance={instance}
              busy={busyId === instance.id}
              installed={installedVersions[instance.mcVersion] === true}
              running={runningIds.includes(instance.id)}
              launching={launchingId === instance.id}
              hasLog={(logs[instance.id]?.length ?? 0) > 0}
              onEdit={setEditing}
              onDelete={setDeleting}
              onDuplicate={(target) => void handleDuplicate(target)}
              onExportMrpack={(target) => void handleExport(target, "mrpack")}
              onExportZip={(target) => void handleExport(target, "zip")}
              onInstall={(target) => setPrepareTarget({ instance: target, mode: "install" })}
              onPlay={(target) => void handlePlay(target)}
              onKill={(target) => void handleKill(target)}
              onShowLog={setLogTarget}
            />
          ))}
        </div>
      )}

      <CreateInstanceDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={() => void load()} />
      <ImportPackDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => void load()}
      />
      <InstanceSettingsDialog instance={editing} onClose={() => setEditing(null)} onSaved={() => void load()} />
      <DeleteConfirmDialog
        instance={deleting}
        onClose={() => setDeleting(null)}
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

      <GameLogDialog
        open={logTarget !== null}
        instanceName={logTarget?.name ?? ""}
        lines={logTarget ? (logs[logTarget.id] ?? []) : []}
        onClose={() => setLogTarget(null)}
      />
    </div>
  );
}
