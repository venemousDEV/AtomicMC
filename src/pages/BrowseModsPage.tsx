// Full-page Modrinth browser for one instance. Replaces the old browse
// dialog: the search box and the type/category/loader/game-version filters
// are pre-filled from the instance, and each result installs with one click
// (required dependencies are resolved by the backend).

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Blocks,
  Check,
  Download,
  LoaderCircle,
  Search,
} from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { cn } from "cn";
import { toast } from "sonner";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getInstance, type Instance } from "@/lib/instances";
import { LOADERS, loaderLabel, type Loader } from "@/lib/loaders";
import {
  CATEGORIES,
  PROJECT_TYPES,
  installMod,
  listInstalledMods,
  projectTypeLabel,
  searchMods,
  type SearchHit,
} from "@/lib/mods";

/** Short download counts: 251754158 → "251.8M". */
function formatDownloads(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return `${count}`;
}

/** Label for a loader filter value that may be "" or a loader name. */
function filterLoaderLabel(loader: string): string {
  if (loader === "") return "any loader";
  return (LOADERS as readonly string[]).includes(loader)
    ? loaderLabel(loader as Loader)
    : loader;
}

/** The type pills use the singular form the design uses. */
function projectTypePillLabel(type: string): string {
  if (type === "resourcepack") return "Resource pack";
  if (type === "shader") return "Shader pack";
  return "Mod";
}

/** The page title for the project type that is currently selected. */
function browseTitle(type: string): string {
  if (type === "resourcepack") return "Browse resource packs";
  if (type === "shader") return "Browse shader packs";
  return "Browse mods";
}

