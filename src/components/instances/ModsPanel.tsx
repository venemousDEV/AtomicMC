// The "Mods" tab of the instance settings dialog: lists the mods / resource
// packs / shaders installed in the instance with an enable/disable toggle
// (rename to `<name>.disabled`) and a remove button, plus a "Browse
// Modrinth" button that opens the browse dialog for one-click installs.

import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Power, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { VirtualList } from "@/components/ui/virtual-list";
import type { Instance } from "@/lib/instances";
import {
  formatModSize,
  listInstalledMods,
  projectTypeLabel,
  removeMod,
  setModEnabled,
  type InstalledMod,
} from "@/lib/mods";
import { ModrinthBrowseDialog } from "@/components/instances/ModrinthBrowseDialog";

interface ModsPanelProps {
  /** The instance whose mods are listed. */
  instance: Instance;
}

/** The mod list tab: mod rows + the browse dialog trigger. */
export function ModsPanel({ instance }: ModsPanelProps) {
  const [mods, setMods] = useState<InstalledMod[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  /** The file whose toggle/remove is currently running. */
  const [busyFile, setBusyFile] = useState<string | null>(null);
  const [browseOpen, setBrowseOpen] = useState(false);

  /** Reloads the installed-mod list (after installs, toggles, removals). */
  const refresh = useCallback(async () => {
    setReloading(true);
    try {
      const list = await listInstalledMods(instance.id);
      setMods(list);
      setError(null);
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setReloading(false);
    }
  }, [instance.id]);

  // Load once when the tab is shown.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Toggles a file between `<name>` and `<name>.disabled`. */
  async function handleToggle(mod: InstalledMod) {
    setBusyFile(mod.filename);
    try {
      await setModEnabled(instance.id, mod.kind, mod.filename, !mod.enabled);
      await refresh();
    } catch (err: unknown) {
      toast.error(`Could not ${mod.enabled ? "disable" : "enable"} ${mod.name}`, {
        description: String(err),
      });
    } finally {
      setBusyFile(null);
    }
  }

  /** Deletes the file for good. */
  async function handleRemove(mod: InstalledMod) {
    setBusyFile(mod.filename);
    try {
      await removeMod(instance.id, mod.kind, mod.filename);
      toast.success(`Removed “${mod.name}”`);
      await refresh();
    } catch (err: unknown) {
      toast.error(`Could not remove ${mod.name}`, { description: String(err) });
    } finally {
      setBusyFile(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          Files live in the instance&apos;s <code>minecraft/</code> folder.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refresh()}
            disabled={reloading}
            aria-label="Refresh the mod list"
          >
            {reloading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
            Refresh
          </Button>
          <Button size="sm" onClick={() => setBrowseOpen(true)}>
            Browse Modrinth
          </Button>
        </div>
      </div>

      {error !== null && (
        <div className="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3">
          <p className="text-destructive text-sm">Loading the mods failed: {error}</p>
          <Button size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {mods !== null && error === null && mods.length === 0 && (
        <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
          No mods installed yet. Use “Browse Modrinth” to install some.
        </p>
      )}

      {mods !== null && mods.length > 0 && (
        <VirtualList
          items={mods}
          getItemKey={(mod) => `${mod.kind}/${mod.filename}`}
          estimateSize={() => 60}
          className="max-h-72 rounded-md border"
          rowClassName="border-b border-border/50"
          measure
          ariaLabel="Installed mods"
        >
          {(mod) => (
            <div className="flex items-center gap-3 p-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={mod.filename}>
                  {mod.name}
                  {mod.version !== null && (
                    <span className="text-muted-foreground font-normal"> {mod.version}</span>
                  )}
                </p>
                <p className="text-muted-foreground truncate text-xs">
                  {projectTypeLabel(mod.kind)} · {formatModSize(mod.size)} · {mod.filename}
                </p>
              </div>
              <Button
                size="sm"
                variant={mod.enabled ? "outline" : "secondary"}
                onClick={() => void handleToggle(mod)}
                disabled={busyFile === mod.filename}
                aria-label={mod.enabled ? `Disable ${mod.name}` : `Enable ${mod.name}`}
              >
                {busyFile === mod.filename ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Power />
                )}
                {mod.enabled ? "Disable" : "Enable"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => void handleRemove(mod)}
                disabled={busyFile === mod.filename}
                aria-label={`Remove ${mod.name}`}
              >
                <Trash2 />
              </Button>
            </div>
          )}
        </VirtualList>
      )}

      <ModrinthBrowseDialog
        instance={instance}
        installed={mods ?? []}
        open={browseOpen}
        onClose={() => setBrowseOpen(false)}
        onInstalled={() => void refresh()}
      />
    </div>
  );
}
