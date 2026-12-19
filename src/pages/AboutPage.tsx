// About page: identity card with the logo, name, version and the manual
// update check. Updater logic stays in `lib/updater.ts` and the Rust
// commands; this page only drives it and shows the dialog states.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Download,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  RotateCw,
  Sparkles,
} from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { UpdateDialog, type UpdateDialogPhase } from "@/components/about/UpdateDialog";
import DecryptedText from "@/components/reactbits/DecryptedText";
import LatticeLoader from "@/components/reactbits/LatticeLoader";
import ShinyText from "@/components/reactbits/ShinyText";
import { AppLogoMark } from "@/components/shell/AppLogo";
import { Button } from "@/components/ui/button";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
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

/** "12.3" for 12.3 MB; keeps one decimal so the text does not jump around. */
function megabytes(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}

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

  const showSkeleton = useDelayedLoading(infoLoading);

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

  const percent =
    total !== null && total > 0
      ? Math.min(100, Math.round((received / total) * 100))
      : null;

  /** Status line content for the current update-check state. */
  function renderStatus(): ReactNode {
    // Checking, up to date and failed share one status glyph: the lattice
    // loader runs a wave while checking, then resolves to a check mark or a
    // cross in the done/error colour. The page's own live region announces it.
    if (checkError !== null) {
      return (
        <LatticeLoader
          status="error"
          grid={3}
          cellSize={4}
          gap={2}
          label="Checking for updates…"
          doneLabel="You are up to date"
          errorLabel="Couldn't check for updates"
          announce={false}
          className="text-danger"
        />
      );
    }
    if (checkState === "checking") {
      return (
        <>
          <LatticeLoader
            status="working"
            grid={3}
            cellSize={4}
            gap={2}
            label=""
            doneLabel=""
            errorLabel=""
            announce={false}
          />
          {/* React Bits DecryptedText: the checking message decrypts into place. */}
          <DecryptedText
            text="Checking for updates…"
            animateOn="view"
            effect="scramble"
            speed={40}
            maxIterations={8}
            sequential
            characters="ABCDEFGHJKLMNPQRSTUVWXYZ0123456789"
          />
        </>
      );
    }
    if (checkState === "upToDate") {
      return (
        <LatticeLoader
          status="done"
          grid={3}
          cellSize={4}
          gap={2}
          label="Checking for updates…"
          doneLabel="You are up to date"
          errorLabel="Couldn't check for updates"
          announce={false}
        />
      );
    }
    if (checkState === "available" && update !== null) {
      return (
        <>
          <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
          {/* React Bits ShinyText: the update notice catches the light once. */}
          <ShinyText
            text={`Version ${update.version} is available`}
            trigger="view"
            speed={1.4}
            color="var(--foreground)"
            shineColor="var(--primary)"
          />
        </>
      );
    }
    if (checkState === "downloading") {
      return (
        <>
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
          <span>Downloading version {update?.version ?? ""}</span>
        </>
      );
    }
    if (checkState === "ready") {
      return (
        <>
          <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden />
          <span>Restart to finish updating</span>
        </>
      );
    }
    return <span>Not checked yet</span>;
  }

  /** Supporting line under the status. */
  function renderDetail(): string {
    if (checkError !== null) {
      return "Check your connection, then try again.";
    }
    if (checkState === "checking") {
      return `Version ${info?.appVersion ?? ""}`;
    }
    if (checkState === "upToDate" || checkState === "idle") {
      return `Version ${info?.appVersion ?? ""}`;
    }
    if (checkState === "available" && update !== null) {
      const current = update.currentVersion || info?.appVersion || "";
      return `You have ${current}. Updating restarts the launcher; running games stay open.`;
    }
    if (checkState === "downloading") {
      if (percent !== null && total !== null) {
        return `${percent}% of ${megabytes(total)} MB`;
      }
      return `${megabytes(received)} MB downloaded`;
    }
    if (checkState === "ready") {
      return update?.version
        ? `Version ${update.version} is installed.`
        : "Restart the launcher to finish updating.";
    }
    return "";
  }

  const busy = checkState === "checking" || checkState === "downloading";
  const canInstall = checkState === "available" && update !== null;

  return (
    <div className="about-page flex w-full flex-col">
      <PageHeader title={t("nav.about")} className="pb-4" />

      {infoError !== null ? (
        <ErrorState
          message="Couldn't load the app info. Try again in a moment."
          details={infoError}
          onRetry={() => void loadInfo()}
        />
      ) : infoLoading || info === null ? (
        <section
          aria-busy="true"
          aria-live="polite"
          className="flex min-h-40 flex-col rounded-lg border border-border bg-card p-6"
        >
          <span className="sr-only">{t("about.loading")}</span>
          {showSkeleton && (
            <>
              <div className="flex items-center gap-4" aria-hidden>
                <div className="skeleton size-10 shrink-0 rounded-lg" />
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="skeleton h-4 w-28 max-w-full rounded" />
                  <div className="skeleton h-2.5 w-36 max-w-full rounded" />
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4" aria-hidden>
                <div className="skeleton h-3.5 w-44 max-w-full rounded" />
                <div className="skeleton h-2.5 w-32 max-w-full rounded" />
                <div className="skeleton mt-2 h-10 w-40 rounded-md" />
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <section
            aria-labelledby="about-app-name"
            className="flex flex-col rounded-lg border border-border bg-card p-6"
          >
            <div className="flex items-center gap-4">
              <AppLogoMark size={40} />
              <div className="min-w-0">
                <h2
                  id="about-app-name"
                  className="text-title font-medium text-foreground"
                >
                  {APP_NAME.toLowerCase()}
                </h2>
                <p className="text-secondary text-muted-foreground">
                  A Minecraft launcher
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
              <div
                role="status"
                aria-live="polite"
                className="flex min-w-0 items-center gap-2 text-body font-medium text-foreground"
              >
                {renderStatus()}
              </div>
              <p className="text-secondary text-muted-foreground">{renderDetail()}</p>

              {/* The raw backend reason, below the friendly status line. */}
              {checkError !== null && (
                <p className="text-meta break-words text-muted-foreground">
                  {checkError}
                </p>
              )}

              {installError !== null && !dialogOpen && (
                <p role="alert" className="text-meta break-words text-danger">
                  {installError}
                </p>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-2">
                {canInstall ? (
                  <Button type="button" onClick={() => void handleInstall()}>
                    <Download strokeWidth={1.75} aria-hidden />
                    Update and restart
                  </Button>
                ) : checkState === "ready" ? (
                  <Button type="button" onClick={handleRestart}>
                    <RotateCw strokeWidth={1.75} aria-hidden />
                    Restart now
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void handleCheck()}
                    disabled={busy}
                  >
                    {checkState === "checking" || checkState === "downloading" ? (
                      <LoaderCircle
                        className="animate-spin"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                    ) : (
                      <RefreshCw strokeWidth={1.75} aria-hidden />
                    )}
                    {checkError !== null
                      ? "Try again"
                      : checkState === "checking"
                        ? "Checking…"
                        : checkState === "downloading"
                          ? "Downloading…"
                          : "Check for updates"}
                  </Button>
                )}
              </div>
            </div>
          </section>

          {/* Footer links: logs folder first, then a quiet copyright line. */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => void handleOpenLogs()}
              className="px-0"
            >
              <FolderOpen strokeWidth={1.75} aria-hidden />
              {t("about.openLogs")}
            </Button>
            <span className="font-mono text-meta text-muted-foreground">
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