/** Search over Modrinth with the instance filters and one-click installs. */
export default function BrowseModsPage() {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // The Resource packs / Shader packs tabs link here with the type preset.
  const presetType = searchParams.get("type");
  const initialType =
    presetType !== null && (PROJECT_TYPES as readonly string[]).includes(presetType)
      ? presetType
      : "mod";

  const [instance, setInstance] = useState<Instance | null>(null);
  const [loadingInstance, setLoadingInstance] = useState(true);
  const [instanceError, setInstanceError] = useState<string | null>(null);

  // Filters start from the instance so the results fit it.
  const [query, setQuery] = useState("");
  const [projectType, setProjectType] = useState(initialType);
  // Loaders only apply to mods, so packs start without one.
  const [loader, setLoader] = useState(initialType === "mod" ? "fabric" : "");
  const [gameVersion, setGameVersion] = useState("");
  const [category, setCategory] = useState("");

  const [results, setResults] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  /** The project currently being installed (spinner on its button). */
  const [installing, setInstalling] = useState<string | null>(null);
  /** Names already in the instance; matched to search result titles. */
  const [installedNames, setInstalledNames] = useState<Set<string>>(new Set());
  /** Project ids installed during this visit, so the row flips to Installed. */
  const [installedIds, setInstalledIds] = useState<Set<string>>(new Set());
  /** Identifies the newest search so slower old responses are ignored. */
  const searchRequest = useRef(0);
  /** Bumped to force a search when only the game version changed. */
  const [searchNonce, setSearchNonce] = useState(0);
  /** The version used by the last request; avoids a duplicate search on blur. */
  const lastSearchedVersion = useRef("");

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
      try {
        const response = await searchMods({
          query: query.trim() === "" ? null : query.trim(),
          projectType: projectType === "" ? null : projectType,
          loader: projectType === "mod" && loader !== "" ? loader : null,
          gameVersion: version === "" ? null : version,
          category: category === "" ? null : category,
        });
        if (requestId === searchRequest.current) setResults(response.hits);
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
  // query does not create one Modrinth request per keystroke; Enter in the
  // search box searches immediately. The game version only applies on Enter
  // or blur, so typing a version number does not search on every digit.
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

  /** Picks a result type; loaders only apply to mods, so packs clear it. */
  function selectProjectType(type: string) {
    setProjectType(type);
    if (type === "mod") {
      // Back to mods: use the loader the instance was created with.
      setLoader(instance !== null && instance.loader !== "none" ? instance.loader : "fabric");
    } else {
      setLoader("");
    }
  }

  /** Restores the instance defaults and an empty query. */
  function clearFilters() {
    if (instance === null) return;
    setQuery("");
    setCategory("");
    setGameVersion(instance.mcVersion);
    // The type comes back to the one this page was opened with.
    selectProjectType(initialType);
    // The other filters may already be at their defaults, so ask the effect
    // above to run once more with the restored game version.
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

  // The back arrow returns to the tab the user came from: the Mods tab, or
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

  // Instance loading and failure keep the back arrow and title so the user is
  // never stuck on a blank page.
  if (loadingInstance || instanceError !== null) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-background">
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-6 pt-4 pb-3">
          <Button asChild variant="ghost" size="icon-sm">
            <Link to={backHref} aria-label={backLabel} title={backLabel}>
              <ArrowLeft strokeWidth={1.75} />
            </Link>
          </Button>
          <h1 className="text-[18px] font-bold leading-6 tracking-normal text-foreground">
            {browseTitle(projectType)}
          </h1>
        </header>

        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          {loadingInstance ? (
            <LoadingSkeleton variant="rows" count={6} className="w-full max-w-3xl" />
          ) : (
            <ErrorState
              message={`This instance could not be loaded. ${instanceError ?? ""}`}
              onRetry={() => void load()}
              secondaryAction={{
                label: backLabel,
                onClick: () => navigate(backHref),
              }}
              className="w-full max-w-lg"
            />
          )}
        </div>
      </div>
    );
  }

  const typeText = projectTypeLabel(projectType).toLowerCase();
  const versionText = gameVersion.trim() === "" ? "any version" : gameVersion.trim();
  // Loaders are only meaningful for mods, so leave them out for packs.
  const loaderText = projectType === "mod" ? ` with ${filterLoaderLabel(loader)}` : "";
  const noResultsText =
    query.trim() === ""
      ? `No ${typeText} matched these filters for ${versionText}${loaderText}. Clear a filter and try again.`
      : `No ${typeText} matched “${query.trim()}” for ${versionText}${loaderText}. Check the spelling or clear the filters.`;

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="flex shrink-0 flex-col gap-3 border-b border-border px-6 pt-4 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button asChild variant="ghost" size="icon-sm">
              <Link to={backHref} aria-label={backLabel} title={backLabel}>
                <ArrowLeft strokeWidth={1.75} />
              </Link>
            </Button>
            <h1 className="truncate text-[18px] font-bold leading-6 tracking-normal text-foreground">
              {browseTitle(projectType)}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Source switch: only Modrinth exists for now. */}
            <div
              role="group"
              aria-label="Mod source"
              className="inline-flex items-center gap-0.5 rounded-md border border-control-border bg-surface-container p-0.5"
            >
              <button
                type="button"
                aria-pressed="true"
                className="rounded-sm bg-primary px-3 py-1 text-[12px] font-bold leading-4 text-primary-foreground shadow-sm"
              >
                Modrinth
              </button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="rounded-sm">
                    <button
                      type="button"
                      disabled
                      className="cursor-not-allowed px-3 py-1 text-[12px] font-bold leading-4 text-muted-foreground opacity-50"
                    >
                      CurseForge
                    </button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>Coming soon</TooltipContent>
              </Tooltip>
            </div>

            <div className="relative w-64 max-w-full">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void runSearch(gameVersion.trim());
                }}
                placeholder="Search mods, authors..."
                aria-label="Search mods"
                className="pl-8"
              />
            </div>
          </div>
        </div>

        {/* Filter row: type pills plus category, loader and game version. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[12px] font-bold tracking-[0.2px] text-muted-foreground uppercase">
              Type
            </span>
            {PROJECT_TYPES.map((type) => {
              const selected = projectType === type;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => selectProjectType(type)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold leading-4 transition-state",
                    selected
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "border border-border bg-surface-container text-muted-foreground hover:bg-surface-container-high hover:text-foreground",
                  )}
                >
                  {selected && <Check className="size-3" aria-hidden />}
                  {projectTypePillLabel(type)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={category === "" ? "all" : category}
              onValueChange={(value) => setCategory(value === "all" ? "" : value)}
            >
              <SelectTrigger size="sm" className="w-[150px]" aria-label="Category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {CATEGORIES.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={loader === "" ? "any" : loader}
              onValueChange={(value) => setLoader(value === "any" ? "" : value)}
              // Loaders only apply to mods; packs ignore the filter.
              disabled={projectType !== "mod"}
            >
              <SelectTrigger
                size="sm"
                className="w-[130px]"
                aria-label={projectType === "mod" ? "Loader" : "Loader (not used by packs)"}
                title={projectType === "mod" ? undefined : "Loaders only apply to mods"}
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

            <Input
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
              placeholder="Game version"
              aria-label="Minecraft version"
              className="h-8 w-[110px] tabular-nums"
            />
          </div>
        </div>
      </header>

      {/* Framed results table. */}
      <div className="flex min-h-0 flex-1 flex-col p-6">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border bg-surface-container">
          <div className="grid grid-cols-[40px_minmax(0,1fr)_96px_128px] items-center border-b border-outline-variant bg-surface-variant/70 px-4 py-2 text-[12px] font-bold tracking-[0.2px] text-muted-foreground uppercase">
            <span />
            <span>Project</span>
            <span>Downloads</span>
            <span className="pr-1 text-right">Action</span>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            {searchError !== null ? (
              <ErrorState
                message={`The search could not be completed. ${searchError}`}
                onRetry={() => void runSearch(gameVersion.trim())}
                className="m-4 flex-1 border-0"
              />
            ) : results === null ? (
              <ResultsSkeleton />
            ) : results.length === 0 ? (
              <EmptyState
                title="No results found"
                description={noResultsText}
                action={{ label: "Clear filters", onClick: clearFilters }}
                className="m-4 flex-1 border-0"
              />
            ) : (
              <div
                className="min-h-0 flex-1 overflow-y-auto"
                role="list"
                aria-label="Modrinth search results"
              >
                {results.map((hit) => {
                  const isInstalled =
                    installedIds.has(hit.project_id) ||
                    installedNames.has(hit.title.toLowerCase());
                  const isInstalling = installing === hit.project_id;
                  return (
                    <div
                      key={hit.project_id}
                      role="listitem"
                      className="grid grid-cols-[40px_minmax(0,1fr)_96px_128px] items-center border-b border-outline-variant px-4 py-3 transition-state last:border-b-0 hover:bg-surface-container-high/40"
                    >
                      {hit.icon_url !== null ? (
                        <img
                          src={hit.icon_url}
                          alt=""
                          loading="lazy"
                          className="size-8 rounded-md border border-border object-cover"
                        />
                      ) : (
                        <div className="flex size-8 items-center justify-center rounded-md border border-border bg-surface-variant text-link">
                          <Blocks className="size-4" aria-hidden />
                        </div>
                      )}

                      <div className="min-w-0 pr-4">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[13px] font-bold leading-[18px] text-foreground">
                            {hit.title}
                          </span>
                          <span className="max-w-[45%] shrink-0 truncate text-[12px] leading-4 text-muted-foreground">
                            by {hit.author ?? "unknown author"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[12px] leading-4 text-muted-foreground">
                          {hit.description}
                        </p>
                      </div>

                      <span className="flex items-center gap-1 text-[12px] leading-4 text-muted-foreground tabular-nums">
                        <Download className="size-3" aria-hidden />
                        {formatDownloads(hit.downloads)}
                      </span>

                      <div className="flex justify-end">
                        {isInstalled ? (
                          <span
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface-variant px-3 text-[12px] font-bold leading-4 text-link"
                            aria-label={`${hit.title} is already installed`}
                          >
                            <Check className="size-3.5" aria-hidden />
                            Installed
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => void handleInstall(hit)}
                            disabled={installing !== null}
                            aria-label={
                              isInstalling ? `Installing ${hit.title}` : `Install ${hit.title}`
                            }
                          >
                            {isInstalling ? (
                              <LoaderCircle className="animate-spin" />
                            ) : (
                              <Download />
                            )}
                            {isInstalling ? "Installing..." : "Install"}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Announces search progress for screen readers without a live block. */}
        <span className="sr-only" aria-live="polite">
          {searching ? "Searching Modrinth" : results === null ? "" : `${results.length} results`}
        </span>
      </div>
    </div>
  );
}

/** Skeleton rows shaped like the result table, shown while a search runs. */
function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="divide-y divide-outline-variant">
      <span className="sr-only">Searching Modrinth</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="grid grid-cols-[40px_minmax(0,1fr)_96px_128px] items-center px-4 py-3"
        >
          <div className="skeleton size-8 animate-pulse rounded-md bg-surface-variant" />
          <div className="flex min-w-0 flex-col gap-1.5 pr-4">
            <div className="skeleton h-3.5 w-36 max-w-full animate-pulse rounded bg-surface-variant" />
            <div className="skeleton h-2.5 w-72 max-w-full animate-pulse rounded bg-surface-variant" />
          </div>
          <div className="skeleton h-3 w-12 animate-pulse rounded bg-surface-variant" />
          <div className="skeleton ml-auto h-7 w-20 animate-pulse rounded-md bg-surface-variant" />
        </div>
      ))}
    </div>
  );
}
