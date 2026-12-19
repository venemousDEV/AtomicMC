'use client';

// Vendored from React Bits (https://reactbits.dev/r/FlipCard-TS-TW).
// Local changes for AtomicMC:
// - token defaults (`--card`, `--foreground`) and hairline borders instead of
//   inset shadows; no drop shadow, blur, glare or hover scale
// - tilt and sheen springs are removed; the flip uses a 300ms ease-out tween
//   and honours the in-app Reduce animations switch alongside
//   `prefers-reduced-motion` (instant swap, no dragging)
// - `width` and `height` accept CSS lengths as well as pixels

import React, {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode
} from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { isReducedMotion, REDUCE_MOTION_CHANGED_EVENT } from '@/lib/motion';

export type FlipCardAxis = 'x' | 'y';

export interface FlipCardProps {
  front?: ReactNode;
  back?: ReactNode;
  flipped?: boolean;
  defaultFlipped?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  axis?: FlipCardAxis;
  flipOnClick?: boolean;
  draggable?: boolean;
  dragDistance?: number;
  perspective?: number;
  width?: number | string;
  height?: number | string;
  radius?: number;
  background?: string;
  color?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

interface Grip {
  id: number;
  x: number;
  y: number;
  base: number;
  moved: boolean;
  slop: number;
}

const SLOP = { fine: 4, coarse: 8 };
const FLIP_MS = 0.3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const snap = (deg: number) => Math.round(deg / 180) * 180;
const isBack = (deg: number) => Math.abs(Math.round(deg / 180)) % 2 === 1;
const length = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);

