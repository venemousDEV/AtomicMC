// First-run step 5: the check-circle draws in with stroke-dashoffset and the
// user can create a new instance or import an existing one.

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";

interface SetupDoneStepProps {
  onCreate: () => void;
  onImport: () => void;
}

/** Final "Done" screen of the first-run setup. */
export function SetupDoneStep({ onCreate, onImport }: SetupDoneStepProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
      <svg
        viewBox="0 0 48 48"
        className="setup-done-check size-14 text-primary"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle
          cx="24"
          cy="24"
          r="21"
          pathLength={100}
          className="setup-check-ring"
        />
        <path
          d="M15 24.5l6 6 12-12"
          pathLength={100}
          className="setup-check-mark"
        />
      </svg>

      <h1
        data-setup-heading
        tabIndex={-1}
        className="text-setup-title font-medium text-foreground outline-none"
      >
        You&apos;re all set
      </h1>
      <p className="max-w-md text-body text-muted-foreground">
        Your account and settings are saved. Create an instance to start
        playing, or import one you already have.
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <Button type="button" size="cta" onClick={onCreate}>
          <Plus strokeWidth={1.75} aria-hidden />
          Create instance
        </Button>
        <Button type="button" variant="secondary" size="cta" onClick={onImport}>
          Import instances
        </Button>
      </div>
    </div>
  );
}
