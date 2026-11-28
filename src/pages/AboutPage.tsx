// About page: shows launcher info from the Rust backend via `get_app_info`.

import { useEffect, useState } from "react";
import { Download, LoaderCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getAppInfo, type AppInfo } from "@/lib/app-info";
import {
  checkForUpdate,
  downloadAndInstallUpdate,
  onUpdateProgress,
  type UpdateInfo,
} from "@/lib/updater";
import { useI18n } from "@/i18n";

/**
 * Shows the app name, version and launcher root folder from the backend.
 * Handles the three states every async action needs (AGENTS.md): loading,
 * error and success.
 */
export default function AboutPage() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();

  useEffect(() => {
    let cancelled = false;

    getAppInfo()
      .then((value) => {
        if (!cancelled) setInfo(value);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(String(err));
      });

    // React may unmount the page before the promise resolves; ignore that
    // result so we don't set state on a dead component.
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <h1 className="mb-6 text-xl font-semibold">{t("about.title")}</h1>

      {error ? (
        <p className="text-destructive text-sm">
          {t("about.couldNotLoad")}: {error}
        </p>
      ) : !info ? (
        <p className="text-muted-foreground text-sm">{t("about.loading")}</p>
      ) : (
        <>
          <dl className="max-w-md divide-y rounded-lg border">
            <Row label={t("about.appName")} value={info.appName} />
            <Row label={t("about.appVersion")} value={info.appVersion} />
            <Row label={t("about.rootDir")} value={info.rootDir} />
          </dl>
          <UpdatesSection />
        </>
      )}
    </div>
  );
}

/** One "label — value" line in the info list. */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium break-all">{value}</dd>
    </div>
  );
}

/** The states the update UI can be in. */
type UpdateStatus =
  | "idle" // nothing checked yet
  | "checking" // feed request in flight
  | "upToDate" // feed answered: no update
  | "available" // update found, waiting for the user to download it
  | "downloading" // download + install running
  | "restarting"; // install finished; the launcher restarts itself

/**
 * Manual update check + install. Errors show inline with a retry (the feed
 * or the signature may be misconfigured — see README.md).
 */
function UpdatesSection() {
  const { t } = useI18n();
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Received bytes while downloading, for the progress bar.
  const [received, setReceived] = useState(0);
  const [total, setTotal] = useState<number | null>(null);

  /** Checks the feed once. */
  async function handleCheck() {
    if (status === "checking" || status === "downloading") return;
    setStatus("checking");
    setError(null);
    setUpdate(null);
    try {
      const found = await checkForUpdate();
      setUpdate(found);
      setStatus(found === null ? "upToDate" : "available");
    } catch (err: unknown) {
      setError(String(err));
      setStatus("idle");
    }
  }

  /** Downloads, verifies and installs the found update, then restarts. */
  async function handleInstall() {
    if (update === null || status === "downloading") return;
    setStatus("downloading");
    setReceived(0);
    setTotal(null);
    // Progress arrives as "update-progress" events from the backend.
    let unlisten: (() => void) | undefined;
    try {
      unlisten = await onUpdateProgress((progress) => {
        setReceived((previous) => previous + progress.chunk);
        if (progress.total !== null) setTotal(progress.total);
      });
      // The backend restarts the launcher when this succeeds, so this line
      // normally never runs; if it does, show the result as an error.
      await downloadAndInstallUpdate();
      setStatus("restarting");
    } catch (err: unknown) {
      setError(String(err));
      setStatus(update === null ? "idle" : "available");
    } finally {
      unlisten?.();
    }
  }

  return (
    <section className="mt-6 flex max-w-md flex-col gap-3 rounded-lg border p-4">
      <h2 className="text-sm font-medium">{t("about.updates.title")}</h2>

      {status === "idle" && (
        <p className="text-muted-foreground text-sm">
          <Button variant="outline" size="sm" onClick={() => void handleCheck()}>
            <RefreshCw />
            {t("about.updates.check")}
          </Button>
        </p>
      )}
      {status === "checking" && (
        <p className="flex items-center gap-2 text-muted-foreground text-sm">
          <LoaderCircle className="size-4 animate-spin" />
          {t("about.updates.checking")}
        </p>
      )}
      {status === "upToDate" && (
        <p className="text-muted-foreground text-sm">
          {t("about.updates.upToDate", { version: update?.currentVersion ?? "" })}
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void handleCheck()}>
            <RefreshCw />
            {t("about.updates.check")}
          </Button>
        </p>
      )}
      {status === "available" && update !== null && (
        <div className="flex flex-col gap-2 text-sm">
          <p>{t("about.updates.available", { version: update.version })}</p>
          {update.notes !== "" && (
            <p className="text-muted-foreground text-xs whitespace-pre-wrap">{update.notes}</p>
          )}
          <Button size="sm" className="w-fit" onClick={() => void handleInstall()}>
            <Download />
            {t("about.updates.download")}
          </Button>
          <Button variant="outline" size="sm" className="w-fit" onClick={() => void handleCheck()}>
            <RefreshCw />
            {t("about.updates.check")}
          </Button>
        </div>
      )}
      {status === "downloading" && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">{t("about.updates.downloading")}</p>
          {/* Simple progress bar; width is unknown until the server reports a total. */}
          <div className="h-2 w-full overflow-hidden rounded bg-muted">
            <div
              // The fill grows with scaleX, never with the width.
              className="progress-fill h-full w-full bg-primary"
              style={{
                transform: `scaleX(${
                  total !== null && total > 0
                    ? Math.min(1, received / total).toFixed(3)
                    : "0.1"
                })`,
              }}
            />
          </div>
          {total !== null && (
            <p className="text-muted-foreground text-xs">
              {(received / 1024 / 1024).toFixed(1)} / {(total / 1024 / 1024).toFixed(1)} MB
            </p>
          )}
        </div>
      )}
      {status === "restarting" && (
        <p className="text-muted-foreground text-sm">{t("about.updates.restarting")}</p>
      )}

      {error !== null && (
        <p className="text-destructive text-xs">
          {t("about.updates.failed")}: {error}
        </p>
      )}
    </section>
  );
}
