// The "Update available" dialog and the two states that follow it:
// downloading with a progress bar, and ready to restart.
//
// This file only shows state; checking, downloading, installing and restarting
// stay in `lib/updater.ts` and the Rust commands behind it.

import {
  AlertCircle,
  CheckCircle2,
  Download,
  LoaderCircle,
  RotateCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useI18n } from "@/i18n";
import type { UpdateInfo } from "@/lib/updater";

/** Which screen inside the dialog is showing. */
export type UpdateDialogPhase = "available" | "downloading" | "ready";

interface UpdateDialogProps {
  open: boolean;
  phase: UpdateDialogPhase;
  /** The update the feed offered (never null while the dialog is open). */
  update: UpdateInfo;
  /** Bytes downloaded so far, and the total when the server reported one. */
  received: number;
  total: number | null;
  /** Failure message for a check or install that did not work; null otherwise. */
  error: string | null;
  /** Called when the dialog asks to close; ignored while downloading. */
  onOpenChange: (open: boolean) => void;
  /** Starts the download and install again. */
  onInstall: () => void;
  /** Restarts the launcher to apply an installed update. */
  onRestart: () => void;
}

/** Turns a changelog into a short list of readable bullet lines (max 4). */
function noteLines(notes: string): string[] {
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    // The dialog already has a "What's new" heading, so drop markdown headings.
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => line.replace(/^[-*+>]\s+/, "").trim())
    .filter((line) => line !== "")
    .slice(0, 4);
}

/** "12.3" for 12.3 MB; keeps one decimal so the row does not jump around. */
function megabytes(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}

/**
 * One dialog with three screens: the update offer, the download progress and
 * the "restart to finish" step. Install failures keep the offer screen and
 * add the error plus a Retry button.
 */
export function UpdateDialog({
  open,
  phase,
  update,
  received,
  total,
  error,
  onOpenChange,
  onInstall,
  onRestart,
}: UpdateDialogProps) {
  const { t } = useI18n();

  // 0% until the server reports a total, so the bar never fakes progress.
  const percent =
    total !== null && total > 0
      ? Math.min(100, Math.round((received / total) * 100))
      : null;

  const title =
    phase === "downloading"
      ? t("about.updates.dialog.downloadingTitle")
      : phase === "ready"
        ? t("about.updates.ready")
        : t("about.updates.dialog.availableTitle");

  const description =
    phase === "downloading"
      ? t("about.updates.dialog.downloadingDescription")
      : phase === "ready"
        ? t("about.updates.dialog.readyDescription")
        : t("about.updates.dialog.availableDescription");

  const notes = noteLines(update.notes);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The design has no corner close button; the footer actions close it. */}
      <DialogContent showCloseButton={false}>
        <div className="flex items-start gap-4">
          <div
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted",
              phase === "available" && error !== null
                ? "text-danger"
                : "text-primary",
            )}
          >
            {phase === "downloading" ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden />
            ) : phase === "ready" ? (
              <CheckCircle2 className="size-5" aria-hidden />
            ) : error !== null ? (
              <AlertCircle className="size-5" aria-hidden />
            ) : (
              <Sparkles className="size-5" aria-hidden />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle>{title}</DialogTitle>
              <span className="rounded-sm bg-muted px-2 py-0.5 font-mono text-meta font-medium text-muted-foreground tabular-nums">
                v{update.version}
              </span>
            </div>
            <DialogDescription className="mt-1">{description}</DialogDescription>
          </div>
        </div>

        {/* Update offer: release notes, and the error when an install failed. */}
        {phase === "available" && notes.length > 0 && (
          <div className="flex flex-col gap-2.5 rounded-md border border-border bg-muted p-4">
            <p className="text-meta font-medium text-muted-foreground">
              {t("about.updates.dialog.whatsNew", { version: update.version })}
            </p>
            <ul className="flex flex-col gap-2 text-secondary text-foreground">
              {notes.map((line, index) => (
                <li key={index} className="flex items-start gap-2">
                  <span
                    aria-hidden
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                  />
                  <span className="min-w-0 break-words">{line}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {phase === "available" && error !== null && (
          <p
            role="alert"
            className="rounded-md border border-border bg-muted p-4 text-secondary break-words text-danger"
          >
            {error}
          </p>
        )}

        {/* Downloading: the progress bar and byte counters. */}
        {phase === "downloading" && (
          <div className="flex flex-col gap-3 rounded-md border border-border bg-muted p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-body font-medium text-foreground">
                {t("about.updates.dialog.package")}
              </span>
              <span className="shrink-0 font-mono text-meta font-medium text-primary tabular-nums">
                {percent === null ? "" : `${percent}%`}
              </span>
            </div>

            <Progress value={percent ?? 0} aria-label={title} />

            <span className="min-w-0 truncate font-mono text-meta text-muted-foreground tabular-nums">
              {total === null
                ? t("about.updates.dialog.bytesUnknown", {
                    done: megabytes(received),
                  })
                : t("about.updates.dialog.bytes", {
                    done: megabytes(received),
                    total: megabytes(total),
                  })}
            </span>
          </div>
        )}

        {/* Ready: reassure that instance data is not touched, then restart. */}
        {phase === "ready" && (
          <div className="flex items-center gap-3 rounded-md border border-border bg-muted p-4">
            <ShieldCheck
              className="size-5 shrink-0 text-primary"
              strokeWidth={1.75}
              aria-hidden
            />
            <p className="text-secondary text-foreground">
              {t("about.updates.dialog.readyInfo")}
            </p>
          </div>
        )}

        <DialogFooter
          className={cn(
            phase === "downloading"
              ? "justify-start sm:justify-start"
              : "justify-end sm:justify-end",
          )}
        >
          {phase === "downloading" ? (
            <p className="text-meta text-muted-foreground">
              {t("about.updates.dialog.downloadHint")}
            </p>
          ) : (
            <>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                {t("about.updates.dialog.later")}
              </Button>

              {phase === "ready" ? (
                <Button type="button" onClick={onRestart}>
                  <RotateCw strokeWidth={1.75} aria-hidden />
                  {t("about.updates.dialog.restartNow")}
                </Button>
              ) : error !== null ? (
                <Button type="button" onClick={onInstall}>
                  <RotateCw strokeWidth={1.75} aria-hidden />
                  {t("common.retry")}
                </Button>
              ) : (
                <Button type="button" onClick={onInstall}>
                  <Download strokeWidth={1.75} aria-hidden />
                  {t("about.updates.dialog.updateAndRestart")}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
