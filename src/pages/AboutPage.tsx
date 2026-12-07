// About page: logo, name, version and the manual update check.
//
// The identity card follows the "About" design; the update dialog handles the
// available, downloading and ready states. Updater logic itself stays in
// `lib/updater.ts` and the Rust commands; this page only drives it.

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  RotateCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import logoUrl from "@/assets/logo.svg";
import { UpdateDialog, type UpdateDialogPhase } from "@/components/about/UpdateDialog";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { getAppInfo, openLogsFolder, type AppInfo } from "@/lib/app-info";
import { APP_NAME } from "@/lib/constants";
import {
  checkForUpdate,
  downloadAndInstallUpdate,
  onUpdateProgress,
  restartApp,
  type UpdateInfo,
} from "@/lib/updater";

/** What the status line next to "Check for updates" shows. */
type CheckState =
  | "idle" // nothing checked yet
  | "checking" // feed request in flight
  | "upToDate" // feed answered: no update
  | "available" // update found, waiting for the user to install it
  | "downloading" // download + install running
  | "ready"; // installed; the launcher needs to restart

/**
 * Shows the launcher identity and the update check. The app info load has its
 * own loading, error and success states (AGENTS.md).
 */
export default function AboutPage() {
  const { t } = useI18n();

  const [info, setInfo] = useState<AppInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);

  // Update check state.
  const [checkState, setCheckState] = useState<CheckState>("idle");
  const [checkError, setCheckError] = useState<string | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [received, setReceived] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogPhase, setDialogPhase] = useState<UpdateDialogPhase>("available");

  /** Reads the app name, version and root folder from the backend. */
  const loadInfo = useCallback(async () => {
    setInfoLoading(true);
    setInfoError(null);
    try {
      setInfo(await getAppInfo());
    } catch (err: unknown) {
      setInfoError(String(err));
    } finally {
      setInfoLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  /** Checks the update feed once and opens the dialog when an update exists. */
  async function handleCheck() {
    if (checkState === "checking" || checkState === "downloading") return;
    setCheckState("checking");
    setCheckError(null);
    setInstallError(null);
    try {
      const found = await checkForUpdate();
      setUpdate(found);
      if (found === null) {
        setCheckState("upToDate");
      } else {
        setCheckState("available");
        setDialogPhase("available");
        setDialogOpen(true);
      }
    } catch (err: unknown) {
      setCheckError(String(err));
      setCheckState("idle");
    }
  }

  /** Downloads, verifies and installs the update, then waits for a restart. */
  async function handleInstall() {
    if (update === null || checkState === "downloading") return;
    setInstallError(null);
    setCheckState("downloading");
    setDialogPhase("downloading");
    setDialogOpen(true);
    setReceived(0);
    setTotal(null);

    // Progress arrives as "update-progress" events from the backend.
    let unlisten: (() => void) | undefined;
    try {
      unlisten = await onUpdateProgress((progress) => {
        setReceived((previous) => previous + progress.chunk);
        if (progress.total !== null) setTotal(progress.total);
      });
      // The backend normally restarts the launcher here and this never
      // resolves; if it does, show the ready-to-restart screen.
      await downloadAndInstallUpdate();
      setCheckState("ready");
      setDialogPhase("ready");
      setDialogOpen(true);
    } catch (err: unknown) {
      setInstallError(String(err));
      setCheckState("available");
      setDialogPhase("available");
      setDialogOpen(true);
    } finally {
      unlisten?.();
    }
  }

  /** Restarts the launcher to apply an installed update. */
  function handleRestart() {
    restartApp().catch((err: unknown) => {
      toast.error(t("about.updates.dialog.restartFailed"), {
        description: String(err),
      });
    });
  }

  /** Keeps the dialog open while the download cannot be cancelled. */
  function handleDialogOpenChange(open: boolean) {
    if (!open && checkState === "downloading") return;
    setDialogOpen(open);
  }

  /** Opens `<root>/logs` in Explorer; failures are shown as a toast. */
  async function handleOpenLogs() {
    try {
      await openLogsFolder();
    } catch (err: unknown) {
      toast.error(t("about.openLogsFailed"), { description: String(err) });
    }
  }

  /** The icon, text and color of the status line next to the check button. */
  function statusLine() {
    if (checkError !== null) {
      return (
        <>
          <AlertCircle className="size-4 shrink-0 text-destructive-text" aria-hidden />
          <span className="font-bold text-destructive-text">
            {t("about.updates.checkError")}
          </span>
        </>
      );
    }

    if (checkState === "checking") {
      return (
        <>
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
          <span>{t("about.updates.checking")}</span>
        </>
      );
    }

    if (checkState === "upToDate") {
      return (
        <>
          <CheckCircle2 className="size-4 shrink-0 text-accent-foreground" aria-hidden />
          <span className="font-bold text-accent-foreground">
            {t("about.updates.upToDate")}
          </span>
        </>
      );
    }

    if (checkState === "available" && update !== null) {
      return (
        <>
          <Sparkles className="size-4 shrink-0 text-accent-foreground" aria-hidden />
          <span className="font-bold text-foreground">
            {t("about.updates.available", { version: update.version })}
          </span>
        </>
      );
    }

    if (checkState === "downloading") {
      return (
        <>
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
          <span>{t("about.updates.downloading")}</span>
        </>
      );
    }

    if (checkState === "ready") {
      return (
        <>
          <CheckCircle2 className="size-4 shrink-0 text-accent-foreground" aria-hidden />
          <span className="font-bold text-accent-foreground">
            {t("about.updates.ready")}
          </span>
        </>
      );
    }

    return <span>{t("about.updates.notChecked")}</span>;
  }

  const busy = checkState === "checking" || checkState === "downloading";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      {infoError !== null ? (
        <section className="rounded-md border border-border bg-surface-variant p-6 text-center">
          <p className="text-[13px] leading-[18px] text-destructive-text">
            {t("about.couldNotLoad")}: {infoError}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void loadInfo()}
          >
            <RotateCw aria-hidden />
            {t("common.retry")}
          </Button>
        </section>
      ) : infoLoading || info === null ? (
        <section
          aria-busy="true"
          aria-live="polite"
          className="flex flex-col items-center rounded-md border border-border bg-surface-variant p-5"
        >
          <span className="sr-only">{t("about.loading")}</span>
          <div className="skeleton size-14 animate-pulse rounded-xl bg-surface-container" />
          <div className="skeleton mt-4 h-4 w-32 animate-pulse rounded-full bg-surface-container" />
          <div className="skeleton mt-2 h-3 w-24 animate-pulse rounded-full bg-surface-container" />
          <div className="skeleton mt-3 h-3 w-full max-w-md animate-pulse rounded-full bg-surface-container" />
          <div className="skeleton mt-5 h-12 w-64 max-w-full animate-pulse rounded-md bg-surface-container" />
        </section>
      ) : (
        <>
          <section className="rounded-md border border-border bg-surface-variant p-5 text-center">
            <img
              src={logoUrl}
              alt=""
              className="mx-auto size-14 rounded-xl"
            />

            <h1 className="mt-3 text-[15px] leading-5 font-bold tracking-tight text-foreground">
              {APP_NAME}
            </h1>
            <p className="mt-0.5 font-mono text-[12px] leading-4 text-link tabular-nums">
              {t("about.version", { version: info.appVersion })}
            </p>

            <p className="mx-auto mt-2 mb-4 max-w-md text-[13px] leading-[18px] text-muted-foreground">
              {t("about.description")}
            </p>

            {/* Check button + status line, framed as one calm control row. */}
            <div className="flex flex-col items-center gap-2">
              <div className="flex max-w-full flex-wrap items-center justify-center gap-3 rounded-md border border-border bg-background p-1.5">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleCheck()}
                  disabled={busy}
                >
                  {checkState === "checking" ? (
                    <LoaderCircle className="animate-spin" aria-hidden />
                  ) : (
                    <RefreshCw aria-hidden />
                  )}
                  {checkError === null
                    ? t("about.updates.check")
                    : t("common.retry")}
                </Button>

                <span aria-hidden className="hidden h-4 w-px bg-border sm:block" />

                <div
                  role="status"
                  aria-live="polite"
                  className="flex min-w-0 items-center gap-1.5 px-2 py-1 text-[12px] leading-4 text-muted-foreground"
                >
                  {statusLine()}
                </div>
              </div>

              {/* The raw backend reason, below the friendly status line. */}
              {checkError !== null && (
                <p className="max-w-full text-[11px] leading-4 text-muted-foreground break-words">
                  {checkError}
                </p>
              )}

              {installError !== null && !dialogOpen && (
                <p className="max-w-full text-[11px] leading-4 text-destructive-text break-words">
                  {installError}
                </p>
              )}
            </div>
          </section>

          {/* Footer links: logs folder first, then a quiet copyright line. */}
          <div className="flex items-center justify-between gap-3 px-1">
            <button
              type="button"
              onClick={() => void handleOpenLogs()}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm px-1 text-[12px] font-bold text-link transition-state hover:underline"
            >
              <FolderOpen className="size-3.5" aria-hidden />
              {t("about.openLogs")}
            </button>
            <span className="font-mono text-[11px] leading-4 text-muted-foreground">
              © {new Date().getFullYear()} {APP_NAME}
            </span>
          </div>
        </>
      )}

      {/* Only rendered when the feed offered an update. */}
      {update !== null && (
        <UpdateDialog
          open={dialogOpen}
          phase={dialogPhase}
          update={update}
          received={received}
          total={total}
          error={installError}
          onOpenChange={handleDialogOpenChange}
          onInstall={() => void handleInstall()}
          onRestart={handleRestart}
        />
      )}
    </div>
  );
}
