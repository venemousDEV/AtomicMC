// Full-page Modrinth browser for one instance. The type switch, search box
// and card/list filters are pre-filled from the instance, and each result
// installs with one click (required dependencies are resolved by the backend).

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Download,
  ListFilter,
  X,
} from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "@/components/ui/toaster";
import type { UnlistenFn } from "@tauri-apps/api/event";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import Counter from "@/components/reactbits/Counter";
import DecryptedText from "@/components/reactbits/DecryptedText";
import PillNav from "@/components/reactbits/PillNav";
import StatusMark from "@/components/reactbits/StatusMark";
import { Button } from "@/components/ui/button";
import {
  DataTableFrame,
  DataTableHead,
  DataTableRow,
} from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchField } from "@/components/ui/search-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VirtualList } from "@/components/ui/virtual-list";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { onInstallProgress, stageFraction } from "@/lib/install";
import { getInstance, type Instance } from "@/lib/instances";
import { LOADERS, loaderLabel, type Loader } from "@/lib/loaders";
import {
  CATEGORIES,
  installMod,
  listInstalledMods,
  searchMods,
  type SearchHit,
} from "@/lib/mods";

/** Content types the browser can show (all are supported by the backend). */
const ADD_CONTENT_TYPES = ["mod", "resourcepack", "shader", "datapack"] as const;
type BrowseType = (typeof ADD_CONTENT_TYPES)[number];

const TYPE_LABELS: Record<BrowseType, string> = {
  mod: "Mods",
  resourcepack: "Resource packs",
  shader: "Shader packs",
  datapack: "Datapacks",
};

/** Whether a query-string value is one of the content types. */
function isBrowseType(value: string | null): value is BrowseType {
  return value !== null && (ADD_CONTENT_TYPES as readonly string[]).includes(value);
}

/**
 * Render target for PillNav tabs: buttons, not links. The tab selection lives
 * in page state, so `href` is only the value PillNav uses to match the active
 * item and must not end up on the DOM (the app uses hash routing).
 */
function PillTab({
  className,
  href: _href,
  ...rest
}: { className?: string; href?: string } & Record<string, unknown>) {
  return <button type="button" className={className} {...rest} />;
}

/** Label for a loader filter value that may be "" or a loader name. */
function filterLoaderLabel(loader: string): string {
  if (loader === "") return "any loader";
  return (LOADERS as readonly string[]).includes(loader)
    ? loaderLabel(loader as Loader)
    : loader;
}

/** Capitalizes a category id for the chip label. */
function formatCategoryLabel(category: string): string {
  return category === "" ? category : category.charAt(0).toUpperCase() + category.slice(1);
}

/** Breadcrumb back to Instances and the instance tab this page was opened from. */
function BrowseBreadcrumb({
  instanceName,
  backHref,
}: {
  instanceName?: string;
  backHref?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-secondary text-muted-foreground">
        <li className="min-w-0">
          <Link
            to="/"
            className="inline-flex h-10 items-center rounded-sm px-1 transition-state hover:text-foreground"
          >
            Instances
          </Link>
        </li>
        <li aria-hidden>
          <ChevronRight className="size-4 shrink-0" strokeWidth={1.75} />
        </li>
        {instanceName !== undefined && backHref !== undefined && (
          <>
            <li className="min-w-0">
              <Link
                to={backHref}
                className="inline-flex h-10 max-w-full min-w-0 items-center rounded-sm px-1 transition-state hover:text-foreground"
              >
                <span className="truncate">{instanceName}</span>
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight className="size-4 shrink-0" strokeWidth={1.75} />
            </li>
          </>
        )}
        <li aria-current="page" className="inline-flex h-10 items-center px-1 text-foreground">
          Add content
        </li>
      </ol>
    </nav>
  );
}

