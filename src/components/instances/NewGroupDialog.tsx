// "New group" dialog: asks for a group name and calls the create_group
// command. Creating an empty group is allowed, so it can be filled by
// dragging instance cards onto it later.

import { useState, type FormEvent } from "react";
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
import { createGroup } from "@/lib/groups";

interface NewGroupDialogProps {
  /** Controlled open state (opened by the "New group" button). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the group was created so the page can refresh. */
  onCreated: (name: string) => void;
}

/** Dialog that adds a new (empty) instance group via the create_group command. */
export function NewGroupDialog({ open, onOpenChange, onCreated }: NewGroupDialogProps) {
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "" || creating) return;
    setCreating(true);
    try {
      await createGroup(trimmed);
      toast.success(`Created group "${trimmed}"`);
      onCreated(trimmed);
      onOpenChange(false);
      setName("");
    } catch (err: unknown) {
      toast.error("Could not create the group", { description: String(err) });
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setName("");
      }}
    >
      <DialogContent>
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>New group</DialogTitle>
            <DialogDescription>
              Groups are collapsible sections on the Instances page. Drag
              instances onto a group to move them into it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-group-name">Group name</Label>
            <Input
              id="new-group-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={50}
              placeholder="Survival"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={creating}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={name.trim() === "" || creating}>
              {creating ? (
                <>
                  <LoaderCircle className="animate-spin" strokeWidth={1.75} />
                  Creating...
                </>
              ) : (
                "Create"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
