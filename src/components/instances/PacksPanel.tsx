// The "Packs" tab of an instance (resource packs and shaders share this
// component, switched by the `kind` prop). Lists installed packs with an
// enable/disable switch and a Remove action, with a Worlds/Servers-style
// segmented switch between the two pack kinds.

import { useCallback, useEffect, useRef, useState } from "react";
import { FolderOpen, LoaderCircle, Plus } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import {
  PACK_TABLE_COLUMNS,
  PackListTable,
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
import { DataTableFrame, DataTableHead } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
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

type PackKind = "resource" | "shader";

/** The pack list tab: a searchable table of installed packs. */
export function PacksPanel({ instance, kind }: PacksPanelProps) {
  const navigate = useNavigate();
  const [packs, setPacks] = useState<GamePack[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** The file whose switch is currently being saved. */
  const [busyFile, setBusyFile] = useState<string | null>(null);
  /** The pack waiting for the remove confirmation; null while closed. */
  const [removeTarget, setRemoveTarget] = useState<GamePack | null>(null);
  const [removing, setRemoving] = useState(false);

  // Reset the search and dialog when switching between packs and shaders.
  useEffect(() => {
    setQuery("");
    setRemoveTarget(null);
    setBusyFile(null);
  }, [kind]);

  /** The pack list and toggle commands for this tab's kind. */
  const listPacks = kind === "resource" ? listResourcePacks : listShaderPacks;
  const setPackEnabled =
    kind === "resource" ? setResourcePackEnabled : setShaderPackEnabled;
  const folder = kind === "resource" ? "resourcepacks" : "shaderpacks";
  const label = kind === "resource" ? "resource pack" : "shader pack";
  const pluralLabel = kind === "resource" ? "resource packs" : "shaders";

  const showSkeleton = useDelayedLoading(loading);
  const requestId = useRef(0);

  /** Reloads the pack list (after toggles and removals). */
  const refresh = useCallback(
    async (showSkeletonOnStart = false) => {
      const request = ++requestId.current;
      if (showSkeletonOnStart) {
        setLoading(true);
        setPacks(null);
      }
      setError(null);
      try {
        const list = await listPacks(instance.id);
        if (request === requestId.current) setPacks(list);
      } catch (err: unknown) {
        if (request === requestId.current) setError(String(err));
      } finally {
        if (showSkeletonOnStart && request === requestId.current) setLoading(false);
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
      await removePack(
        instance.id,
        kind === "resource" ? "resourcepack" : "shader",
        removeTarget.filename,
      );
      toast.success(`Removed “${removeTarget.filename}”`);
      setRemoveTarget(null);
      // Refresh in the background; a list error is shown by the table itself.
      void refresh();
    } catch (err: unknown) {
      toast.error(`Could not remove ${removeTarget.filename}`, {
        description: String(err),
      });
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

  const showTable =
    !showSkeleton &&
    error === null &&
    packs !== null &&
    packs.length > 0 &&
    filteredPacks.length > 0;

  let footerText = `Loading ${pluralLabel}`;
  if (!loading && !showSkeleton) {
    if (error !== null) {
      footerText = `${kind === "resource" ? "Resource packs" : "Shaders"} not loaded`;
    } else if (packs === null) {
      footerText = `Loading ${pluralLabel}`;
    } else if (packs.length === 0) {
      footerText = `0 ${pluralLabel}`;
    } else if (filteredPacks.length === 0) {
      footerText = `0 of ${packs.length} ${pluralLabel}`;
    } else {
      footerText = `Showing 1 to ${filteredPacks.length} of ${packs.length} ${pluralLabel}`;
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <h2 className="shrink-0 text-title font-medium text-foreground">Packs</h2>

      <div className="shrink-0">
        <SegmentedControl<PackKind>
          value={kind}
          ariaLabel="Pack type"
          onValueChange={(next) => {
            navigate(
              `/instances/${encodeURIComponent(instance.id)}/${
                next === "resource" ? "resource-packs" : "shader-packs"
              }`,
            );
          }}
          options={[
            { value: "resource", label: "Resource packs" },
            { value: "shader", label: "Shaders" },
          ]}
        />
      </div>

      <div className="flex h-10 shrink-0 flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={pluralLabel}
          disabled={packs !== null && packs.length === 0}
          className="min-w-48 flex-1"
        />
        <Button
          type="button"
          variant="secondary"
          className="px-3"
          onClick={() => void handleOpenFolder()}
        >
          <FolderOpen strokeWidth={1.75} aria-hidden />
          Open folder
        </Button>
        <Button asChild>
          <Link to={browseHref}>
            <Plus strokeWidth={1.75} aria-hidden />
            {kind === "resource" ? "Add packs" : "Add shaders"}
          </Link>
        </Button>
      </div>

      <DataTableFrame className="packs-frame min-h-0 flex-1">
        {showSkeleton ? (
          <PackTableSkeleton />
        ) : loading && packs === null && error === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : error !== null ? (
          <ErrorState
            message={`Couldn't read the ${folder} folder. The list may be out of date.`}
            details={error}
            onRetry={() => void refresh(true)}
            className="flex-1 border-0"
          />
        ) : packs === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : packs.length === 0 ? (
          <EmptyState
            title={`No ${label}s installed`}
            description={`Install ${pluralLabel} from Modrinth to add them to this instance.`}
            action={{
              label: kind === "resource" ? "Add packs" : "Add shaders",
              onClick: () => navigate(browseHref),
              icon: <Plus strokeWidth={1.75} aria-hidden />,
            }}
            className="flex-1"
          />
        ) : filteredPacks.length === 0 ? (
          <EmptyState
            title={`No ${pluralLabel} match “${query.trim()}”`}
            description="Nothing in this instance matches your search."
            action={{
              label: "Clear search",
              onClick: () => setQuery(""),
              variant: "secondary",
            }}
            className="flex-1"
          />
        ) : showTable ? (
          <>
            <DataTableHead className="packs-grid">
              <span aria-hidden />
              <span className="truncate">
                {kind === "resource" ? "Resource pack" : "Shader pack"}
              </span>
              <span aria-hidden />
            </DataTableHead>
            <PackListTable
              packs={filteredPacks}
              kind={kind}
              busyFile={busyFile}
              onToggle={(pack) => void handleToggle(pack)}
              onRemove={(pack) => setRemoveTarget(pack)}
            />
          </>
        ) : null}
      </DataTableFrame>

      <p
        role="status"
        aria-live="polite"
        className="shrink-0 text-meta text-muted-foreground"
      >
        {footerText}
      </p>

      <AlertDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {label} “{removeTarget?.filename}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Its file or folder will be deleted from this instance. You can install it again
              from {kind === "resource" ? "Add packs" : "Add shaders"}.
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
                  <LoaderCircle
                    className="animate-spin"
                    strokeWidth={1.75}
                    aria-hidden
                  />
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
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <span className="sr-only">Loading installed packs</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className={`dt-row ${PACK_TABLE_COLUMNS}`}
          aria-hidden
        >
          <div className="flex items-center">
            <div className="skeleton h-5 w-9 rounded-full" />
          </div>
          <div className="flex min-w-0 items-center gap-3">
            <div className="skeleton size-9 shrink-0 rounded-md" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="skeleton h-3.5 w-32 max-w-full rounded" />
              <div className="skeleton h-2.5 w-48 max-w-full rounded" />
            </div>
          </div>
          <div className="flex justify-end">
            <div className="skeleton size-10 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