/** Real Modrinth icon with a letter tile as the fallback. */
function ProjectIcon({ url, title }: { url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (url !== null && url !== "" && !failed) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="size-10 shrink-0 rounded-lg border border-border bg-muted object-cover"
      />
    );
  }
  const letter = title.trim().charAt(0).toLocaleUpperCase() || "?";
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-title font-medium text-muted-foreground"
    >
      {letter}
    </span>
  );
}

/** Search over Modrinth with the instance filters and one-click installs. */
export default function BrowseModsPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // The Resource packs / Shader packs tabs link here with the type preset.
  const presetType = searchParams.get("type");
  const initialType: BrowseType = isBrowseType(presetType) ? presetType : "mod";
  // Crash Doctor links here with a project name to search for.
  const initialQuery = searchParams.get("q") ?? "";

  const [instance, setInstance] = useState<Instance | null>(null);
  const [loadingInstance, setLoadingInstance] = useState(true);
  const [instanceError, setInstanceError] = useState<string | null>(null);

  // Filters start from the instance so the results fit it.
  const [query, setQuery] = useState(initialQuery);
  const [projectType, setProjectType] = useState<BrowseType>(initialType);
  // Loaders only apply to mods, so packs start without one.
  const [loader, setLoader] = useState(initialType === "mod" ? "fabric" : "");
  const [gameVersion, setGameVersion] = useState("");
  const [category, setCategory] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [results, setResults] = useState<SearchHit[] | null>(null);
  const [totalHits, setTotalHits] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  /** The project currently being installed (progress on its row button). */
  const [installing, setInstalling] = useState<string | null>(null);
  /** Latest fraction (0..1) of the running one-click install, from its events. */
  const [installProgress, setInstallProgress] = useState<number | null>(null);
  /** Names already in the instance; matched to search result titles. */
  const [installedNames, setInstalledNames] = useState<Set<string>>(new Set());
  /** Project ids installed during this visit, so the row flips to Installed. */
  const [installedIds, setInstalledIds] = useState<Set<string>>(new Set());
  /** Identifies the newest search so slower old responses are ignored. */
  const searchRequest = useRef(0);
  /** Bumped to force a search when only the game version changed. */
  const [searchNonce, setSearchNonce] = useState(0);
  /** The version used by the last request; avoids a duplicate search on focus loss. */
  const lastSearchedVersion = useRef("");
  /** Stagger only the first batch of results. */
  const [staggerFirstLoad, setStaggerFirstLoad] = useState(true);

  const showSkeleton = useDelayedLoading(searching);
  const showInitialSkeleton = useDelayedLoading(loadingInstance);

  /** Loads the instance (for the filter defaults) and its installed mods. */
  const load = useCallback(async () => {
    setLoadingInstance(true);
    setInstanceError(null);
    try {
      const loaded = await getInstance(id);
      setInstance(loaded);
      // Packs have no loader, so the preset keeps the loader empty.
      if (initialType === "mod") {
        setLoader(loaded.loader === "none" ? "fabric" : loaded.loader);
      }
      setGameVersion(loaded.mcVersion);

      // Installed names only drive the "Installed" badge, so a failed read
      // should not stop the user from browsing.
      try {
        const installed = await listInstalledMods(id);
        setInstalledNames(new Set(installed.map((mod) => mod.name.toLowerCase())));
      } catch {
        setInstalledNames(new Set());
      }
    } catch (err: unknown) {
      setInstance(null);
      setInstanceError(String(err));
    } finally {
      setLoadingInstance(false);
    }
  }, [id, initialType]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Runs one search with the current filters and Minecraft version. */
  const runSearch = useCallback(
    async (version: string) => {
      const requestId = ++searchRequest.current;
      lastSearchedVersion.current = version;
      setSearching(true);
      setSearchError(null);
      setResults(null);
      setTotalHits(0);
      try {
        const response = await searchMods({
          query: query.trim() === "" ? null : query.trim(),
          projectType,
          loader: projectType === "mod" && loader !== "" ? loader : null,
          gameVersion: version === "" ? null : version,
          category: category === "" ? null : category,
        });
        if (requestId === searchRequest.current) {
          setResults(response.hits);
          setTotalHits(response.total_hits);
        }
      } catch (err: unknown) {
        if (requestId !== searchRequest.current) return;
        setSearchError(String(err));
        setResults(null);
      } finally {
        if (requestId === searchRequest.current) setSearching(false);
      }
    },
    [query, projectType, loader, category],
  );

  // Search when the page opens or a filter changes. Typing is debounced so a
  // query does not create one Modrinth request per keystroke. The game version
  // only applies on Enter or when focus leaves the field, so typing a version
  // does not search on every digit.
  useEffect(() => {
    if (instance === null) return;
    const timer = window.setTimeout(() => {
      void runSearch(gameVersion.trim());
    }, 350);
    return () => {
      window.clearTimeout(timer);
      searchRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instance, query, projectType, loader, category, searchNonce, runSearch]);

  // While a one-click install runs, follow its "mods" progress events so the
  // row's StatusMark ring fills as files arrive.
  useEffect(() => {
    setInstallProgress(null);
    if (installing === null) return;
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    void onInstallProgress((progress) => {
      if (!disposed && progress.stage === "mods") {
        setInstallProgress(stageFraction(progress));
      }
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {
        // Progress is only decoration; the install still finishes without it.
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [installing]);

  // Stagger the rows that appear on the first successful search only.
  useEffect(() => {
    if (results === null) return;
    const timer = window.setTimeout(() => setStaggerFirstLoad(false), 450);
    return () => window.clearTimeout(timer);
  }, [results]);

  /** Picks a content type; loaders only apply to mods, so packs clear it. */
  function selectProjectType(type: BrowseType) {
    setProjectType(type);
    if (type === "mod") {
      // Back to mods: use the loader the instance was created with.
      setLoader(instance !== null && instance.loader !== "none" ? instance.loader : "fabric");
    } else {
      setLoader("");
    }
  }

  /** Clears the search text and every active filter chip. */
  function clearFilters() {
    setQuery("");
    setCategory("");
    setLoader("");
    setGameVersion("");
    // Ask the search effect to run again even if only the version changed.
    setSearchNonce((current) => current + 1);
  }

  /** Removes the version chip and runs the search again without it. */
  function clearGameVersion() {
    setGameVersion("");
    setSearchNonce((current) => current + 1);
  }

  /** Installs a search result (newest matching version + dependencies). */
  async function handleInstall(hit: SearchHit) {
    if (instance === null) return;
    setInstalling(hit.project_id);
    try {
      const files = await installMod(instance.id, hit.project_id);
      const extra = files.length - 1;
      toast.success(`Installed “${hit.title}”`, {
        description:
          extra > 0
            ? `${files[0]} plus ${extra} required dependenc${extra === 1 ? "y" : "ies"}`
            : files[0],
      });
      setInstalledIds((current) => new Set(current).add(hit.project_id));
      setInstalledNames((current) => new Set(current).add(hit.title.toLowerCase()));
    } catch (err: unknown) {
      toast.error(`Could not install ${hit.title}`, { description: String(err) });
    } finally {
      setInstalling(null);
    }
  }

  // The breadcrumb leads back to the tab the user came from: the Mods tab, or
  // the Resource packs / Shader packs tab when a type was preset.
  const backTab =
    initialType === "resourcepack"
      ? "resource-packs"
      : initialType === "shader"
        ? "shader-packs"
        : "mods";
  const backHref = `/instances/${encodeURIComponent(id)}/${backTab}`;
  const backLabel =
    backTab === "resource-packs"
      ? "Back to resource packs"
      : backTab === "shader-packs"
        ? "Back to shader packs"
        : "Back to mods";

  // Instance loading and failure keep the breadcrumb and title so the user is
  // never stuck on a blank page.
  if (loadingInstance || instanceError !== null || instance === null) {
    const loading = loadingInstance || (instanceError === null && instance === null);
    return (
      <div className="flex h-full min-h-0 flex-col gap-4">
        <header className="flex shrink-0 flex-col">
          <BrowseBreadcrumb />
          <h1 className="mt-1 text-page-title font-medium text-foreground">Add content</h1>
        </header>

        <DataTableFrame className="browse-frame min-h-0 flex-1">
          {loading ? (
            showInitialSkeleton ? (
              <BrowseTableSkeleton />
            ) : (
              <div aria-busy="true" className="min-h-48 flex-1" />
            )
          ) : (
            <ErrorState
              message="This instance could not be loaded."
              details={instanceError ?? undefined}
              onRetry={() => void load()}
              secondaryAction={{
                label: backLabel,
                onClick: () => navigate(backHref),
              }}
              className="flex-1 border-0"
            />
          )}
        </DataTableFrame>
      </div>
    );
  }

  const typeText = TYPE_LABELS[projectType].toLowerCase();
  const versionText = gameVersion.trim() === "" ? "any version" : gameVersion.trim();
  // Loaders are only meaningful for mods, so leave them out for packs.
  const loaderText = projectType === "mod" ? ` with ${filterLoaderLabel(loader)}` : "";
  const trimmedQuery = query.trim();

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (projectType === "mod" && loader !== "") {
    activeChips.push({
      key: "loader",
      label: `Loader: ${filterLoaderLabel(loader)}`,
      onRemove: () => setLoader(""),
    });
  }
  if (gameVersion.trim() !== "") {
    activeChips.push({
      key: "version",
      label: `Version: ${gameVersion.trim()}`,
      onRemove: clearGameVersion,
    });
  }
  if (category !== "") {
    activeChips.push({
      key: "category",
      label: `Category: ${formatCategoryLabel(category)}`,
      onRemove: () => setCategory(""),
    });
  }

  const emptyTitle =
    trimmedQuery === ""
      ? `No ${typeText} match these filters`
      : `No ${typeText} match “${trimmedQuery}”`;
  const emptyDescription =
    trimmedQuery === ""
      ? `Nothing matched ${versionText}${loaderText}. Clear a filter and try again.`
      : `Nothing matched “${trimmedQuery}” for ${versionText}${loaderText}. Try another search or clear the filters.`;

  let footerText = "Searching Modrinth";
  if (showSkeleton || searching) {
    footerText = "Searching Modrinth";
  } else if (searchError !== null) {
    footerText = "Search not completed";
  } else if (results === null) {
    footerText = "Starting search";
  } else if (results.length === 0) {
    footerText = "0 results";
  } else {
    footerText = `Showing 1 to ${results.length} of ${Math.max(totalHits, results.length)} results`;
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <header className="flex shrink-0 flex-col">
        <BrowseBreadcrumb instanceName={instance.name} backHref={backHref} />

        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-page-title font-medium text-foreground">Add content</h1>
          {/* React Bits PillNav: the top-level content tab group. */}
          <PillNav
            ariaLabel="Content type"
            className="min-w-0"
            items={ADD_CONTENT_TYPES.map((type) => ({
              label: TYPE_LABELS[type],
              href: type,
            }))}
            activeHref={projectType}
            linkComponent={PillTab}
            onItemClick={(_item, index) => {
              const type = ADD_CONTENT_TYPES[index];
              if (type !== undefined) selectProjectType(type);
            }}
            layout="joined"
            size="sm"
            surface="solid"
            itemStyle="plain"
            hoverEffect="fill"
            indicator="pill"
            intro={false}
            barColor="var(--card)"
            textColor="var(--muted-foreground)"
            highlightColor="var(--primary)"
            highlightTextColor="var(--primary-foreground)"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={`${typeText} by name or author`}
            className="min-w-0 flex-1"
          />
          <Button
            type="button"
            variant="secondary"
            className="px-3"
            aria-expanded={filtersOpen}
            aria-controls="browse-filters-panel"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <ListFilter strokeWidth={1.75} aria-hidden />
            Filters
          </Button>
        </div>

        {/* Filters expand with the grid-rows technique; the panel stays inert
            while collapsed so its controls cannot be tabbed into. */}
        <div
          className="browse-filters-wrap collapse-grid"
          data-collapsed={!filtersOpen}
        >
          <div className="collapse-inner">
            <div
              id="browse-filters-panel"
              aria-hidden={!filtersOpen || undefined}
              inert={!filtersOpen || undefined}
              className="browse-filter-panel mt-3"
            >
              <div className="browse-filter-grid">
                <div className="flex min-w-0 flex-col gap-2">
                  <Label htmlFor="browse-filter-loader">Loader</Label>
                  <Select
                    value={loader === "" ? "any" : loader}
                    onValueChange={(value) => setLoader(value === "any" ? "" : value)}
                    // Loaders only apply to mods; packs ignore the filter.
                    disabled={projectType !== "mod"}
                  >
                    <SelectTrigger
                      id="browse-filter-loader"
                      aria-label={
                        projectType === "mod" ? "Loader" : "Loader (not used by packs)"
                      }
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Any loader</SelectItem>
                      {LOADERS.map((name) => (
                        <SelectItem key={name} value={name}>
                          {loaderLabel(name)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                  <Label htmlFor="browse-filter-version">Minecraft version</Label>
                  <Input
                    id="browse-filter-version"
                    value={gameVersion}
                    onChange={(event) => setGameVersion(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void runSearch(gameVersion.trim());
                    }}
                    onBlur={() => {
                      // Only search when the typed version actually changed.
                      if (gameVersion.trim() !== lastSearchedVersion.current) {
                        void runSearch(gameVersion.trim());
                      }
                    }}
                    placeholder="Any version"
                    className="tabular-nums"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                  <Label htmlFor="browse-filter-category">Category</Label>
                  <Select
                    value={category === "" ? "all" : category}
                    onValueChange={(value) => setCategory(value === "all" ? "" : value)}
                  >
                    <SelectTrigger
                      id="browse-filter-category"
                      aria-label="Category"
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All categories</SelectItem>
                      {CATEGORIES.map((name) => (
                        <SelectItem key={name} value={name}>
                          {formatCategoryLabel(name)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>
        </div>

        {activeChips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Active filters">
            {activeChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex h-10 items-center gap-1 rounded-md bg-muted pr-0 pl-3 text-secondary text-foreground"
              >
                {chip.label}
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remove ${chip.label} filter`}
                  className="inline-flex size-10 items-center justify-center rounded-md text-muted-foreground transition-state hover:text-foreground"
                >
                  <X className="size-4" strokeWidth={1.75} aria-hidden />
                </button>
              </span>
            ))}
          </div>
        )}
      </header>

      {/* Framed results table. */}
      <DataTableFrame className="browse-frame min-h-0 flex-1">
        {showSkeleton ? (
          <BrowseTableSkeleton />
        ) : searchError !== null ? (
          <ErrorState
            message="The Modrinth search didn't finish."
            details={searchError}
            onRetry={() => void runSearch(gameVersion.trim())}
            retryLabel="Try again"
            className="flex-1 border-0"
          />
        ) : results === null ? (
          <div aria-busy="true" className="min-h-48 flex-1" />
        ) : results.length === 0 ? (
          <EmptyState
            title={emptyTitle}
            description={emptyDescription}
            action={{
              label: "Clear all filters",
              onClick: clearFilters,
            }}
            className="flex-1"
          />
        ) : (
          <>
            <DataTableHead className="browse-grid">
              <span aria-hidden />
              <span className="truncate">Project</span>
              <span className="browse-col-downloads truncate">Downloads</span>
              <span className="truncate text-right">Action</span>
            </DataTableHead>

            <VirtualList
              items={results}
              getItemKey={(hit) => hit.project_id}
              estimateSize={() => 64}
              className="min-h-0 flex-1"
              ariaLabel="Modrinth search results"
            >
              {(hit, index) => {
                const isInstalled =
                  installedIds.has(hit.project_id) ||
                  installedNames.has(hit.title.toLowerCase());
                const isInstalling = installing === hit.project_id;
                return (
                  <DataTableRow
                    className="browse-grid dt-row-grid"
                    enterIndex={staggerFirstLoad ? Math.min(index, 7) : undefined}
                  >
                    <ProjectIcon url={hit.icon_url} title={hit.title} />

                    <div className="min-w-0">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="min-w-0 shrink truncate text-body font-medium text-foreground">
                          {hit.title}
                        </span>
                        <span className="browse-author min-w-0 shrink text-meta text-muted-foreground">
                          by {hit.author ?? "unknown author"}
                        </span>
                      </div>
                      <p className="dt-secondary truncate text-meta text-muted-foreground">
                        {hit.description}
                      </p>
                    </div>

                    <span className="browse-col-downloads flex items-center gap-1.5 text-secondary text-muted-foreground tabular-nums">
                      <Download className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                      {/* React Bits Counter: the download total rolls to its value. */}
                      <Counter
                        value={hit.downloads}
                        format={{ notation: "compact", maximumFractionDigits: 1 }}
                        duration={0.4}
                        bounce={0}
                        fontSize="inherit"
                        fontWeight="inherit"
                        textColor="inherit"
                        intro={false}
                      />
                    </span>

                    <div className="flex justify-end">
                      {isInstalled ? (
                        <span className="inline-flex h-10 items-center rounded-md border border-border bg-muted px-3 text-secondary">
                          {/* React Bits StatusMark: the settled install state. */}
                          <StatusMark
                            status="done"
                            strike={false}
                            size={16}
                            fontSize={13}
                            color="var(--muted-foreground)"
                            doneColor="var(--primary)"
                            label="Installed"
                          />
                        </span>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="tonal"
                          onClick={() => void handleInstall(hit)}
                          disabled={installing !== null}
                          aria-label={
                            isInstalling ? `Installing ${hit.title}` : `Install ${hit.title}`
                          }
                        >
                          {isInstalling ? (
                            <>
                              {/* React Bits StatusMark: fills as the mod files arrive. */}
                              <StatusMark
                                status="running"
                                progress={installProgress ?? undefined}
                                strike={false}
                                size={16}
                                color="currentColor"
                                doneColor="currentColor"
                              />
                              Installing…
                            </>
                          ) : (
                            <>
                              <Download strokeWidth={1.75} aria-hidden />
                              Install
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </DataTableRow>
                );
              }}
            </VirtualList>
          </>
        )}
      </DataTableFrame>

      {/* Polite status line under the results table. */}
      <p
        role="status"
        aria-live="polite"
        className="shrink-0 text-meta text-muted-foreground"
      >
        {searching ? (
          /* React Bits DecryptedText: the search-in-progress status. */
          <DecryptedText
            text="Searching Modrinth…"
            animateOn="view"
            effect="scramble"
            speed={40}
            maxIterations={8}
            characters="ABCDEFGHJKLMNPQRSTUVWXYZ0123456789"
          />
        ) : (
          footerText
        )}
      </p>
    </div>
  );
}

/** Skeleton rows shaped like the result table, shown while loading. */
function BrowseTableSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="browse-skeleton min-h-0 flex-1 overflow-hidden"
    >
      <span className="sr-only">Loading Modrinth results</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="dt-row browse-grid dt-row-grid" aria-hidden>
          <div className="skeleton size-10 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-col gap-2">
            <div className="skeleton h-3.5 w-40 max-w-full rounded" />
            <div className="skeleton h-2.5 w-64 max-w-full rounded" />
          </div>
          <div className="browse-col-downloads skeleton h-3 w-12 rounded" />
          <div className="skeleton ml-auto h-10 w-24 max-w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}
