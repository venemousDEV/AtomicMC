// Instances page: a grid of instance cards backed by the real instance
// commands. Handles the three states every async view needs (AGENTS.md):
// loading, error and success, plus dialogs to create / edit / duplicate /
// delete instances.

import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Plus, RotateCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { CreateInstanceDialog } from "@/components/instances/CreateInstanceDialog";
import { DeleteConfirmDialog } from "@/components/instances/DeleteConfirmDialog";
import { EditInstanceDialog } from "@/components/instances/EditInstanceDialog";
import { InstanceCard } from "@/components/instances/InstanceCard";
import { InstallProgressDialog } from "@/components/instances/InstallProgressDialog";
import {
  duplicateInstance,
  listInstances,
  type Instance,
} from "@/lib/instances";
import { isVersionInstalled } from "@/lib/install";

/** Shows all game instances in a grid, or loading / error / empty states. */
export default function InstancesPage() {
  const [instances, setInstances] = useState<Instance[]>([]);
  // Version id → whether its client jar is already installed.
  const [installedVersions, setInstalledVersions] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The install whose progress dialog is open (null: dialog closed).
  const [installTarget, setInstallTarget] = useState<{
    versionId: string;
    instanceName: string;
  } | null>(null);

  // One place to reload the list — used on mount and after every change.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listInstances();
      setInstances(list);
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

  // Stable callback so the dialog's install effect does not restart.
  const handleInstalled = useCallback(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  const [createOpen, setCreateOpen] = useState(false);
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

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Instances</h1>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus />
          Create instance
        </Button>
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
          <Button onClick={() => setCreateOpen(true)}>
            <Plus />
            Create instance
          </Button>
        </div>
      ) : (
        // Auto-fill grid: tiles stay 220–260px wide, however many there are.
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
          {instances.map((instance) => (
            <InstanceCard
              key={instance.id}
              instance={instance}
              busy={busyId === instance.id}
              onEdit={setEditing}
              onDelete={setDeleting}
              onDuplicate={(target) => void handleDuplicate(target)}
              onInstall={(target) =>
                setInstallTarget({ versionId: target.mcVersion, instanceName: target.name })
              }
              installed={installedVersions[instance.mcVersion] === true}
            />
          ))}
        </div>
      )}

      <CreateInstanceDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={() => void load()} />
      <EditInstanceDialog instance={editing} onClose={() => setEditing(null)} onEdited={() => void load()} />
      <DeleteConfirmDialog
        instance={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => void load()}
      />
      <InstallProgressDialog
        versionId={installTarget?.versionId ?? null}
        instanceName={installTarget?.instanceName}
        onClose={() => setInstallTarget(null)}
        onInstalled={handleInstalled}
      />
    </div>
  );
}
