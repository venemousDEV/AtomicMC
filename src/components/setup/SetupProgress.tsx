// Five-segment progress header for the first-run setup. Filled segments grow
// from the left with scaleX over 300ms; the state is also announced as a
// progressbar and as "Step N of M" text.

interface SetupProgressProps {
  /** Zero-based index of the current step. */
  step: number;
  /** Total number of steps. */
  total: number;
}

/** Progress bar and step counter above the setup content. */
export function SetupProgress({ step, total }: SetupProgressProps) {
  return (
    <div
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={step + 1}
      aria-label="Setup progress"
    >
      <p className="text-meta text-muted-foreground tabular-nums">
        Step {step + 1} of {total}
      </p>
      <div className="mt-2 flex gap-1" aria-hidden>
        {Array.from({ length: total }).map((_, index) => (
          <span key={index} className="setup-progress-seg">
            <span
              className="setup-progress-fill"
              data-filled={index <= step ? "true" : undefined}
            />
          </span>
        ))}
      </div>
    </div>
  );
}
