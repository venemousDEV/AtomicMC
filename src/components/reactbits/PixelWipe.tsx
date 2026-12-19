// Pixel-wipe overlay built on the vendored React Bits PixelTransition.
// Drop it as an absolutely positioned overlay (inset-0) over a view area; pass
// a value that changes whenever the view switches (view mode or section id)
// and the pixel wall slides over the area once per change. Purely decorative:
// it never takes pointer events or focus, and it swaps instantly when Reduce
// animations is on.

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";

import PixelTransition from "@/components/reactbits/PixelTransition";

interface PixelWipeProps {
  /** Changing this value plays one wipe. */
  signal: string | number;
  className?: string;
}

/** Pixel wall that plays one transition whenever `signal` changes. */
export function PixelWipe({ signal, className }: PixelWipeProps) {
  // PixelTransition alternates between its first and second layer; with empty
  // layers every toggle is the same cover-then-reveal wipe, so just flip the
  // controlled `active` state on each change.
  const [active, setActive] = useState(false);
  // Remember the signal this wipe was mounted with rather than just "have we
  // run before", so StrictMode's double effect run on mount does not play a
  // wipe until the signal really changes.
  const seen = useRef(signal);

  useEffect(() => {
    if (seen.current === signal) return;
    seen.current = signal;
    setActive((current) => !current);
  }, [signal]);

  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 z-20", className)}
    >
      <PixelTransition
        firstContent={null}
        secondContent={null}
        active={active}
        gridSize={18}
        pattern="dither"
        pixelAnimation="fade"
        pixelShape="square"
        animationStepDuration={0.15}
        pixelColor="var(--background)"
        aspectRatio="auto"
        className="absolute inset-0 h-full w-full"
      />
    </div>
  );
}
