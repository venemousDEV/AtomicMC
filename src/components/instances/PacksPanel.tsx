// The "Resource packs" and "Shader packs" tabs of the instance page (one
// component for both, switched by the `kind` prop): lists the packs in the
// instance's pack folder with an enable/disable switch (the game reads the
// switch from options.txt) and a menu with Remove.

import { useCallback, useEffect, useState } from "react";
import { FolderOpen, LoaderCircle, Plus, Search } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FramedTable } from "@/components/instances/FramedTable";
import {
  PACK_TABLE_COLUMNS,
  PackListTable,
  packTableHeaders,
} from "@/components/instances/PackListTable";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openInstancePath, type Instance } from "@/lib/instances";
import {
  listResourcePacks,
  listShaderPacks,
  removePack,
  setResourcePackEnabled,
  setShaderPackEnabled,
  type GamePack,
} from "@/lib/instancePacks";

interface PacksPanelProps {
  /** The instance whose packs are listed. */
  instance: Instance;
  /** Which pack folder this tab manages. */
  kind: "resource" | "shader";
}

/** The pack list tab: a searchable table of installed packs. */
export function PacksPanel({ instance, kind }: PacksPanelProps) {
  const navigate = useNavigate();
  const [packs, setPacks] = useState<GamePack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** The file whose switch is currently being saved. */
  const [busyFile, setBusyFile] = useState<string | null>(null);
  /** The pack waiting for the remove confirmation; null while closed. */
  const [removeTarget, setRemoveTarget] = useState<GamePack | null>(null);
  const [removing, setRemoving] = useState(false);

  /** The pack list and toggle commands for this tab's kind. */
  const listPacks = kind === "resource" ? listResourcePacks : listShaderPacks;
  const setPackEnabled =
    kind === "resource" ? setResourcePackEnabled : setShaderPackEnabled;
  const folder = kind === "resource" ? "resourcepacks" : "shaderpacks";
  const label = kind === "resource" ? "resource pack" : "shader pack";

  /** Reloads the pack list (after toggles and removals). */
  const refresh = useCallback(
    async (showSkeleton = false) => {
      if (showSkeleton) setPacks(null);
      setError(null);
      try {
        setPacks(await listPacks(instance.id));
      } catch (err: unknown) {
        setError(String(err));
      }
    },
    [instance.id, listPacks],
  );

  // Load once when the tab is shown.
  useEffect(() => {
    void refresh(true);
  }, [refresh]);

  /** Turns a pack on or off (the game reads this from options.txt). */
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

  /** Opens the pack folder in the file manager. */
  async function handleOpenFolder() {
    try {
      await openInstancePath(instance.id, `minecraft/${folder}`);
    } catch (err: unknown) {
      toast.error(`Could not open the ${folder} folder`, { description: String(err) });
    }
  }

  /** Deletes the pack after the confirmation dialog was accepted. */
  async function handleRemove() {
    if (removeTarget === null) return;
    setRemoving(true);
    try {
      await removePack(instance.id, kind === "resource" ? "resourcepack" : "shader", removeTarget.filename);
      toast.success(`Removed “${removeTarget.filename}”`);
      setRemoveTarget(null);
      // Refresh in the background; a list error is shown by the table itself.
      void refresh();
    } catch (err: unknown) {
      toast.error(`Could not remove ${removeTarget.filename}`, { description: String(err) });
    } finally {
      setRemoving(false);
    }
  }

  const needle = query.trim().toLowerCase();
  const filteredPacks = (packs ?? []).filter(
    (pack) => needle === "" || pack.filename.toLowerCase().includes(needle),
  );
  const browseHref = `/instances/${encodeURIComponent(instance.id)}/mods/browse?type=${
    kind === "resource" ? "resourcepack" : "shader"
  }`;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Header row: filter box + the pack actions. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="relative w-64 max-w-full">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Filter ${label}s...`}
            aria-label={`Filter installed ${label}s`}
            className="pl-8"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void handleOpenFolder()}>
            <FolderOpen />
            Open folder
          </Button>
          <Button asChild>
            <Link to={browseHref}>
              <Plus />
              Browse {label}s
            </Link>
          </Button>
        </div>
      </div>

      {/* The one framed table: header stays, the body swaps by state. */}
      <FramedTable template={PACK_TABLE_COLUMNS} headers={packTableHeaders(kind)}>
        {error !== null ? (
          <ErrorState
            message={`Could not load the installed ${label}s. ${error}`}
            onRetry={() => void refresh(true)}
            className="m-4 flex-1 border-0"
          />
        ) : packs === null ? (
          <PackTableSkeleton />
        ) : packs.length === 0 ? (
          <EmptyState
            title={`No ${label}s installed`}
            description={`Install ${label}s from Modrinth to add them to this instance.`}
            action={{
              label: `Browse ${label}s`,
              onClick: () => navigate(browseHref),
            }}
            className="m-4 flex-1 border-0"
          />
        ) : filteredPacks.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-[13px] leading-[18px] text-muted-foreground">
              No installed {label}s match “{query.trim()}”.
            </p>
            <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </div>
        ) : (
          <PackListTable
            packs={filteredPacks}
            kind={kind}
            busyFile={busyFile}
            onToggle={(pack) => void handleToggle(pack)}
            onRemove={(pack) => setRemoveTarget(pack)}
          />
        )}
      </FramedTable>

      <AlertDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {label} '{removeTarget?.filename}'?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Its file or folder will be deleted from this instance. You can install it again
              from Browse {label}s.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={removing}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removing}
              onClick={(event) => {
                // Keep the dialog open until the removal finished or failed.
                event.preventDefault();
                void handleRemove();
              }}
            >
              {removing ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Removing…
                </>
              ) : (
                "Remove"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Skeleton rows shaped like the pack table, shown while the list loads. */
function PackTableSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="flex min-h-0 flex-1 flex-col divide-y divide-outline-variant"
    >
      <span className="sr-only">Loading installed packs</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="grid grid-cols-[36px_minmax(0,1fr)_100px_64px_36px] items-center px-4 py-3"
        >
          <div className="skeleton size-6 animate-pulse rounded-sm bg-surface-variant" />
          <div className="flex min-w-0 flex-col gap-1.5 pr-3">
            <div className="skeleton h-3.5 w-32 max-w-full animate-pulse rounded bg-surface-variant" />
            <div className="skeleton h-2.5 w-48 max-w-full animate-pulse rounded bg-surface-variant" />
          </div>
          <div className="skeleton h-3 w-12 animate-pulse rounded bg-surface-variant" />
          <div className="skeleton mx-auto h-5 w-9 animate-pulse rounded-full bg-surface-variant" />
          <div className="skeleton ml-auto size-6 animate-pulse rounded bg-surface-variant" />
        </div>
      ))}
    </div>
  );
}
