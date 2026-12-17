// First-run setup: a full-window five-step flow (Welcome, Look, Player name,
// Java and memory, Done) shown before the main app on the first launch. It is
// skippable from Welcome and never shown again once finished or skipped.

import { useEffect, useRef, useState } from "react";

import { SetupDoneStep } from "@/components/setup/SetupDoneStep";
import { SetupJavaStep } from "@/components/setup/SetupJavaStep";
import { SetupLookStep } from "@/components/setup/SetupLookStep";
import { SetupNameStep } from "@/components/setup/SetupNameStep";
import { SetupProgress } from "@/components/setup/SetupProgress";
import { SetupWelcomeStep } from "@/components/setup/SetupWelcomeStep";
import {
  markSetupComplete,
  type SetupDestination,
} from "@/components/setup/setupState";
import { TitleBar } from "@/components/shell/TitleBar";

/** Number of steps in the setup flow. */
const TOTAL_STEPS = 5;

interface FirstRunSetupProps {
  /** Called when setup is finished or skipped, with where to go next. */
  onFinish: (destination: SetupDestination) => void;
}

/** The full-window first-run setup flow. */
export function FirstRunSetup({ onFinish }: FirstRunSetupProps) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const stepRef = useRef<HTMLDivElement>(null);

  // Remember completion as soon as the final step is reached so closing the app
  // there does not show setup again.
  useEffect(() => {
    if (step === TOTAL_STEPS - 1) markSetupComplete();
  }, [step]);

  // Move keyboard focus to the new step heading after each change.
  useEffect(() => {
    const heading = stepRef.current?.querySelector<HTMLElement>(
      "[data-setup-heading]",
    );
    heading?.focus();
  }, [step]);

  /** Moves to the next step with a forward enter animation. */
  function goNext() {
    setDirection("forward");
    setStep((current) => Math.min(current + 1, TOTAL_STEPS - 1));
  }

  /** Moves to the previous step with a reverse enter animation. */
  function goBack() {
    setDirection("back");
    setStep((current) => Math.max(current - 1, 0));
  }

  /** Skips the whole flow and goes straight to the instances page. */
  function skip() {
    markSetupComplete();
    onFinish("instances");
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TitleBar />

      <main className="setup-shell">
        <div className="setup-container">
          <SetupProgress step={step} total={TOTAL_STEPS} />

          <div
            key={step}
            ref={stepRef}
            data-direction={direction}
            className="setup-step-enter"
          >
            {step === 0 && <SetupWelcomeStep onStart={goNext} onSkip={skip} />}
            {step === 1 && <SetupLookStep onBack={goBack} onNext={goNext} />}
            {step === 2 && <SetupNameStep onBack={goBack} onNext={goNext} />}
            {step === 3 && <SetupJavaStep onBack={goBack} onNext={goNext} />}
            {step === 4 && (
              <SetupDoneStep
                onCreate={() => onFinish("create")}
                onImport={() => onFinish("import")}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
