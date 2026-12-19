// Confirmation dialog before restoring a Time Machine snapshot. The dialog
// names the snapshot, explains that a safety snapshot is made first (so the
// restore can be undone) and is disabled with a message while the instance
// is running.

import { useState } from "react";
import { LoaderCircle, TriangleAlert } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useI18n } from "@/i18n";
import { restoreSnapshot, type SnapshotInfo } from "@/lib/timeMachine";

interface RestoreSnapshotDialogProps {
  /** The instance that owns the snapshot. */
  instanceId: string;
  /** Snapshot to restore; null while the dialog is closed. */
  snapshot: SnapshotInfo | null;
  /** True while the game is running: restoring is refused then. */
  running: boolean;
  /** Parent clears its target here when the dialog should close. */
  onClose: () => void;
  /** Called with the restored snapshot after the backend finished. */
  onRestored: (snapshot: SnapshotInfo) => void;
}

/** Confirm dialog that restores one snapshot via the restore_snapshot command. */
export function RestoreSnapshotDialog({
  instanceId,
  snapshot,
  running,
  onClose,
  onRestored,
}: RestoreSnapshotDialogProps) {
  const { t } = useI18n();
  const [restoring, setRestoring] = useState(false);

  async function handleConfirm() {
    if (snapshot === null || running) return;
    setRestoring(true);
    try {
      const restored = await restoreSnapshot(instanceId, snapshot.id);
      toast.success(t("timeMachine.restored", { label: restored.label }), {
        description: t("timeMachine.restoredSafety"),
      });
      onRestored(restored);
      onClose();
    } catch (err: unknown) {
      toast.error(t("timeMachine.restoreFailed"), { description: String(err) });
    } finally {
      setRestoring(false);
    }
  }

  return (
    <AlertDialog
      open={snapshot !== null}
      onOpenChange={(open) => {
        if (!open && !restoring) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("timeMachine.restoreDialogTitle", {
              label: snapshot?.label ?? "",
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("timeMachine.restoreDialogBody")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {running && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-secondary text-foreground"
          >
            <TriangleAlert
              className="mt-0.5 size-4 shrink-0 text-warning"
              strokeWidth={1.75}
              aria-hidden
            />
            <span>{t("timeMachine.restoreWhileRunning")}</span>
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel autoFocus disabled={restoring}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={restoring || running}
            onClick={(event) => {
              // Keep the dialog open until the restore finished or errored.
              event.preventDefault();
              void handleConfirm();
            }}
          >
            {restoring ? (
              <>
                <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
                {t("timeMachine.restoring")}
              </>
            ) : (
              t("timeMachine.restore")
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
