// Confirmation dialog shown before deleting an instance. Deleting removes
// the instance folder together with its saves, so it must be confirmed.

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";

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
      toast.success(`Deleted “${instance.name}”`);
      onDeleted(instance.id);
      onClose();
    } catch (err: unknown) {
      toast.error("Failed to delete the instance", { description: String(err) });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open={instance !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{instance?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the instance folder, including saves, mods
            and settings. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deleting}
            onClick={(event) => {
              // Keep the dialog open until the deletion finished or errored.
              event.preventDefault();
              void handleConfirm();
            }}
          >
            {deleting ? (
              <>
                <LoaderCircle className="animate-spin" />
                Deleting…
              </>
            ) : (
              "Delete"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
