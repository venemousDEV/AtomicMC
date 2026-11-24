// The "Resource packs" and "Shader packs" tabs of the instance settings
// dialog (one component for both, switched by the `kind` prop): lists the
// packs in the instance's pack folder with enable/disable toggles that write
// options.txt.

import { useCallback, useEffect, useState } from "react";
import { FolderOpen, LoaderCircle, Power, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { VirtualList } from "@/components/ui/virtual-list";
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  listResourcePacks,
  listShaderPacks,
  setResourcePackEnabled,
  setShaderPackEnabled,
  type GamePack,
} from "@/lib/instancePacks";
import { formatModSize } from "@/lib/mods";

interface PacksPanelProps {
  /** The instance whose packs are listed. */
  instance: Instance;
  /** Which pack folder this tab manages. */
  kind: "resource" | "shader";
}

/** The pack list tab: one row per pack with an enable/disable toggle. */
export function PacksPanel({ instance, kind }: PacksPanelProps) {
  const [packs, setPacks] = useState<GamePack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  /** The pack whose toggle is currently running. */
  const [busyFile, setBusyFile] = useState<string | null>(null);

  /** The pack list and toggle commands for this tab's kind. */
  const listPacks = kind === "resource" ? listResourcePacks : listShaderPacks;
  const setPackEnabled = kind === "resource" ? setResourcePackEnabled : setShaderPackEnabled;
  const folder = kind === "resource" ? "resourcepacks" : "shaderpacks";

  /** Reloads the pack list (after toggles). */
  const refresh = useCallback(async () => {
    setReloading(true);
    try {
      setPacks(await listPacks(instance.id));
      setError(null);
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setReloading(false);
    }
  }, [instance.id, listPacks]);

  // Load once when the tab is shown.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Toggles a pack on or off in options.txt. */
  async function handleToggle(pack: GamePack) {
    setBusyFile(pack.filename);
    try {
      await setPackEnabled(instance.id, pack.filename, !pack.enabled);
      await refresh();
    } catch (err: unknown) {
      toast.error(
        `Could not ${pack.enabled ? "disable" : "enable"} ${pack.filename}`,
        { description: String(err) },
      );
    } finally {
      setBusyFile(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          {kind === "resource"
            ? "Enabled packs are activated in game via Options → Resource Packs."
            : "Needs a shader mod (Iris/OptiFine) and is chosen in the video settings."}
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openInstancePath(instance.id, `minecraft/${folder}`)}
            aria-label={`Open the ${folder} folder`}
          >
            <FolderOpen />
            Open folder
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refresh()}
            disabled={reloading}
            aria-label="Refresh the pack list"
          >
            {reloading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
            Refresh
          </Button>
        </div>
      </div>

      {error !== null && (
        <div className="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3">
          <p className="text-destructive text-sm">Loading the packs failed: {error}</p>
          <Button size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {packs !== null && error === null && packs.length === 0 && (
        <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
          No {kind === "resource" ? "resource" : "shader"} packs installed yet. You
          can install some from the Mods tab (Browse Modrinth).
        </p>
      )}

      {packs !== null && packs.length > 0 && (
        <VirtualList
          items={packs}
          getItemKey={(pack) => pack.filename}
          estimateSize={() => 60}
          className="max-h-72 rounded-md border"
          rowClassName="border-b border-border/50"
          measure
          ariaLabel={`${kind === "resource" ? "Resource" : "Shader"} packs`}
        >
          {(pack) => (
            <div className="flex items-center gap-3 p-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={pack.filename}>
                  {pack.filename}
                </p>
                <p className="text-muted-foreground text-xs">{formatModSize(pack.size)}</p>
              </div>
              <Button
                size="sm"
                variant={pack.enabled ? "outline" : "secondary"}
                onClick={() => void handleToggle(pack)}
                disabled={busyFile === pack.filename}
                aria-label={pack.enabled ? `Disable ${pack.filename}` : `Enable ${pack.filename}`}
              >
                {busyFile === pack.filename ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <Power />
                )}
                {pack.enabled ? "Disable" : "Enable"}
              </Button>
            </div>
          )}
        </VirtualList>
      )}
    </div>
  );
}
