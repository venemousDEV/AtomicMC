// First-run setup: a full-window five-step flow (Welcome, Look, Player name,
// Java and memory, Done) shown before the main app on the first launch. It is
// skippable from Welcome and never shown again once finished or skipped.
//
// React Bits Stepper hosts the steps: its bars header replaces the old
// five-segment progress strip and moves between panes with a short fade.

import { useEffect, useRef, useState } from "react";

import { SetupDoneStep } from "@/components/setup/SetupDoneStep";
import { SetupJavaStep } from "@/components/setup/SetupJavaStep";
import { SetupLookStep } from "@/components/setup/SetupLookStep";
import { SetupNameStep } from "@/components/setup/SetupNameStep";
import { SetupWelcomeStep } from "@/components/setup/SetupWelcomeStep";
import {
  markSetupComplete,
  type SetupDestination,
} from "@/components/setup/setupState";
import { TitleBar } from "@/components/shell/TitleBar";
import Stepper, { Step } from "@/components/reactbits/Stepper";

/** Number of steps in the setup flow. */
const TOTAL_STEPS = 5;

interface FirstRunSetupProps {
  /** Called when setup is finished or skipped, with where to go next. */
  onFinish: (destination: SetupDestination) => void;
}

/** The full-window first-run setup flow. */
export function FirstRunSetup({ onFinish }: FirstRunSetupProps) {
  const [step, setStep] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Remember completion as soon as the final step is reached so closing the app
  // there does not show setup again.
  useEffect(() => {
    if (step === TOTAL_STEPS - 1) markSetupComplete();
  }, [step]);

  // Move keyboard focus to the new step heading after each change.
  useEffect(() => {
    const heading = containerRef.current?.querySelector<HTMLElement>(
      "[data-setup-heading]",
    );
    heading?.focus();
  }, [step]);

  /** Moves to the next step. */
  function goNext() {
    setStep((current) => Math.min(current + 1, TOTAL_STEPS - 1));
  }

  /** Moves to the previous step. */
  function goBack() {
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
        <div ref={containerRef} className="setup-container">
          {/* React Bits Stepper: bars header, fade between steps. */}
          <Stepper
            step={step + 1}
            indicator="bars"
            transition="fade"
            linear
            disableStepIndicators
            showFooter={false}
            frame={false}
            radius={0}
            width="100%"
            className="flex-1"
          >
            <Step title="Welcome">
              <SetupWelcomeStep onStart={goNext} onSkip={skip} />
            </Step>
            <Step title="Look">
              <SetupLookStep onBack={goBack} onNext={goNext} />
            </Step>
            <Step title="Player name">
              <SetupNameStep onBack={goBack} onNext={goNext} />
            </Step>
            <Step title="Java and memory">
              <SetupJavaStep onBack={goBack} onNext={goNext} />
            </Step>
            <Step title="Done">
              <SetupDoneStep
                onCreate={() => onFinish("create")}
                onImport={() => onFinish("import")}
              />
            </Step>
          </Stepper>
        </div>
      </main>
    </div>
  );
}
