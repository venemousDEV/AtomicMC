// First-run step 1: welcome, with the logo entering from below, Get started,
// and the Skip setup link. React Bits PixelSnow drifts behind the content and
// LogoLoop scrolls the supported loader names under the intro copy; both hold
// still when Reduce animations is on.

import { useEffect, useState } from "react";

import LogoLoop from "@/components/reactbits/LogoLoop";
import PixelSnow from "@/components/reactbits/PixelSnow";
import { AppLogoMark } from "@/components/shell/AppLogo";
import { Button } from "@/components/ui/button";
import { isReducedMotion, subscribeReducedMotion } from "@/lib/motion";

/** Loader names shown in the welcome logo row. */
const LOADERS = ["Vanilla", "Fabric", "Forge", "NeoForge", "Quilt"];

const LOADER_LOGOS = LOADERS.map((name) => ({
  node: (
    <span className="text-secondary font-medium text-muted-foreground">{name}</span>
  ),
  ariaLabel: `${name} loader`,
}));

interface SetupWelcomeStepProps {
  onStart: () => void;
  onSkip: () => void;
}

/** Welcome screen of the first-run setup. */
export function SetupWelcomeStep({ onStart, onSkip }: SetupWelcomeStepProps) {
  const [reduced, setReduced] = useState(() => isReducedMotion());

  useEffect(() => subscribeReducedMotion(setReduced), []);

  return (
    <div className="relative isolate flex flex-1 flex-col items-center justify-center gap-4 overflow-hidden py-6 text-center">
      {/* React Bits PixelSnow: quiet welcome backdrop, paused when motion is reduced. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 rounded-lg"
      >
        <PixelSnow
          paused={reduced}
          color="var(--primary)"
          variant="square"
          density={0.45}
          speed={0.35}
          wind={0.4}
          sway={0.4}
          flakeSize={0.6}
          pixelSize={2}
          depth={0.5}
          brightness={0.75}
          glow={0}
          twinkle={0}
          accumulate={false}
          mouseInteraction={false}
          intro={false}
          fade={0.25}
          opacity={0.28}
          dpr={1}
        />
      </div>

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
      {/* React Bits LogoLoop: the mod loaders atomicmc can set up. */}
      <LogoLoop
        logos={LOADER_LOGOS}
        speed={22}
        direction="left"
        logoHeight={18}
        gap={28}
        pauseOnHover
        scaleOnHover={false}
        fadeOut={false}
        labels="none"
        draggable={false}
        intro={false}
        ariaLabel="Supported mod loaders"
        className="max-w-md"
      />
      <Button type="button" size="cta" onClick={onStart} className="mt-2">
        Get started
      </Button>
      <Button type="button" variant="link" onClick={onSkip}>
        Skip setup
      </Button>
    </div>
  );
}
