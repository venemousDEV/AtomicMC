// First-run step 3: player name. Creates an offline account with the same
// 3-16 character rule the backend uses, or selects an existing account with
// the same name. A backend failure stays inline so it can be fixed in place.

import { useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "cn";

import { SetupNav } from "@/components/setup/SetupNav";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addOfflineAccount,
  listAccounts,
  notifyAccountsChanged,
  setDefaultAccount,
} from "@/lib/accounts";

/** Exactly the backend's rule: 3-16 letters, digits or underscores. */
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,16}$/;

/** Explains why a username is not accepted ("" when it is fine). */
function usernameError(username: string): string {
  if (username.length === 0) return "Enter a player name.";
  if (username.length < 3) return "Player names need at least 3 characters.";
  if (username.length > 16) return "Player names can have at most 16 characters.";
  if (!USERNAME_PATTERN.test(username)) {
    return "Only letters, digits and underscores are allowed.";
  }
  return "";
}

interface SetupNameStepProps {
  onBack: () => void;
  onNext: () => void;
}

/** "Add your player name" step of the first-run setup. */
export function SetupNameStep({ onBack, onNext }: SetupNameStepProps) {
  const [username, setUsername] = useState("");
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const localError = usernameError(username);
  const valid = localError === "";
  const showLocalError = touched && !valid;
  const hasError = showLocalError || submitError !== null;

  /** Validates, creates or selects the account, then moves on. */
  async function handleContinue() {
    if (submitting) return;
    setTouched(true);
    setSubmitError(null);
    if (!valid) {
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const view = await listAccounts();
      const existing = view.accounts.find(
        (account) => account.username.toLowerCase() === username.toLowerCase(),
      );
      const account = existing ?? (await addOfflineAccount(username));
      if (view.defaultUuid !== account.uuid) {
        await setDefaultAccount(account.uuid);
      }
      notifyAccountsChanged();
      onNext();
    } catch (err: unknown) {
      // The backend messages are readable (for example a duplicate name).
      setSubmitError(String(err));
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  const helpId = "setup-username-help";
  const message = submitError ?? localError;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header>
        <h1
          data-setup-heading
          tabIndex={-1}
          className="text-page-title font-medium text-foreground outline-none"
        >
          Add your player name
        </h1>
        <p className="mt-1 text-secondary text-muted-foreground">
          atomicmc uses offline accounts. Other players see this name. You can
          add more accounts later.
        </p>
      </header>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="setup-username">
          Username
          <span aria-hidden className="text-danger">
            {" "}
            *
          </span>
          <span className="sr-only"> (required)</span>
        </Label>
        <Input
          ref={inputRef}
          id="setup-username"
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            setTouched(true);
            setSubmitError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void handleContinue();
            }
          }}
          placeholder="Steve_01"
          maxLength={16}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-required="true"
          aria-invalid={hasError}
          aria-describedby={helpId}
        />
        <p
          id={helpId}
          role={hasError ? "alert" : undefined}
          className={cn(
            "flex items-start gap-1.5 text-meta",
            hasError ? "text-danger" : "text-muted-foreground",
          )}
        >
          {hasError && (
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          )}
          <span>
            {hasError
              ? submitError !== null
                ? `Couldn't save this player name. ${message}`
                : message
              : "3 to 16 letters, digits or underscores, for example Steve_01."}
          </span>
        </p>
      </div>

      <SetupNav
        onBack={onBack}
        onNext={() => void handleContinue()}
        busy={submitting}
        busyLabel="Adding…"
      />
    </div>
  );
}
