// Settings → Data: shows where the launcher keeps its files and opens that
// folder in Windows Explorer.

import { useCallback, useEffect, useState } from "react";
import { FolderOpen, LoaderCircle, RotateCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { getAppInfo, openLauncherFolder } from "@/lib/app-info";

/** Data section of the Settings page. */
export function DataSettings() {
  const { t } = useI18n();
  const [rootDir, setRootDir] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  /** Reads the launcher's root folder from the backend. */
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const info = await getAppInfo();
      setRootDir(info.rootDir);
    } catch (err: unknown) {
      setLoadError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Opens the folder; failures are shown as a toast. */
  async function handleOpen() {
    if (opening) return;
    setOpening(true);
    try {
      await openLauncherFolder();
    } catch (err: unknown) {
      toast.error(t("settings.data.couldNotOpen"), { description: String(err) });
    } finally {
      setOpening(false);
    }
  }

  return (
    <section aria-labelledby="settings-data-title" className="flex flex-col gap-5">
      <div>
        <h1
          id="settings-data-title"
          className="text-[32px] font-bold leading-10 tracking-[-0.2px] text-foreground"
        >
          {t("settings.data.title")}
        </h1>
        <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
          {t("settings.data.description")}
        </p>
      </div>

      <div className="max-w-2xl rounded-md border border-border bg-surface-variant p-5">
        <p className="text-[13px] font-bold leading-[18px] text-foreground">
          {t("settings.data.folder")}
        </p>

        {loading && (
          <div className="mt-2 flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-[12px] text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            {t("about.loading")}
          </div>
        )}

        {!loading && (loadError !== null || rootDir === null) && (
          <div className="mt-2 rounded-md border border-border bg-background px-3 py-2">
            <p className="text-[12px] text-destructive-text">
              {t("settings.data.couldNotLoad")}: {loadError}
            </p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
              <RotateCw />
              {t("common.retry")}
            </Button>
          </div>
        )}

        {!loading && rootDir !== null && (
          <div className="mt-2 flex items-center gap-2">
            <div className="min-w-0 flex-1 select-all truncate rounded-md border border-border bg-background px-3 py-2 font-mono text-[12px] text-foreground">
              {rootDir}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleOpen()}
              disabled={opening}
              className="shrink-0"
            >
              <FolderOpen />
              {t("settings.data.openFolder")}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
