// Loader picker: a select for the mod loader (None/Fabric/Quilt) plus, when
// one is chosen, a select for its version. The list comes from the loader's
// meta API for the selected Minecraft version.

import { useEffect, useState } from "react";
import { CircleAlert, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listLoaderVersions,
  LOADERS,
  loaderLabel,
  type Loader,
} from "@/lib/loaders";

/** Placeholder value used because Radix reserves an empty string. */
const NO_VERSION = "__no_version__";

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
  /** Message shown under the version field when it is not filled in yet. */
  versionError?: string;
  /** Called when the loader-version select loses focus. */
  onVersionBlur?: () => void;
  /** Shows the two fields side by side on the new-instance page. */
  layout?: "stacked" | "inline";
}

/** Mod loader and loader-version dropdowns. */
export function LoaderPicker({
  loader,
  loaderVersion,
  mcVersion,
  onLoaderChange,
  onVersionChange,
  versionError,
  onVersionBlur,
  layout = "stacked",
}: LoaderPickerProps) {
  const [versions, setVersions] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Reload whenever the loader, Minecraft version or Retry button changes.
  // Vanilla needs no list, and no Minecraft version means there is nothing to
  // ask the meta API for yet.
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
  }, [loader, mcVersion, reloadKey]);

  const versionPlaceholder =
    loading
      ? "Loading versions…"
      : error !== null
        ? "Could not load versions"
        : versions !== null && versions.length === 0
          ? `No ${loaderLabel(loader)} version for ${mcVersion}`
          : "Choose a version…";

  return (
    <div className={layout === "inline" ? "grid grid-cols-2 gap-4" : "flex flex-col gap-2"}>
      <div className="flex min-w-0 flex-col gap-2">
        <Label htmlFor="loader-select">Mod loader</Label>
        <Select
          value={loader}
          onValueChange={(value) => {
            onLoaderChange(value as Loader);
            onVersionChange("");
          }}
        >
          <SelectTrigger id="loader-select" aria-label="Mod loader">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LOADERS.map((name) => (
              <SelectItem key={name} value={name}>
                {loaderLabel(name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loader !== "none" && (
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="loader-version-select" className="gap-0.5">
            {loaderLabel(loader)} version
            <span aria-hidden className="text-danger">*</span>
            <span className="sr-only"> (required)</span>
          </Label>
          <Select
            value={loaderVersion || NO_VERSION}
            disabled={loading || error !== null || versions === null}
            onValueChange={(value) => onVersionChange(value === NO_VERSION ? "" : value)}
          >
            <SelectTrigger
              id="loader-version-select"
              aria-label={`${loaderLabel(loader)} version`}
              aria-required="true"
              aria-invalid={error !== null || versionError !== undefined}
              aria-describedby={
                versionError !== undefined ? "loader-version-error" : undefined
              }
              onBlur={onVersionBlur}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_VERSION}>{versionPlaceholder}</SelectItem>
              {versions?.map((version) => (
                <SelectItem key={version} value={version}>
                  {version}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {versionError !== undefined && (
            <p
              id="loader-version-error"
              role="alert"
              className="flex items-center gap-1.5 text-meta text-danger"
            >
              <CircleAlert className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
              {versionError}
            </p>
          )}
          {error !== null && (
            <div className="flex flex-col items-start gap-1">
              <p className="text-meta text-danger">
                Could not load loader versions. {error}
              </p>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => setReloadKey((current) => current + 1)}
              >
                <RotateCw strokeWidth={1.75} aria-hidden />
                Retry
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
