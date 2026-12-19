'use client';

// Vendored from React Bits (https://reactbits.dev/micro/hold-button).
// Local changes for AtomicMC:
// - trimmed to the destructive-confirm use: themed with the danger button
//   tokens, no press scale, no glow, no wave, no blur/translate label effects
// - the hold is shown as a danger-tinted fill growing from the left with
//   `transform: scaleX`, matching the Progress bar motion rules
// - keyboard hold (Enter/Space), Escape/blur/pointer drift cancel the hold
// - the visible label switches to a spinner in the caller while work runs

import React, { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export interface HoldButtonProps {
  children?: ReactNode;
  /** Called once the button has been held for `holdTime`. */
  onHold?: () => void;
  disabled?: boolean;
  /** How long the button must be held, in milliseconds. */
  holdTime?: number;
  className?: string;
}

type Phase = 'idle' | 'holding';

/** A pointer that drifts this far outside the button cancels the hold. */
const HIT_PAD = 10;

const HoldButton: React.FC<HoldButtonProps> = ({
  children = 'Hold to delete',
  onHold,
  disabled = false,
  holdTime = 1000,
  className = ''
}) => {
  const [phase, setPhaseState] = useState<Phase>('idle');
  const phaseRef = useRef<Phase>('idle');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const gesture = useRef<{ pointerId: number | null; start: number; rect: DOMRect | null }>({
    pointerId: null,
    start: 0,
    rect: null
  });
  const timers = useRef({ complete: 0 });
  const motion = useRef({ raf: 0, p: 0, from: 0, to: 0, start: 0 });
  const holdRef = useRef(onHold);
  holdRef.current = onHold;
  const hintId = useId();

  const goPhase = (next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  };

  /** Animates the fill from its current value to `to` (0 idle, 1 full). */
  const drive = (to: number, duration: number) => {
    const m = motion.current;
    cancelAnimationFrame(m.raf);
    m.from = m.p;
    m.to = to;
    m.start = performance.now();
    const step = (now: number) => {
      const t = duration > 0 ? Math.min(1, (now - m.start) / duration) : 1;
      m.p = m.from + (m.to - m.from) * t;
      buttonRef.current?.style.setProperty('--hb-p', m.p.toFixed(4));
      if (t < 1) {
        m.raf = requestAnimationFrame(step);
        return;
      }
      m.raf = 0;
      if (m.to === 1) complete();
    };
    m.raf = requestAnimationFrame(step);
  };

  const complete = () => {
    if (phaseRef.current !== 'holding') return;
    if (performance.now() - gesture.current.start < holdTime - 50) return;
    window.clearTimeout(timers.current.complete);
    phaseRef.current = 'idle';
    setPhaseState('idle');
    // Reset the fill in one step; the caller swaps the label to its busy state.
    motion.current.p = 0;
    buttonRef.current?.style.setProperty('--hb-p', '0');
    holdRef.current?.();
  };

  const begin = (): boolean => {
    if (disabled || phaseRef.current !== 'idle') return false;
    const button = buttonRef.current;
    if (!button) return false;
    gesture.current.start = performance.now();
    gesture.current.rect = button.getBoundingClientRect();
    goPhase('holding');
    drive(1, holdTime);
    timers.current.complete = window.setTimeout(complete, holdTime + 100);
    return true;
  };

  const release = () => {
    if (phaseRef.current !== 'holding') return;
    window.clearTimeout(timers.current.complete);
    gesture.current.pointerId = null;
    goPhase('idle');
    drive(0, 150);
  };
  const releaseRef = useRef(release);
  releaseRef.current = release;

  const endPointer = (e: React.PointerEvent<HTMLButtonElement>, drifted = false) => {
    if (e.pointerId !== gesture.current.pointerId) return;
    gesture.current.pointerId = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // The pointer capture may already be gone; the hold is still released.
    }
    if (drifted) {
      // A pointer that slid off the button cancels the hold outright.
      if (phaseRef.current === 'holding') {
        window.clearTimeout(timers.current.complete);
        goPhase('idle');
        drive(0, 150);
      }
      return;
    }
    release();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !e.isPrimary || gesture.current.pointerId !== null) return;
    if (!begin()) return;
    gesture.current.pointerId = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is optional; holding still works without it.
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== gesture.current.pointerId) return;
    const r = gesture.current.rect;
    if (!r) return;
    const out =
      e.clientX < r.left - HIT_PAD ||
      e.clientX > r.right + HIT_PAD ||
      e.clientY < r.top - HIT_PAD ||
      e.clientY > r.bottom + HIT_PAD;
    if (out) endPointer(e, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape') {
      release();
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) begin();
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      release();
    }
  };

  useEffect(() => {
    if (disabled) {
      window.clearTimeout(timers.current.complete);
      cancelAnimationFrame(motion.current.raf);
      phaseRef.current = 'idle';
      setPhaseState('idle');
      motion.current.p = 0;
      buttonRef.current?.style.setProperty('--hb-p', '0');
    }
  }, [disabled]);

  useEffect(() => {
    const t = timers.current;
    const m = motion.current;
    return () => {
      clearTimeout(t.complete);
      cancelAnimationFrame(m.raf);
    };
  }, []);

  const holdSeconds = Math.round(holdTime / 100) / 10;
  const cssVars = {
    '--hb-fill': 'color-mix(in srgb, var(--danger) 18%, transparent)'
  } as CSSProperties;

  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      className={`btn btn-danger hold-button relative isolate inline-grid h-10 cursor-pointer touch-manipulation place-items-center overflow-hidden rounded-md px-3 text-body font-medium whitespace-nowrap select-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 ${className}`}
      data-phase={phase}
      aria-describedby={hintId}
      style={cssVars}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => endPointer(e)}
      onPointerCancel={(e) => endPointer(e, true)}
      onLostPointerCapture={(e) => endPointer(e, true)}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') endPointer(e, true);
      }}
      onBlur={release}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 origin-left [background:var(--hb-fill)] [transform:scaleX(var(--hb-p,0))]"
      />
      <span className="relative z-10 inline-flex items-center justify-center gap-2">{children}</span>
      <span id={hintId} className="sr-only">
        Press and hold for {holdSeconds} {holdSeconds === 1 ? "second" : "seconds"} to confirm
      </span>
    </button>
  );
};

export default HoldButton;
