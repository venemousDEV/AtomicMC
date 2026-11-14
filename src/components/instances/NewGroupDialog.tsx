// "New group" dialog: asks for a group name and calls the create_group
// command. Creating an empty group is allowed, so it can be filled by
// dragging instance cards onto it later.

import { useState } from "react";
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

  async function handleSubmit() {
    if (name.trim() === "" || creating) return;
    setCreating(true);
    try {
      await createGroup(name);
      toast.success(`Created group “${name.trim()}”`);
      onCreated(name.trim());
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
      <DialogContent className="grid-cols-1 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New group</DialogTitle>
          <DialogDescription>
            Groups are collapsible sections on the Instances page. Drag cards
            onto a group to move instances into it.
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
            onKeyDown={(event) => {
              if (event.key === "Enter") void handleSubmit();
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={creating}>
            Cancel
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={name.trim() === "" || creating}>
            {creating ? (
              <>
                <LoaderCircle className="animate-spin" />
                Creating…
              </>
            ) : (
              "Create"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
