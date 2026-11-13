// Loader picker: a select for the mod loader (None/Fabric/Quilt) plus, when
// one is chosen, a select for its version. The version list is fetched from
// the loader's meta API for the instance's Minecraft version and shows a
// loading / error state while doing so. Shared by the create and settings
// dialogs.

import { useEffect, useState } from "react";

import { Label } from "@/components/ui/label";
import {
  listLoaderVersions,
  LOADERS,
  loaderLabel,
  type Loader,
} from "@/lib/loaders";

interface LoaderPickerProps {
  /** The currently chosen loader. */
  loader: Loader;
  /** The currently chosen loader version ("" = none yet). */
  loaderVersion: string;
  /** The Minecraft version the loader must support. */
  mcVersion: string;
  /** Called when the user picks another loader. */
  onLoaderChange: (loader: Loader) => void;
  /** Called when the user picks another loader version. */
  onVersionChange: (version: string) => void;
}

/** Tailwind classes shared by both selects (no shadcn select component). */
const selectClass =
  "border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50";

/** The mod loader + version pickers, as two labelled selects. */
export function LoaderPicker({
  loader,
  loaderVersion,
  mcVersion,
  onLoaderChange,
  onVersionChange,
}: LoaderPickerProps) {
  const [versions, setVersions] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reload the version list whenever the loader or the Minecraft version
  // changes (vanilla needs no list at all; no Minecraft version chosen yet
  // means there is nothing to ask the meta API for).
  useEffect(() => {
    if (loader === "none" || mcVersion.trim() === "") {
      setVersions(null);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    listLoaderVersions(loader, mcVersion)
      .then((list) => {
        if (!cancelled) setVersions(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loader, mcVersion]);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="loader-select">Mod loader</Label>
      <select
        id="loader-select"
        className={selectClass}
        value={loader}
        onChange={(event) => {
          onLoaderChange(event.target.value as Loader);
          onVersionChange("");
        }}
      >
        {LOADERS.map((name) => (
          <option key={name} value={name}>
            {loaderLabel(name)}
          </option>
        ))}
      </select>

      {loader !== "none" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="loader-version-select">
            {loaderLabel(loader)} version
          </Label>
          <select
            id="loader-version-select"
            className={selectClass}
            value={loaderVersion}
            disabled={loading || error !== null || versions === null}
            onChange={(event) => onVersionChange(event.target.value)}
          >
            <option value="">
              {loading
                ? "Loading versions…"
                : error !== null
                  ? "Could not load versions"
                  : versions !== null && versions.length === 0
                    ? `No ${loaderLabel(loader)} version for ${mcVersion}`
                    : "Choose a version…"}
            </option>
            {versions?.map((version) => (
              <option key={version} value={version}>
                {version}
              </option>
            ))}
          </select>
          {error !== null && (
            <p className="text-destructive text-xs">
              Loading failed: {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
