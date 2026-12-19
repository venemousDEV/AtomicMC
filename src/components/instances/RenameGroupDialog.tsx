// "Rename group" dialog: asks for the new name and calls the rename_group
// command, which also renames the group on every instance that carries it.

import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "@/components/ui/toaster";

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
import { renameGroup } from "@/lib/groups";

interface RenameGroupDialogProps {
  /** The group being renamed; null while the dialog is closed. */
  group: string | null;
  /** Parent clears `group` here when the dialog should close. */
  onClose: () => void;
  /** Called after the rename succeeded so the page can refresh. */
  onRenamed: (oldName: string, newName: string) => void;
}

/** Dialog that renames an instance group via the rename_group command. */
export function RenameGroupDialog({ group, onClose, onRenamed }: RenameGroupDialogProps) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  // Fresh draft with the current name for every group that is opened.
  useEffect(() => {
    setName(group ?? "");
  }, [group]);

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    const trimmed = name.trim();
    if (group === null || trimmed === "" || saving) return;
    setSaving(true);
    try {
      await renameGroup(group, trimmed);
      toast.success(`Renamed "${group}" to "${trimmed}"`);
      onRenamed(group, trimmed);
      onClose();
    } catch (err: unknown) {
      toast.error("Could not rename the group", { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={group !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>{`Rename group "${group ?? ""}"`}</DialogTitle>
            <DialogDescription>
              Instances in this group keep their files and move with the new name.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="rename-group-name">New name</Label>
            <Input
              id="rename-group-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={50}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={name.trim() === "" || name.trim() === group || saving}
            >
              {saving ? (
                <>
                  <LoaderCircle className="animate-spin" strokeWidth={1.75} />
                  Saving...
                </>
              ) : (
                "Rename"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
