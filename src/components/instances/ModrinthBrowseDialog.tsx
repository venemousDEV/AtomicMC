// The Modrinth browse dialog: search box, filters (project type, loader,
// Minecraft version, category) and one-click install buttons. The loader
// and game version are pre-filled from the instance, so "install" picks the
// newest version matching the instance. Required dependencies are resolved
// by the backend automatically.

import { useCallback, useEffect, useRef, useState } from "react";
import { Blocks, Check, Download, LoaderCircle, Search } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VirtualList } from "@/components/ui/virtual-list";
import type { Instance } from "@/lib/instances";
import { LOADERS, loaderLabel, type Loader } from "@/lib/loaders";
import {
  CATEGORIES,
  PROJECT_TYPES,
  installMod,
  projectTypeLabel,
  searchMods,
  type InstalledMod,
  type SearchHit,
} from "@/lib/mods";

interface ModrinthBrowseDialogProps {
  /** The instance mods are installed into (defaults for the filters). */
  instance: Instance;
  /** What is already installed in the instance (name matching, see below). */
  installed: InstalledMod[];
  /** Whether the dialog is open. */
  open: boolean;
  /** Parent clears `open` here when the dialog should close. */
  onClose: () => void;
  /** Called after a successful install so the mod list can refresh. */
  onInstalled: () => void;
}

/** Tailwind classes for the filter selects (no shadcn select component). */
const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";

/** Short download counts: 251754158 → "251.8M". */
function formatDownloads(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return `${count}`;
}

/** Label for a loader filter value that may be "" or any select text. */
function filterLoaderLabel(loader: string): string {
  if (loader === "") return "any loader";
  return (LOADERS as readonly string[]).includes(loader)
    ? loaderLabel(loader as Loader)
    : loader;
}

