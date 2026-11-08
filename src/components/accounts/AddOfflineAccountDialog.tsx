// "Add offline account" dialog: a username with live validation. The rules
// are the same ones the Rust backend enforces (3-16 characters, letters,
// digits and underscore), so the button only enables for names that will
// really be accepted.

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
import { addOfflineAccount, type Account } from "@/lib/accounts";

/** Exactly the backend's rule: 3-16 letters, digits or underscores. */
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/;

/** Explains why a username is not accepted ("" when it is fine). */
function usernameError(username: string): string {
  if (username.length === 0) return "Enter a username.";
  if (username.length < 3) return "Usernames need at least 3 characters.";
  if (username.length > 16) return "Usernames can have at most 16 characters.";
  if (!USERNAME_PATTERN.test(username)) {
    return "Only letters, digits and underscores are allowed.";
  }
  return "";
}

interface AddOfflineAccountDialogProps {
  /** Controlled open state. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the new account once the backend stored it. */
  onAdded: (account: Account) => void;
}

/** Form dialog that creates an offline account. */
export function AddOfflineAccountDialog({
  open,
  onOpenChange,
  onAdded,
}: AddOfflineAccountDialogProps) {
  const [username, setUsername] = useState("");
  const [adding, setAdding] = useState(false);

  const error = usernameError(username);
  const valid = error === "";
  // Show the hint while typing, but not a red error on an untouched field.
  const showError = username.length > 0 && !valid;

  /** Closes and clears the form so the next open starts fresh. */
  function close() {
    setUsername("");
    onOpenChange(false);
  }

  async function handleSubmit() {
    if (!valid || adding) return;
    setAdding(true);
    try {
      const created = await addOfflineAccount(username);
      toast.success(`Added offline account “${created.username}”`);
      onAdded(created);
      close();
    } catch (err: unknown) {
      // The backend message is already readable (duplicate name, bad name).
      toast.error("Could not add the account", { description: String(err) });
    } finally {
      setAdding(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Ignore closing while the request is running.
        if (!next && adding) return;
        if (!next) setUsername("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add offline account</DialogTitle>
          <DialogDescription>
            Offline accounts need no password. The UUID is generated from the
            username, exactly like vanilla Minecraft offline mode.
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
            <Label htmlFor="offline-username">Username</Label>
            <Input
              id="offline-username"
              placeholder="Steve"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoFocus
              maxLength={32}
              aria-invalid={showError}
              aria-describedby="offline-username-help"
              autoComplete="off"
            />
            <p
              id="offline-username-help"
              className={showError ? "text-destructive text-xs" : "text-muted-foreground text-xs"}
            >
              {showError ? error : "3-16 characters: letters, digits and underscores."}
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={adding}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || adding}>
              {adding ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Adding…
                </>
              ) : (
                "Add account"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
