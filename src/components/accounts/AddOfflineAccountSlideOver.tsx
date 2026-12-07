// "Add offline account" slide-over: a username field with live validation,
// the UUID that will be generated, and Cancel / Add account. The rules are
// the same ones the Rust backend enforces (3-16 characters, letters, digits
// and underscore), so the button only enables for names that will be
// accepted.

import { useEffect, useState, type FormEvent } from "react";
import { Info, LoaderCircle, Plus } from "lucide-react";
import { toast } from "sonner";

import { SlideOver } from "@/components/SlideOver";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addOfflineAccount, previewOfflineUuid, type Account } from "@/lib/accounts";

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

interface AddOfflineAccountSlideOverProps {
  /** Controlled open state. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the new account once the backend stored it. */
  onAdded: (account: Account) => void;
}

/** Form panel that creates an offline account. */
export function AddOfflineAccountSlideOver({
  open,
  onOpenChange,
  onAdded,
}: AddOfflineAccountSlideOverProps) {
  const [username, setUsername] = useState("");
  const [touched, setTouched] = useState(false);
  const [adding, setAdding] = useState(false);
  // The UUID the backend will store for this name; null until it is known.
  const [uuid, setUuid] = useState<string | null>(null);

  const error = usernameError(username);
  const valid = error === "";
  // An untouched field shows the rule, not a red error.
  const showError = touched && !valid;

  // Start every opening with a blank form.
  useEffect(() => {
    if (open) {
      setUsername("");
      setTouched(false);
      setUuid(null);
      setAdding(false);
    }
  }, [open]);

  // Ask the backend for the UUID while the name is valid. A slow answer for
  // an older name is ignored.
  useEffect(() => {
    if (!open || !valid) {
      setUuid(null);
      return;
    }
    let cancelled = false;
    previewOfflineUuid(username)
      .then((value) => {
        if (!cancelled) setUuid(value);
      })
      .catch(() => {
        // The preview is optional; adding the account still works.
        if (!cancelled) setUuid(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, username, valid]);

  /** Keeps the panel open while the request is running. */
  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && adding) return;
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (!valid || adding) return;

    setAdding(true);
    try {
      const created = await addOfflineAccount(username);
      toast.success(`Added offline account “${created.username}”`);
      onAdded(created);
      onOpenChange(false);
    } catch (err: unknown) {
      // The backend message is already readable (duplicate name, bad name).
      toast.error("Could not add the account", { description: String(err) });
    } finally {
      setAdding(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onOpenChange={handleOpenChange}
      title="Add offline account"
      description="Create a local profile without Microsoft login."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={() => handleOpenChange(false)}
            disabled={adding}
          >
            Cancel
          </Button>
          <Button type="submit" form="add-offline-account-form" disabled={!valid || adding}>
            {adding ? (
              <>
                <LoaderCircle className="animate-spin" />
                Adding…
              </>
            ) : (
              <>
                <Plus />
                Add account
              </>
            )}
          </Button>
        </>
      }
    >
      <form
        id="add-offline-account-form"
        onSubmit={(event) => void handleSubmit(event)}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="offline-username">Username</Label>
          <Input
            id="offline-username"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setTouched(true);
            }}
            placeholder="Steve"
            maxLength={32}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={showError}
            aria-describedby="offline-username-help"
          />
          <p
            id="offline-username-help"
            className={
              showError
                ? "text-[11px] leading-4 text-destructive-text"
                : "text-[11px] leading-4 text-muted-foreground"
            }
          >
            {showError
              ? error
              : "3 to 16 characters: letters (A-Z, a-z), digits (0-9) and underscores."}
          </p>

          {/* The UUID is generated from the name, exactly like vanilla. */}
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-container/60 px-3 py-2">
            <span className="shrink-0 text-[11px] leading-4 text-muted-foreground">
              Offline UUID
            </span>
            <span
              className="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground select-all"
              title={uuid ?? undefined}
            >
              {uuid ?? "—"}
            </span>
          </div>
        </div>

        <p className="flex items-start gap-2 text-[11px] leading-4 text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden strokeWidth={1.75} />
          Offline accounts cannot join online-mode servers.
        </p>
      </form>
    </SlideOver>
  );
}
