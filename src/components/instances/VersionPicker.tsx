// Version picker for the new-instance page. It loads the Mojang manifest,
// filters releases/snapshots/old versions, searches live and highlights the
// latest release.

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Check, LoaderCircle, RotateCw, Search } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VirtualList } from "@/components/ui/virtual-list";
import { listVersions, type McVersion } from "@/lib/versions";

/** The three version groups shown as toggle chips above the list. */
const FILTERS = [
  { key: "release", label: "Release", matches: (version: McVersion) => version.versionType === "release" },
  { key: "snapshot", label: "Snapshot", matches: (version: McVersion) => version.versionType === "snapshot" },
  { key: "old", label: "Old versions", matches: (version: McVersion) => version.versionType.startsWith("old_") },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

/** One year label ("2024") parsed from the release date, for the list rows. */
function releaseYear(version: McVersion): string | null {
  const date = new Date(version.releaseTime);
  return Number.isNaN(date.getTime()) ? null : String(date.getFullYear());
}

/** Short type label shown at the end of each version row. */
function versionTypeLabel(version: McVersion): string {
  if (version.versionType.startsWith("old_")) return "Old version";
  if (version.versionType === "release") return "Release";
  if (version.versionType === "snapshot") return "Snapshot";
  return version.versionType;
}

interface VersionPickerProps {
  /** Currently selected version id (or none). */
  selected: string | null;
  /** Called when the user clicks a version in the list. */
  onSelect: (id: string) => void;
}

/** Lets the user pick a Minecraft version from the Mojang manifest. */
export function VersionPicker({ selected, onSelect }: VersionPickerProps) {
  const [versions, setVersions] = useState<McVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("release");

  // Refs keep the initial auto-selection from reloading the manifest when the
  // parent updates the selected value.
  const selectedRef = useRef(selected);
  const onSelectRef = useRef(onSelect);
  selectedRef.current = selected;
  onSelectRef.current = onSelect;

  /** Loads the manifest and selects its latest release on first load. */
  const load = useCallback(
    async (cancelled: { value: boolean }, forceRefresh = false) => {
      setError(null);
      try {
        const result = await listVersions(forceRefresh);
        if (cancelled.value) return;
        setVersions(result);

        if (selectedRef.current === null) {
          const latest = result.find((version) => version.versionType === "release");
          if (latest !== undefined) {
            selectedRef.current = latest.id;
            onSelectRef.current(latest.id);
          }
        }
      } catch (err: unknown) {
        if (!cancelled.value) setError(String(err));
      }
    },
    [],
  );

  useEffect(() => {
    const cancelled = { value: false };
    void load(cancelled);
    // React may unmount the picker before the promise resolves; ignore that.
    return () => {
      cancelled.value = true;
    };
  }, [load]);

  // Filtering a deferred query keeps typing responsive with the full Mojang
  // manifest in memory. The result list itself is virtualized below.
  const deferredQuery = useDeferredValue(query);
  const visible = useMemo(() => {
    const search = deferredQuery.trim().toLowerCase();
    const activeFilter = FILTERS.find((candidate) => candidate.key === filter);
    return (versions ?? []).filter(
      (version) =>
        (search === "" || version.id.toLowerCase().includes(search)) &&
        (activeFilter?.matches(version) ?? false),
    );
  }, [deferredQuery, filter, versions]);

  const latestReleaseId = useMemo(
    () => versions?.find((version) => version.versionType === "release")?.id,
    [versions],
  );

  if (error !== null) {
    return (
      <div className="rounded-md border border-dashed p-4 text-center">
        <p className="text-[12px] leading-4 text-destructive-text">
          Could not load Minecraft versions. {error}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => void load({ value: false }, true)}
        >
          <RotateCw />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        aria-label="Minecraft version type"
        className="flex w-fit items-center gap-0.5 rounded-md border border-control-border bg-surface-container p-0.5"
      >
        {FILTERS.map((candidate) => {
          const active = candidate.key === filter;
          return (
            <button
              key={candidate.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(candidate.key)}
              className={cn(
                "min-h-8 rounded-sm px-2.5 py-1 text-[12px] font-bold leading-4",
                "transition-state focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-selected text-selected-foreground"
                  : "text-muted-foreground hover:bg-surface-container-high hover:text-foreground",
              )}
            >
              {candidate.label}
            </button>
          );
        })}
      </div>

      <div className="relative w-full">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          aria-label="Search Minecraft versions"
          placeholder="Search version (e.g. 1.21.4)…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="pl-9"
        />
      </div>

      <div className="rounded-md border border-border bg-surface-container p-2">
        {versions === null ? (
          <div className="flex h-44 items-center justify-center gap-2 text-[12px] text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            Loading versions…
          </div>
        ) : visible.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-[12px] text-muted-foreground">
            No versions match
          </div>
        ) : (
          <VirtualList
            items={visible}
            getItemKey={(version) => version.id}
            estimateSize={() => 36}
            className="h-44 rounded-md border bg-background"
            ariaLabel="Minecraft versions"
          >
            {(version) => {
              const isSelected = version.id === selected;
              const isLatest = version.id === latestReleaseId;
              const year = releaseYear(version);
              return (
                <button
                  type="button"
                  onClick={() => onSelect(version.id)}
                  aria-pressed={isSelected}
                  className={cn(
                    "relative flex h-9 w-full items-center justify-between gap-3 px-3 text-left text-[12px] transition-state",
                    isSelected
                      ? "bg-selected text-selected-foreground"
                      : isLatest
                        ? "bg-selected/40 text-foreground hover:bg-selected/60"
                        : "text-foreground hover:bg-surface-container-high",
                  )}
                >
                  {isSelected && (
                    <span
                      aria-hidden
                      className="absolute top-1 bottom-1 left-0 w-[3px] rounded-[2px] bg-indicator"
                    />
                  )}
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-bold tabular-nums">{version.id}</span>
                    {isLatest && (
                      <span className="shrink-0 rounded-full bg-selected px-1.5 py-0.5 text-[10px] font-bold text-selected-foreground">
                        Latest
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {versionTypeLabel(version)}
                      {year ? ` · ${year}` : ""}
                    </span>
                    {isSelected && (
                      <Check
                        className="size-3.5 text-selected-foreground"
                        strokeWidth={2}
                        aria-hidden
                      />
                    )}
                  </span>
                </button>
              );
            }}
          </VirtualList>
        )}
      </div>

      {selected !== null && (
        <p className="text-[12px] leading-4 text-muted-foreground">
          Selected version: <span className="font-bold text-foreground tabular-nums">{selected}</span>
        </p>
      )}
    </div>
  );
}
