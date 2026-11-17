// Version picker used inside the "Create instance" dialog: a search box,
// filter toggles (Releases / Snapshots / Old versions) and a scrollable list
// straight from the Mojang manifest via `list_versions`.

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { LoaderCircle, RotateCw } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VirtualList } from "@/components/ui/virtual-list";
import { listVersions, type McVersion } from "@/lib/versions";

/** The three filter groups shown as toggle buttons above the list. */
const FILTERS = [
  { key: "release", label: "Releases", matches: (v: McVersion) => v.versionType === "release" },
  { key: "snapshot", label: "Snapshots", matches: (v: McVersion) => v.versionType === "snapshot" },
  { key: "old", label: "Old", matches: (v: McVersion) => v.versionType.startsWith("old_") },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

/** One year label ("2024") parsed from the release date, for the list rows. */
function releaseYear(version: McVersion): string | null {
  const date = new Date(version.releaseTime);
  return Number.isNaN(date.getTime()) ? null : String(date.getFullYear());
}

interface VersionPickerProps {
  /** Currently selected version id (or none). */
  selected: string | null;
  /** Called when the user clicks a version in the list. */
  onSelect: (id: string) => void;
}

/**
 * Lets the user pick a Minecraft version. Loads the manifest once, keeps the
 * three filters as toggle buttons (releases on by default, like Prism) and
 * filters the list live while the user types in the search box.
 */
export function VersionPicker({ selected, onSelect }: VersionPickerProps) {
  const [versions, setVersions] = useState<McVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [enabled, setEnabled] = useState<Record<FilterKey, boolean>>({
    release: true,
    snapshot: false,
    old: false,
  });

  // Load the manifest once when the picker first appears.
  const load = useCallback(
    async (cancelled: { value: boolean }, forceRefresh = false) => {
      setError(null);
      try {
        const result = await listVersions(forceRefresh);
        if (!cancelled.value) setVersions(result);
      } catch (err: unknown) {
        if (!cancelled.value) setError(String(err));
      }
    },
    [],
  );

  useEffect(() => {
    const cancelled = { value: false };
    load(cancelled);
    // React may unmount the picker before the promise resolves; ignore that.
    return () => {
      cancelled.value = true;
    };
  }, [load]);

  // Filtering a deferred query keeps typing responsive even with the full
  // Mojang manifest in memory. The result list itself is virtualized below.
  const deferredQuery = useDeferredValue(query);
  const visible = useMemo(() => {
    const search = deferredQuery.trim().toLowerCase();
    const filterEnabled = FILTERS.some((filter) => enabled[filter.key]);
    return (versions ?? []).filter(
      (version) =>
        (search === "" || version.id.toLowerCase().includes(search)) &&
        (filterEnabled
          ? FILTERS.some((filter) => enabled[filter.key] && filter.matches(version))
          : true),
    );
  }, [deferredQuery, enabled, versions]);

  if (error) {
    return (
      <div className="rounded-md border border-dashed p-4 text-center">
        <p className="text-destructive text-sm">Could not load versions: {error}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => {
            void load({ value: false }, true);
          }}
        >
          <RotateCw />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Search plus the three filter toggles, one line each. */}
      <Input
        placeholder="Search versions…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Button
            key={filter.key}
            type="button"
            size="sm"
            variant={enabled[filter.key] ? "secondary" : "outline"}
            aria-pressed={enabled[filter.key]}
            onClick={() =>
              setEnabled((current) => ({ ...current, [filter.key]: !current[filter.key] }))
            }
          >
            {filter.label}
          </Button>
        ))}
      </div>

      {versions === null ? (
        <div className="flex h-40 items-center justify-center gap-2 text-muted-foreground text-sm">
          <LoaderCircle className="size-4 animate-spin" />
          Loading versions…
        </div>
      ) : visible.length === 0 ? (
        <div className="h-40 text-muted-foreground text-sm flex items-center justify-center">
          No versions match
        </div>
      ) : (
        <VirtualList
          items={visible}
          getItemKey={(version) => version.id}
          estimateSize={() => 32}
          className="h-40 rounded-md border"
          ariaLabel="Minecraft versions"
        >
          {(version) => {
            const isSelected = version.id === selected;
            const year = releaseYear(version);
            return (
              <button
                type="button"
                onClick={() => onSelect(version.id)}
                className={cn(
                  "flex h-8 w-full items-center justify-between px-3 text-left text-sm hover:bg-accent/60",
                  isSelected && "bg-accent text-accent-foreground",
                )}
              >
                <span className="truncate font-medium">{version.id}</span>
                <span className="ml-2 shrink-0 text-muted-foreground text-xs">
                  {version.versionType}
                  {year ? ` · ${year}` : ""}
                </span>
              </button>
            );
          }}
        </VirtualList>
      )}

      {selected && (
        <p className="text-muted-foreground text-xs">
          Selected version: <span className="text-foreground font-medium">{selected}</span>
        </p>
      )}
    </div>
  );
}
