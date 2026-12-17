// Version picker for the new-instance page. It loads the Mojang manifest,
// filters releases/snapshots/old versions, searches live, virtualizes the
// list and highlights both the selected version and the latest release.

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Check } from "lucide-react";
import { cn } from "cn";

import { ErrorState } from "@/components/ErrorState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { VirtualList } from "@/components/ui/virtual-list";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { listVersions, type McVersion } from "@/lib/versions";

/** The three version groups shown as a segmented switch above the list. */
const FILTERS = [
  {
    key: "release",
    label: "Release",
    matches: (version: McVersion) => version.versionType === "release",
  },
  {
    key: "snapshot",
    label: "Snapshot",
    matches: (version: McVersion) => version.versionType === "snapshot",
  },
  {
    key: "old",
    label: "Old versions",
    matches: (version: McVersion) => version.versionType.startsWith("old_"),
  },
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
  /** Called when the user picks a version in the list. */
  onSelect: (id: string) => void;
  /**
   * Called when the latest release is picked automatically on first load.
   * Falls back to `onSelect` when omitted.
   */
  onAutoSelect?: (id: string) => void;
}

/** Lets the user pick a Minecraft version from the Mojang manifest. */
export function VersionPicker({
  selected,
  onSelect,
  onAutoSelect,
}: VersionPickerProps) {
  const [versions, setVersions] = useState<McVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("release");

  // Refs keep the initial auto-selection from reloading the manifest when the
  // parent updates the selected value.
  const selectedRef = useRef(selected);
  const onSelectRef = useRef(onSelect);
  const onAutoSelectRef = useRef(onAutoSelect);
  selectedRef.current = selected;
  onSelectRef.current = onSelect;
  onAutoSelectRef.current = onAutoSelect;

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
            if (onAutoSelectRef.current !== undefined) {
              onAutoSelectRef.current(latest.id);
            } else {
              onSelectRef.current(latest.id);
            }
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

  const loading = versions === null && error === null;
  const showSkeleton = useDelayedLoading(loading);

  if (error !== null) {
    return (
      <ErrorState
        message="Couldn't load the Minecraft version list."
        details={error}
        onRetry={() => void load({ value: false }, true)}
        retryLabel="Retry"
        className="py-6"
      />
    );
  }

  const trimmedQuery = deferredQuery.trim();
  const activeFilterLabel =
    FILTERS.find((candidate) => candidate.key === filter)?.label ?? "Minecraft";
  const noMatchText =
    trimmedQuery === ""
      ? `No ${activeFilterLabel.toLowerCase()} versions available`
      : `No versions match “${trimmedQuery}”`;

  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl<FilterKey>
        value={filter}
        onValueChange={setFilter}
        ariaLabel="Minecraft version type"
        className="self-start"
        options={FILTERS.map((candidate) => ({
          value: candidate.key,
          label: candidate.label,
        }))}
      />

      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="version number"
        disabled={versions === null}
      />

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {versions === null ? (
          showSkeleton ? (
            <VersionListSkeleton />
          ) : (
            <div aria-busy="true" className="h-56" />
          )
        ) : visible.length === 0 ? (
          <div className="flex h-56 flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-secondary text-muted-foreground">{noMatchText}</p>
            {trimmedQuery !== "" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setQuery("")}
              >
                Clear search
              </Button>
            ) : filter !== "release" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setFilter("release")}
              >
                Show releases
              </Button>
            ) : null}
          </div>
        ) : (
          <VirtualList
            items={visible}
            getItemKey={(version) => version.id}
            estimateSize={() => 40}
            className="h-56"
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
                    "flex h-10 w-full items-center justify-between gap-3 px-3 text-left text-secondary transition-state",
                    isSelected
                      ? "bg-muted font-medium text-foreground"
                      : "text-foreground hover:bg-muted",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate tabular-nums">{version.id}</span>
                    {isLatest && (
                      <Badge variant="outline" className="shrink-0">
                        Latest
                      </Badge>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-meta text-muted-foreground">
                    <span>
                      {versionTypeLabel(version)}
                      {year ? ` · ${year}` : ""}
                    </span>
                    {isSelected && (
                      <Check
                        className="size-4 text-primary"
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

      <p
        role="status"
        aria-live="polite"
        className="text-meta text-muted-foreground"
      >
        {versions === null ? (
          "Loading versions…"
        ) : selected !== null ? (
          <>
            Selected version:{" "}
            <span className="font-medium text-foreground tabular-nums">
              {selected}
            </span>
          </>
        ) : (
          "Choose a version from the list."
        )}
      </p>
    </div>
  );
}

/** Skeleton rows shaped like the version list while the manifest loads. */
function VersionListSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="h-56">
      <span className="sr-only">Loading versions</span>
      {Array.from({ length: 5 }).map((_, index) => (
        <div
          key={index}
          aria-hidden
          className="flex h-10 items-center justify-between gap-4 border-t border-border px-3 first:border-t-0"
        >
          <div className="skeleton h-3.5 w-24 max-w-full rounded" />
          <div className="skeleton h-3 w-20 rounded" />
        </div>
      ))}
    </div>
  );
}