const FlipCard: React.FC<FlipCardProps> = ({
  front = null,
  back = null,
  flipped,
  defaultFlipped = false,
  onFlipChange,
  axis = 'y',
  flipOnClick = true,
  draggable = true,
  dragDistance = 0,
  perspective = 1100,
  width = 300,
  height = 400,
  radius = 22,
  background = 'var(--card)',
  color = 'var(--foreground)',
  disabled = false,
  ariaLabel = 'Flip card',
  className = ''
}) => {
  const osReduce = useReducedMotion();
  const [appReduce, setAppReduce] = useState(() => isReducedMotion());
  const reduce = Boolean(osReduce) || appReduce;
  const controlled = flipped !== undefined;
  const [inner, setInner] = useState(defaultFlipped);
  const [dragging, setDragging] = useState(false);
  const shown = controlled ? flipped : inner;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const rootRef = useRef<HTMLDivElement>(null);
  const grip = useRef<Grip | null>(null);
  const target = useRef(shown ? 180 : 0);
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;

  const turn = useMotionValue(shown ? 180 : 0);

  // Follow the in-app Reduce animations switch while the card is mounted.
  useEffect(() => {
    const update = () => setAppReduce(isReducedMotion());
    update();
    window.addEventListener(REDUCE_MOTION_CHANGED_EVENT, update);
    return () => window.removeEventListener(REDUCE_MOTION_CHANGED_EVENT, update);
  }, []);

  const settle = (to: number, instant: boolean) => {
    target.current = to;
    if (instant || reduceRef.current) turn.jump(to);
    else animate(turn, to, { type: 'tween', duration: FLIP_MS, ease: 'easeOut' });
    const next = isBack(to);
    if (next === shownRef.current) return;
    shownRef.current = next;
    if (!controlled) setInner(next);
    onFlipChange?.(next);
  };
  const flip = (instant: boolean) => {
    const base = target.current;
    settle(isBack(base) ? base - 180 : base + 180, instant);
  };

  useEffect(() => {
    if (!controlled || isBack(target.current) === flipped) return;
    const base = target.current;
    target.current = isBack(base) ? base - 180 : base + 180;
    if (reduceRef.current) turn.jump(target.current);
    else animate(turn, target.current, { type: 'tween', duration: FLIP_MS, ease: 'easeOut' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipped]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0 || grip.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is not available for every pointer type.
    }
    grip.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      base: turn.get(),
      moved: false,
      slop: e.pointerType === 'touch' ? SLOP.coarse : SLOP.fine
    };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = grip.current;
    if (!g || g.id !== e.pointerId) return;
    const d = axis === 'x' ? e.clientY - g.y : e.clientX - g.x;
    if (!g.moved) {
      if (Math.abs(d) < g.slop || !draggable || reduce) return;
      g.moved = true;
      setDragging(true);
    }
    const bounds = e.currentTarget.getBoundingClientRect();
    const span = dragDistance > 0 ? dragDistance : Math.max(1, axis === 'x' ? bounds.height : bounds.width);
    const deg = g.base + (axis === 'x' ? -1 : 1) * (d / span) * 180;
    turn.set(deg);
  };
  const release = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = grip.current;
    if (!g || g.id !== e.pointerId) return;
    grip.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Already released.
    }
    setDragging(false);
    if (!g.moved) {
      if (!cancelled && flipOnClick) flip(false);
      else settle(target.current, false);
      return;
    }
    const here = turn.get();
    const to = cancelled ? target.current : clamp(snap(here), snap(here) - 180, snap(here) + 180);
    settle(to, false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (!e.repeat) flip(false);
  };
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!disabled && e.detail === 0) flip(false);
  };

  const face =
    'absolute inset-0 overflow-hidden [border-radius:var(--fc-radius)] [background:var(--fc-bg)] border border-border [color:var(--fc-ink)] [backface-visibility:hidden] [-webkit-backface-visibility:hidden] [&_img]:[-webkit-user-drag:none]';

  return (
    <div
      ref={rootRef}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-pressed={shown}
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      className={`group relative inline-block max-w-full cursor-pointer touch-pan-y select-none focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-[color-mix(in_srgb,var(--fc-ink)_46%,transparent)] [width:var(--fc-w)] [height:var(--fc-h)] [border-radius:var(--fc-radius)] [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] data-[axis=x]:touch-pan-x data-[draggable]:cursor-grab data-[dragging]:cursor-grabbing data-[disabled]:cursor-default data-[disabled]:opacity-60 ${className}`}
      data-axis={axis}
      data-draggable={draggable && !disabled && !reduce ? '' : undefined}
      data-dragging={dragging ? '' : undefined}
      data-disabled={disabled ? '' : undefined}
      data-fade={reduce ? (shown ? 'back' : 'front') : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={e => release(e, false)}
      onPointerCancel={e => release(e, true)}
      onLostPointerCapture={e => release(e, true)}
      onKeyDown={onKeyDown}
      onClick={onClick}
      onDragStart={e => e.preventDefault()}
      style={
        {
          '--fc-w': length(width),
          '--fc-h': length(height),
          '--fc-radius': `${radius}px`,
          '--fc-bg': background,
          '--fc-ink': color
        } as CSSProperties
      }
    >
      {reduce ? (
        <div className="relative h-full w-full [border-radius:var(--fc-radius)] [background:var(--fc-bg)] [color:var(--fc-ink)]">
          <div className={`${face} ${shown ? 'opacity-0' : 'opacity-100'}`} aria-hidden={shown} inert={shown}>
            {front}
          </div>
          <div className={`${face} ${shown ? 'opacity-100' : 'opacity-0'}`} aria-hidden={!shown} inert={!shown}>
            {back}
          </div>
        </div>
      ) : (
        <motion.div
          className="absolute inset-0 [transform-style:preserve-3d]"
          style={
            {
              transformPerspective: perspective,
              rotateX: axis === 'x' ? turn : 0,
              rotateY: axis === 'y' ? turn : 0
            } as unknown as CSSProperties
          }
        >
          <div className={face} aria-hidden={shown} inert={shown}>
            {front}
          </div>
          <div
            className={`${face} ${axis === 'x' ? '[transform:rotateX(180deg)]' : '[transform:rotateY(180deg)]'}`}
            aria-hidden={!shown}
            inert={!shown}
          >
            {back}
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default FlipCard;
