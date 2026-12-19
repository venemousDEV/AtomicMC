// Confirmation dialog shown before deleting an instance. Deleting removes
// the instance folder together with its saves, so it must be confirmed.

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import HoldButton from "@/components/reactbits/HoldButton";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteInstance, type Instance } from "@/lib/instances";

interface DeleteConfirmDialogProps {
  /** The instance to delete; null while the dialog is closed. */
  instance: Instance | null;
  /** Parent clears `instance` here when the dialog should close. */
  onClose: () => void;
  /** Called after the instance was removed so the page can refresh. */
  onDeleted: (id: string) => void;
}

/** Confirm dialog that deletes an instance via the delete_instance command. */
export function DeleteConfirmDialog({ instance, onClose, onDeleted }: DeleteConfirmDialogProps) {
  const [deleting, setDeleting] = useState(false);

  async function handleConfirm() {
    if (instance === null) return;
    setDeleting(true);
    try {
      await deleteInstance(instance.id);
      toast.success(`Deleted "${instance.name}"`);
      onDeleted(instance.id);
      onClose();
    } catch (err: unknown) {
      toast.error("Could not delete the instance", { description: String(err) });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog
      open={instance !== null}
      // Escape and overlay clicks must not dismiss the dialog while the
      // delete is in flight; the user would lose sight of its result.
      onOpenChange={(open) => {
        if (!open && !deleting) onClose();
      }}
    >
      <AlertDialogContent
        onEscapeKeyDown={(event) => {
          if (deleting) event.preventDefault();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{`Delete instance "${instance?.name ?? ""}"?`}</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the instance with its worlds, mods and
            settings from your computer. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel autoFocus disabled={deleting}>
            Cancel
          </AlertDialogCancel>
          {/* Deleting an instance wipes its worlds, so it takes a 1s hold. */}
          <HoldButton disabled={deleting} onHold={() => void handleConfirm()}>
            {deleting ? (
              <>
                <LoaderCircle className="animate-spin" strokeWidth={1.75} />
                Deleting...
              </>
            ) : (
              "Delete instance"
            )}
          </HoldButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
