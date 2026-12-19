'use client';

// Vendored from React Bits (https://reactbits.dev/micro/lattice-loader).
// Local changes for AtomicMC:
// - colours default to theme tokens (currentColor / --primary / --danger)
// - no glow, blur or letter-spacing; labels crossfade with opacity only
// - one fixed 1.2s cell loop using the --motion-* / --loop-* tokens
// - honours both `prefers-reduced-motion` and the in-app Reduce animations switch
// - `announce={false}` lets a parent live region own the spoken status

import React, { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

export type LatticeStatus = 'working' | 'done' | 'error';
export type LatticePatternName =
  | 'arrow'
  | 'dots'
  | 'orbit'
  | 'ripple'
  | 'snake'
  | 'spiral'
  | 'sweep'
  | 'spin'
  | 'rain'
  | 'pulse';
export type LatticeGrid = 3 | 4;

export interface LatticePattern {
  cells: (number | null)[];
  loop?: number;
  scale?: number;
  lit?: 0.25 | 0.35 | 0.45 | 0.62;
}

export interface LatticeLoaderProps {
  label?: string;
  doneLabel?: string;
  errorLabel?: string;
  status?: LatticeStatus;
  pattern?: LatticePatternName | LatticePattern;
  grid?: LatticeGrid;
  color?: string;
  doneColor?: string;
  errorColor?: string;
  cellSize?: number;
  gap?: number;
  fontSize?: number;
  idleOpacity?: number;
  showTimer?: boolean;
  elapsed?: number;
  /** When false, the component skips its own screen-reader status text. */
  announce?: boolean;
  className?: string;
  style?: CSSProperties;
}

type ResolvedPattern = { cells: (number | null)[]; loop: number; scale: number; lit?: number };

const PATTERNS: Record<LatticePatternName, Partial<Record<LatticeGrid, ResolvedPattern>>> = {
  arrow: { 3: { cells: [1, 2, 3, 0, 1, 2, 1, 2, 3], loop: 7.2, scale: 1 } },
  dots: { 3: { cells: [0, 1, 2, 0, 1, 2, 0, 1, 2], loop: 3, scale: 2.4 } },
  ripple: { 3: { cells: [2, 1, 2, 1, 0, 1, 2, 1, 2], loop: 4.8, scale: 1.5 } },
  spiral: { 3: { cells: [0, 1, 2, 7, 8, 3, 6, 5, 4], loop: 9, scale: 1.2, lit: 0.35 } },
  orbit: {
    3: { cells: [0, 1, 2, 7, null, 3, 6, 5, 4], loop: 8, scale: 1.2 },
    4: { cells: [0, 1, 2, 3, 11, null, null, 4, 10, null, null, 5, 9, 8, 7, 6], loop: 6, scale: 1.2, lit: 0.45 }
  },
  snake: {
    3: { cells: [0, 1, 2, 5, 4, 3, 6, 7, 8], loop: 9, scale: 1, lit: 0.35 },
    4: { cells: [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14, 13, 12], loop: 16, scale: 1, lit: 0.25 }
  },
  sweep: { 4: { cells: [0, 1, 2, 3, 1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 5, 6], loop: 5, scale: 1, lit: 0.45 } },
  spin: { 4: { cells: [0, 0, 1, 1, 0, 0, 1, 1, 3, 3, 2, 2, 3, 3, 2, 2], loop: 4, scale: 1.6, lit: 0.35 } },
  rain: { 4: { cells: [0, 2, 1, 3, 1, 3, 2, 4, 2, 4, 3, 5, 3, 5, 4, 6], loop: 4, scale: 1.2, lit: 0.35 } },
  pulse: { 4: { cells: [2, 1, 1, 2, 1, 0, 0, 1, 1, 0, 0, 1, 2, 1, 1, 2], loop: 2.4, scale: 2.5, lit: 0.45 } }
};
const DEFAULT_PATTERN: Record<LatticeGrid, LatticePatternName> = { 3: 'orbit', 4: 'sweep' };
const MARKS: Record<LatticeGrid, Record<'done' | 'error', number[]>> = {
  3: { done: [2, 3, 5, 7], error: [0, 2, 4, 6, 8] },
  4: { done: [7, 8, 10, 13], error: [0, 3, 5, 6, 9, 10, 12, 15] }
};

/** One cell loop; matches the app's skeleton pulse loop (--loop-skeleton). */
const LOOP_MS = 1200;

const resolvePattern = (pattern: LatticePatternName | LatticePattern, grid: LatticeGrid): ResolvedPattern => {
  if (typeof pattern === 'string') {
    const named = PATTERNS[pattern];
    return (named && named[grid]) || (PATTERNS[DEFAULT_PATTERN[grid]][grid] as ResolvedPattern);
  }
  const cells = Array.from({ length: grid * grid }, (_, i) => pattern.cells[i] ?? null);
  const max = Math.max(0, ...cells.filter(v => v != null));
  return { cells, loop: pattern.loop ?? max + 4.2, scale: pattern.scale ?? 1, lit: pattern.lit ?? 0.62 };
};

const STYLE = `
.ll-cell{
  width:var(--ll-cell);height:var(--ll-cell);
  border-radius:max(1px,calc(var(--ll-cell)*0.25));
  background:var(--ll-color);
}
.ll-run .ll-cell{opacity:var(--ll-idle);animation:lattice-on var(--ll-cycle) var(--ease-in-out) infinite}
.ll-run .ll-cell[data-lit="45"]{animation-name:lattice-on-45}
.ll-run .ll-cell[data-lit="35"]{animation-name:lattice-on-35}
.ll-run .ll-cell[data-lit="25"]{animation-name:lattice-on-25}
.ll-run .ll-cell[data-hole]{opacity:calc(var(--ll-idle)*0.47);animation:none}
@keyframes lattice-on{0%,100%{opacity:var(--ll-idle);transform:scale(0.78)}18%,42%{opacity:1;transform:scale(1)}62%{opacity:var(--ll-idle);transform:scale(0.78)}}
@keyframes lattice-on-45{0%,100%{opacity:var(--ll-idle);transform:scale(0.78)}13%,31%{opacity:1;transform:scale(1)}45%{opacity:var(--ll-idle);transform:scale(0.78)}}
@keyframes lattice-on-35{0%,100%{opacity:var(--ll-idle);transform:scale(0.78)}10%,24%{opacity:1;transform:scale(1)}35%{opacity:var(--ll-idle);transform:scale(0.78)}}
@keyframes lattice-on-25{0%,100%{opacity:var(--ll-idle);transform:scale(0.78)}7%,17%{opacity:1;transform:scale(1)}25%{opacity:var(--ll-idle);transform:scale(0.78)}}
.ll-root .ll-run{opacity:1;transition:opacity var(--motion-200) var(--ease-out)}
.ll-root[data-status="done"] .ll-run,.ll-root[data-status="error"] .ll-run{opacity:0}
.ll-root[data-status="done"] .ll-run .ll-cell,.ll-root[data-status="error"] .ll-run .ll-cell{animation-play-state:paused}
.ll-root .ll-mark{opacity:0;transform:scale(0.9);transition:opacity var(--motion-150) var(--ease-out),transform var(--motion-150) var(--ease-out)}
.ll-root[data-status="done"] .ll-mark,.ll-root[data-status="error"] .ll-mark{opacity:1;transform:none;transition-duration:var(--motion-200)}
.ll-mark .ll-cell{opacity:var(--ll-idle);transition:opacity var(--motion-200) var(--ease-out),background-color var(--motion-150) var(--ease-out)}
.ll-mark .ll-cell[data-on]{background:var(--ll-mark);opacity:1}
.ll-root .ll-label>span{opacity:0;transition:opacity var(--motion-200) var(--ease-out)}
.ll-root .ll-label>span[data-active]{opacity:1}
@media (prefers-reduced-motion:reduce){
  .ll-run .ll-cell:not([data-hole]){animation:none!important;transform:none!important;opacity:0.6!important}
  .ll-root .ll-mark,.ll-run{transform:none!important}
}
html[data-reduce-motion="true"] .ll-run .ll-cell:not([data-hole]){animation:none!important;transform:none!important;opacity:0.6!important}
html[data-reduce-motion="true"] .ll-root .ll-mark,html[data-reduce-motion="true"] .ll-run{transform:none!important}
`;

const fmt = (ds: number) =>
  ds < 600 ? `${(ds / 10).toFixed(1)}s` : `${Math.floor(ds / 600)}m ${((ds % 600) / 10).toFixed(1)}s`;
const spoken = (ds: number) =>
  ds < 600
    ? `${(ds / 10).toFixed(1)} seconds`
    : `${Math.floor(ds / 600)} minutes ${((ds % 600) / 10).toFixed(1)} seconds`;

const LatticeLoader: React.FC<LatticeLoaderProps> = ({
  label = 'Working',
  doneLabel = 'Done',
  errorLabel = 'Failed',
  status = 'working',
  pattern = 'orbit',
  grid = 3,
  color = 'currentColor',
  doneColor = 'var(--primary)',
  errorColor = 'var(--danger)',
  cellSize = 6,
  gap = 2,
  fontSize = 14,
  idleOpacity = 0.2,
  showTimer = false,
  elapsed,
  announce: withAnnouncement = true,
  className = '',
  style
}) => {
  const n: LatticeGrid = grid === 4 ? 4 : 3;
  const pat = resolvePattern(pattern, n);
  const marks = MARKS[n];
  // Each step keeps the whole loop at 1.2s whatever the pattern length.
  const d = LOOP_MS / pat.loop;

  const timerRef = useRef<HTMLSpanElement>(null);
  const dsRef = useRef(0);
  const markRef = useRef<'done' | 'error'>('done');
  const mark = status === 'working' ? markRef.current : status;
  markRef.current = mark;
  const [announce, setAnnounce] = useState(`${label}, in progress`);

  const paint = (ds: number) => {
    dsRef.current = ds;
    if (timerRef.current) timerRef.current.textContent = fmt(ds);
  };

  useLayoutEffect(() => {
    if (elapsed != null) {
      paint(Math.round(elapsed * 10));
      return undefined;
    }
    if (status !== 'working') return undefined;
    const startedAt = performance.now();
    paint(0);
    const id = setInterval(() => paint(Math.floor((performance.now() - startedAt) / 100)), 100);
    return () => clearInterval(id);
  }, [status, elapsed]);

  useEffect(() => {
    if (!withAnnouncement) return;
    if (status === 'working') setAnnounce(`${label}, in progress`);
    else setAnnounce(`${status === 'done' ? doneLabel : errorLabel}${showTimer ? ` ${spoken(dsRef.current)}` : ''}`);
  }, [status, label, doneLabel, errorLabel, showTimer, withAnnouncement]);

  useLayoutEffect(() => {
    if (showTimer) paint(dsRef.current);
  }, [showTimer]);

  return (
    <span
      role={withAnnouncement ? 'status' : undefined}
      className={`ll-root group relative inline-flex items-center leading-none [gap:calc(var(--ll-font)*0.625)] [font-size:var(--ll-font)] ${className}`}
      data-status={status}
      style={
        {
          '--ll-n': n,
          '--ll-cell': `${cellSize}px`,
          '--ll-gap': `${gap}px`,
          '--ll-font': `${fontSize}px`,
          '--ll-color': color,
          '--ll-mark': status === 'error' ? errorColor : doneColor,
          '--ll-idle': idleOpacity,
          '--ll-cycle': `${LOOP_MS}ms`,
          ...style
        } as CSSProperties
      }
    >
      <style>{STYLE}</style>
      <span className="grid shrink-0" aria-hidden="true">
        <span className="ll-run [grid-area:1/1] grid [grid-template-columns:repeat(var(--ll-n),var(--ll-cell))] [gap:var(--ll-gap)]">
          {pat.cells.map((unit, i) => (
            <span
              key={i}
              className="ll-cell"
              data-hole={unit == null ? '' : undefined}
              data-lit={pat.lit && pat.lit !== 0.62 ? Math.round(pat.lit * 100) : undefined}
              style={unit == null ? undefined : { animationDelay: `${Math.round(unit * d) - LOOP_MS * 2}ms` }}
            />
          ))}
        </span>
        <span className="ll-mark [grid-area:1/1] grid origin-center [grid-template-columns:repeat(var(--ll-n),var(--ll-cell))] [gap:var(--ll-gap)]">
          {pat.cells.map((_, i) => (
            <span key={i} className="ll-cell" data-on={marks[mark].includes(i) ? '' : undefined} />
          ))}
        </span>
      </span>
      <span className="ll-label inline-grid font-medium" aria-hidden="true">
        <span className="[grid-area:1/1] self-center whitespace-nowrap" data-active={status === 'working' ? '' : undefined}>
          {label}
        </span>
        <span className="[grid-area:1/1] self-center whitespace-nowrap" data-active={status === 'done' ? '' : undefined}>
          {doneLabel}
        </span>
        <span className="[grid-area:1/1] self-center whitespace-nowrap" data-active={status === 'error' ? '' : undefined}>
          {errorLabel}
        </span>
      </span>
      {showTimer ? (
        <span
          ref={timerRef}
          className="rounded-md px-[0.5em] py-[0.32em] font-mono text-meta tabular-nums whitespace-nowrap opacity-75"
          aria-hidden="true"
        >
          0.0s
        </span>
      ) : null}
      {withAnnouncement ? <span className="sr-only">{announce}</span> : null}
    </span>
  );
};

export default LatticeLoader;
