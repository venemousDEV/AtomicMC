// Back / Continue footer shared by the middle first-run steps. It stays at the
// bottom of the setup column with a hairline divider above it.

import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

interface SetupNavProps {
  onBack: () => void;
  onNext: () => void;
  /** Primary button label (defaults to Continue). */
  nextLabel?: string;
  /** Label shown while an async continue action runs. */
  busyLabel?: string;
  /** Shows a spinner in the primary button and disables both buttons. */
  busy?: boolean;
  /** Disables the primary button without showing a spinner. */
  nextDisabled?: boolean;
}

/** Footer row with Back on the left and the primary action on the right. */
export function SetupNav({
  onBack,
  onNext,
  nextLabel = "Continue",
  busyLabel = "Continuing…",
  busy = false,
  nextDisabled = false,
}: SetupNavProps) {
  return (
    <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-4">
      <Button
        type="button"
        variant="secondary"
        size="cta"
        onClick={onBack}
        disabled={busy}
      >
        Back
      </Button>
      <Button
        type="button"
        size="cta"
        onClick={onNext}
        disabled={busy || nextDisabled}
      >
        {busy && (
          <LoaderCircle
            className="animate-spin"
            strokeWidth={1.75}
            aria-hidden
          />
        )}
        {busy ? busyLabel : nextLabel}
      </Button>
    </div>
  );
}
