// Edit instance dialog. For now "edit" means renaming the instance (the
// backend already stores the edits); more fields land with later phases.

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateInstance, type Instance } from "@/lib/instances";

interface EditInstanceDialogProps {
  /** The instance being edited; null while the dialog is closed. */
  instance: Instance | null;
  /** Parent clears `instance` here when the dialog should close. */
  onClose: () => void;
  /** Called with the saved instance so the page can refresh its list. */
  onEdited: (instance: Instance) => void;
}

/** Dialog that renames an instance via the update_instance command. */
export function EditInstanceDialog({ instance, onClose, onEdited }: EditInstanceDialogProps) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  // Fill the field with the current name when an instance is chosen.
  useEffect(() => {
    if (instance !== null) setName(instance.name);
  }, [instance]);

  // Only rename when it is different from the current name.
  const canSave = instance !== null && name.trim() !== "" && name !== instance.name && !saving;

  async function handleSubmit() {
    if (instance === null || !canSave) return;
    setSaving(true);
    try {
      const saved = await updateInstance({ ...instance, name: name.trim() });
      toast.success(`Renamed “${instance.name}” to “${saved.name}”`);
      onEdited(saved);
      onClose();
    } catch (err: unknown) {
      toast.error("Failed to rename the instance", { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      // Read-only derived state: open exactly while an instance was chosen.
      open={instance !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit instance</DialogTitle>
          <DialogDescription>
            {instance ? `Settings for “${instance.name}”. More options come in later phases.` : ""}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="instance-new-name">Name</Label>
            <Input
              id="instance-new-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              maxLength={100}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSave}>
              {saving ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Saving…
                </>
              ) : (
                "Save"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
