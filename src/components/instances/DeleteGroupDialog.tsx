// Confirmation dialog for deleting a group. Only the group is removed: its
// instances are moved to "ungrouped" and keep all their files.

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
import { deleteGroup } from "@/lib/groups";

interface DeleteGroupDialogProps {
  /** The group to delete; null while the dialog is closed. */
  group: string | null;
  /** Parent clears `group` here when the dialog should close. */
  onClose: () => void;
  /** Called after the group was removed so the page can refresh. */
  onDeleted: (name: string) => void;
}

/** Confirm dialog that deletes a group via the delete_group command. */
export function DeleteGroupDialog({ group, onClose, onDeleted }: DeleteGroupDialogProps) {
  const [deleting, setDeleting] = useState(false);

  async function handleConfirm() {
    if (group === null) return;
    setDeleting(true);
    try {
      await deleteGroup(group);
      toast.success(`Deleted group "${group}"`);
      onDeleted(group);
      onClose();
    } catch (err: unknown) {
      toast.error("Could not delete the group", { description: String(err) });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open={group !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{`Delete group "${group ?? ""}"?`}</AlertDialogTitle>
          <AlertDialogDescription>
            The group is removed and its instances move back to Ungrouped. The
            instances themselves, including their saves and mods, are not
            touched.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel autoFocus disabled={deleting}>
            Cancel
          </AlertDialogCancel>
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
                <LoaderCircle className="animate-spin" strokeWidth={1.75} />
                Deleting...
              </>
            ) : (
              "Delete group"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