/** Search over Modrinth with filters and per-result install buttons. */
export function ModrinthBrowseDialog({
  instance,
  installed,
  open,
  onClose,
  onInstalled,
}: ModrinthBrowseDialogProps) {
  const [query, setQuery] = useState("");
  // Filters start from the instance so the results fit it.
  const [projectType, setProjectType] = useState("mod");
  const [loader, setLoader] = useState(instance.loader === "none" ? "fabric" : instance.loader);
  const [gameVersion, setGameVersion] = useState(instance.mcVersion);
  const [category, setCategory] = useState("");

  const [results, setResults] = useState<SearchHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The project currently being installed (spinner on its button). */
  const [installing, setInstalling] = useState<string | null>(null);
  /** Identifies the newest search so slower old responses are ignored. */
  const searchRequest = useRef(0);

  // Installed mods are matched by name: the jar metadata name we show in the
  // Mods list is what the search result titles use (e.g. "Sodium"). Not
  // bullet-proof for differently-named jars, but honest for the common case.
  const installedNames = new Set(installed.map((mod) => mod.name.toLowerCase()));

  /** Runs one search with the current filters and Minecraft version. */
  const runSearch = useCallback(async (version: string) => {
    const requestId = ++searchRequest.current;
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      const response = await searchMods({
        query: query.trim() === "" ? null : query.trim(),
        projectType: projectType === "" ? null : projectType,
        loader: loader === "" ? null : loader,
        gameVersion: version === "" ? null : version,
        category: category === "" ? null : category,
      });
      if (requestId === searchRequest.current) setResults(response.hits);
    } catch (err: unknown) {
      if (requestId !== searchRequest.current) return;
      setError(String(err));
      setResults(null);
    } finally {
      if (requestId === searchRequest.current) setLoading(false);
    }
  }, [query, projectType, loader, category]);

  // Search when the dialog opens or a dropdown filter changes. Text fields
  // are intentionally excluded: their values apply through Search / Enter, so
  // typing does not create one Modrinth request per keystroke.
  useEffect(() => {
    if (!open) return;
    void runSearch(gameVersion.trim());
    // Ignore a response if this effect is replaced or the dialog closes.
    return () => {
      searchRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectType, loader, category]);

  /** Closes the dialog and ignores any search that is still running. */
  function handleClose() {
    searchRequest.current += 1;
    setLoading(false);
    setResults(null);
    setError(null);
    onClose();
  }

  /** Installs a search result (newest matching version + dependencies). */
  async function handleInstall(hit: SearchHit) {
    setInstalling(hit.project_id);
    try {
      const files = await installMod(instance.id, hit.project_id);
      const extra = files.length - 1;
      toast.success(`Installed “${hit.title}”`, {
        description: extra > 0 ? `${files[0]} plus ${extra} required dependenc${extra === 1 ? "y" : "ies"}` : files[0],
      });
      onInstalled();
    } catch (err: unknown) {
      toast.error(`Could not install ${hit.title}`, { description: String(err) });
    } finally {
      setInstalling(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(stillOpen) => {
        if (!stillOpen) handleClose();
      }}
    >
      {/* `grid-cols-1` matters: DialogContent is a CSS grid whose implicit
          auto column is sized to the widest content (long result rows), so
          without it the rows overflow past the dialog box. One minmax(0,1fr)
          column keeps children inside the dialog so text can truncate. */}
      <DialogContent className="grid-cols-1 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Browse Modrinth</DialogTitle>
          <DialogDescription>
            For “{instance.name}” — {filterLoaderLabel(loader)} ·{" "}
            {gameVersion.trim() === "" ? "no version" : gameVersion}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex items-end gap-2">
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="modrinth-search">Search</Label>
              <Input
                id="modrinth-search"
                value={query}
                placeholder="Search Modrinth…"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void runSearch(gameVersion.trim());
                }}
              />
            </div>
            <Button
              variant="outline"
              onClick={() => void runSearch(gameVersion.trim())}
              disabled={loading}
            >
              {loading ? <LoaderCircle className="animate-spin" /> : <Search />}
              Search
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="modrinth-type">Type</Label>
              <select
                id="modrinth-type"
                className={selectClass}
                value={projectType}
                onChange={(event) => setProjectType(event.target.value)}
              >
                {PROJECT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {projectTypeLabel(type)}
                  </option>
                ))}
                <option value="">Any type</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="modrinth-category">Category</Label>
              <select
                id="modrinth-category"
                className={selectClass}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">Any category</option>
                {CATEGORIES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="modrinth-loader">Loader</Label>
              <select
                id="modrinth-loader"
                className={selectClass}
                value={loader}
                onChange={(event) => setLoader(event.target.value)}
              >
                <option value="">Any loader</option>
                {LOADERS.map((name) => (
                  <option key={name} value={name}>
                    {loaderLabel(name)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="modrinth-game-version">Minecraft version</Label>
              <Input
                id="modrinth-game-version"
                value={gameVersion}
                onChange={(event) => setGameVersion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void runSearch(gameVersion.trim());
                }}
                placeholder="1.21.4"
              />
            </div>
          </div>

          {error !== null && (
            <p className="text-destructive rounded-md border border-destructive/40 p-3 text-sm">
              The search failed: {error}
            </p>
          )}

          {results !== null && !loading && results.length === 0 && error === null && (
            <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
              Nothing matched. Try another search or fewer filters.
            </p>
          )}

          {loading && results === null && (
            <div className="flex items-center justify-center gap-2 p-6 text-muted-foreground text-sm">
              <LoaderCircle className="animate-spin" />
              Searching Modrinth…
            </div>
          )}

          {results !== null && results.length > 0 && (
            <VirtualList
              items={results}
              getItemKey={(hit) => hit.project_id}
              estimateSize={() => 64}
              className="max-h-80 rounded-md border"
              rowClassName="border-b border-border/50"
              measure
              ariaLabel="Modrinth search results"
            >
              {(hit) => {
                const isInstalled = installedNames.has(hit.title.toLowerCase());
                return (
                  <div className="flex items-center gap-3 p-2.5">
                    {hit.icon_url !== null ? (
                      <img
                        src={hit.icon_url}
                        alt=""
                        className="size-10 rounded-md object-cover"
                      />
                    ) : (
                      <div className="text-muted-foreground flex size-10 items-center justify-center rounded-md bg-muted">
                        <Blocks className="size-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {hit.title}
                        <span className="text-muted-foreground font-normal">
                          {" "}
                          · {hit.author ?? "unknown author"} · {formatDownloads(hit.downloads)}{" "}
                          downloads
                        </span>
                      </p>
                      <p className="text-muted-foreground truncate text-xs">{hit.description}</p>
                    </div>
                    <Button
                      size="sm"
                      variant={isInstalled ? "secondary" : "default"}
                      onClick={() => void handleInstall(hit)}
                      disabled={installing !== null || isInstalled}
                      aria-label={
                        isInstalled ? `${hit.title} is already installed` : `Install ${hit.title}`
                      }
                    >
                      {installing === hit.project_id ? (
                        <LoaderCircle className="animate-spin" />
                      ) : isInstalled ? (
                        <Check />
                      ) : (
                        <Download />
                      )}
                      {isInstalled ? "Installed" : "Install"}
                    </Button>
                  </div>
                );
              }}
            </VirtualList>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
