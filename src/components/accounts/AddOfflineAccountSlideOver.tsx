// "Add offline account" slide-over: a username field with live validation,
// the UUID that will be generated, and Cancel / Add account. The rules are
// the same ones the Rust backend enforces (3-16 characters, letters, digits
// and underscore), so the button only enables for names that will be
// accepted.

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { CircleAlert, Info, LoaderCircle, Plus } from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { drawAccountFace } from "@/components/accounts/playerHead";
import ProfileCard from "@/components/reactbits/ProfileCard";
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
  // Live preview face for the name being typed; redrawn as it changes.
  const faceUrl = useMemo(
    () => (username.length > 0 ? drawAccountFace(username) : ""),
    [username],
  );

  // Clear the form on close, while the panel is hidden, so the next opening
  // starts blank without showing the previous attempt during the slide-in.
  useEffect(() => {
    if (!open) {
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
          <Button
            type="submit"
            form="add-offline-account-form"
            disabled={!valid || adding}
          >
            {adding ? (
              <>
                <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
                Adding…
              </>
            ) : (
              <>
                <Plus strokeWidth={1.75} aria-hidden />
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
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="offline-username">
            Username
            <span aria-hidden className="text-danger"> *</span>
            <span className="sr-only"> (required)</span>
          </Label>
          <Input
            id="offline-username"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setTouched(true);
            }}
            placeholder="Steve"
            maxLength={16}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-required="true"
            aria-invalid={showError}
            aria-describedby="offline-username-help"
          />
          <p
            id="offline-username-help"
            role={showError ? "alert" : undefined}
            className={cn(
              "flex items-start gap-1.5 text-meta",
              showError ? "text-danger" : "text-muted-foreground",
            )}
          >
            {showError && (
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            )}
            <span>
              {showError
                ? error
                : "3 to 16 characters: letters (A-Z, a-z), digits (0-9) and underscores."}
            </span>
          </p>
        </div>

        {/* React Bits ProfileCard: a small preview of the account being made,
            with its pixel face. Purely visual; the field above is the input. */}
        {username.length > 0 && (
          <div aria-hidden>
            <ProfileCard
              avatarUrl={faceUrl}
              name={username}
              title="Offline account"
            />
          </div>
        )}

        {/* The UUID is generated from the name, exactly like vanilla. */}
        <div className="flex flex-col gap-1 rounded-md border border-border bg-muted px-3 py-2">
          <span className="text-meta text-muted-foreground">Offline UUID</span>
          <span
            aria-live="polite"
            className="min-w-0 truncate font-mono text-meta text-foreground select-all"
          >
            {uuid ?? "—"}
          </span>
        </div>

        <p className="flex items-start gap-2 text-meta text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden strokeWidth={1.75} />
          <span>
            Offline accounts cannot join online-mode servers. Microsoft accounts
            will be available in a later update.
          </span>
        </p>
      </form>
    </SlideOver>
  );
}
