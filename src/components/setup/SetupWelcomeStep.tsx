// First-run step 1: welcome, with the logo entering from below, Get started,
// and the Skip setup link.

import { AppLogoMark } from "@/components/shell/AppLogo";
import { Button } from "@/components/ui/button";

interface SetupWelcomeStepProps {
  onStart: () => void;
  onSkip: () => void;
}

/** Welcome screen of the first-run setup. */
export function SetupWelcomeStep({ onStart, onSkip }: SetupWelcomeStepProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
      <AppLogoMark size={56} className="setup-welcome-logo" />
      <h1
        data-setup-heading
        tabIndex={-1}
        className="text-setup-title font-medium text-foreground outline-none"
      >
        Welcome to atomicmc
      </h1>
      <p className="max-w-md text-body text-muted-foreground">
        A few quick choices and you are ready to play. You can change all of
        them later in Settings.
      </p>
      <Button type="button" size="cta" onClick={onStart} className="mt-2">
        Get started
      </Button>
      <Button type="button" variant="link" onClick={onSkip}>
        Skip setup
      </Button>
    </div>
  );
}
