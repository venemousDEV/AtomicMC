'use client';

// Vendored from React Bits (https://reactbits.dev/r/LineSidebar-TS-TW).
// Local changes for AtomicMC:
// - items may be plain labels (React Bits API) or objects with icon, href,
//   count and accessible label, so the shell sidebar and instance rail can
//   keep icons, counts and real links while using the proximity effect
// - controlled `activeIndex` and optional `renderItem`
// - hover proximity and the text shift stand still when Reduce animations is on

import {
  useRef,
  useState,
  useCallback,
  useEffect,
  type CSSProperties,
  type ReactNode
} from 'react';
import { isReducedMotion } from '@/lib/motion';

type Falloff = 'linear' | 'smooth' | 'sharp';

export interface LineSidebarItem {
  label: string;
  icon?: ReactNode;
  href?: string;
  count?: ReactNode;
  ariaLabel?: string;
}

export interface LineSidebarProps {
  items?: Array<string | LineSidebarItem>;
  accentColor?: string;
  textColor?: string;
  markerColor?: string;
  showIndex?: boolean;
  showMarker?: boolean;
  proximityRadius?: number;
  maxShift?: number;
  falloff?: Falloff;
  markerLength?: number;
  markerGap?: number;
  tickScale?: number;
  scaleTick?: boolean;
  itemGap?: number;
  fontSize?: number;
  smoothing?: number;
  defaultActive?: number | null;
  activeIndex?: number | null;
  onItemClick?: (index: number, label: string) => void;
  renderItem?: (label: string, index: number, active: boolean) => ReactNode;
  ariaLabel?: string;
  className?: string;
}

const FALLOFF_CURVES: Record<Falloff, (p: number) => number> = {
  linear: p => p,
  smooth: p => p * p * (3 - 2 * p),
  sharp: p => p * p * p
};

const resolveItem = (item: string | LineSidebarItem): LineSidebarItem =>
  typeof item === 'string' ? { label: item } : item;

const LineSidebar = ({
  items = [],
  accentColor = 'var(--primary)',
  textColor = 'var(--muted-foreground)',
  markerColor = 'var(--border)',
  showIndex = false,
  showMarker = true,
  proximityRadius = 100,
  maxShift = 8,
  falloff = 'smooth',
  markerLength = 16,
  markerGap = 0,
  tickScale = 0.5,
  scaleTick = true,
  itemGap = 4,
  fontSize = 0.875,
  smoothing = 100,
  defaultActive = null,
  activeIndex: controlledActive,
  onItemClick,
  renderItem,
  ariaLabel,
  className = ''
}: LineSidebarProps) => {
  const listRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const targetsRef = useRef<number[]>([]);
  const currentRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef(0);
  const smoothingRef = useRef(smoothing);
  const [activeState, setActiveState] = useState<number | null>(defaultActive);
  const activeIndex = controlledActive !== undefined ? controlledActive : activeState;
  const activeRef = useRef<number | null>(activeIndex);
  const reducedRef = useRef(false);

  activeRef.current = activeIndex;
  smoothingRef.current = smoothing;

  // Single rAF loop that eases every item's --effect toward its target using
  // frame-rate independent exponential smoothing, so color, shift and scale
  // all move together without staggering CSS transitions.
  const runFrame = useCallback((now: number) => {
    const dt = Math.min((now - lastRef.current) / 1000, 0.05);
    lastRef.current = now;
    const tau = Math.max(smoothingRef.current, 1) / 1000;
    const k = 1 - Math.exp(-dt / tau);

    let moving = false;
    const list = itemRefs.current;
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (!el) continue;
      const isActive = activeRef.current === i;
      const hover = reducedRef.current ? 0 : targetsRef.current[i] || 0;
      const target = reducedRef.current ? (isActive ? 1 : 0) : Math.max(hover, isActive ? 1 : 0);
      const cur = currentRef.current[i] || 0;
      const next = cur + (target - cur) * k;
      const settled = Math.abs(target - next) < 0.0015;
      const value = settled ? target : next;
      currentRef.current[i] = value;
      el.style.setProperty('--effect', value.toFixed(4));
      if (!settled) moving = true;
    }

    rafRef.current = moving ? requestAnimationFrame(runFrame) : null;
  }, []);

  const startLoop = useCallback(() => {
    reducedRef.current = isReducedMotion();
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
    }
    lastRef.current = performance.now();
    rafRef.current = requestAnimationFrame(runFrame);
  }, [runFrame]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLUListElement>) => {
      const list = listRef.current;
      if (!list || isReducedMotion()) return;
      const rect = list.getBoundingClientRect();
      const pointerY = e.clientY - rect.top;
      const ease = FALLOFF_CURVES[falloff] ?? FALLOFF_CURVES.linear;
      const refs = itemRefs.current;
      for (let i = 0; i < refs.length; i++) {
        const el = refs[i];
        if (!el) continue;
        const center = el.offsetTop + el.offsetHeight / 2;
        const distance = Math.abs(pointerY - center);
        targetsRef.current[i] = ease(Math.max(0, 1 - distance / proximityRadius));
      }
      startLoop();
    },
    [falloff, proximityRadius, startLoop]
  );

  const handlePointerLeave = useCallback(() => {
    targetsRef.current = targetsRef.current.map(() => 0);
    startLoop();
  }, [startLoop]);

  const handleClick = useCallback(
    (index: number, label: string) => {
      if (controlledActive === undefined) setActiveState(index);
      onItemClick?.(index, label);
    },
    [controlledActive, onItemClick]
  );

  useEffect(() => {
    startLoop();
  }, [activeIndex, startLoop]);

  useEffect(
    () => () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    },
    []
  );

  const tickClass = showMarker
    ? `after:absolute after:left-[calc(-1*var(--marker-length)-var(--marker-gap))] after:top-[calc(100%+var(--item-gap)/2)] after:h-px after:opacity-50 after:content-[''] last:after:content-none after:[background-color:var(--marker-color)] after:[width:calc(var(--marker-length)*var(--tick-scale))] ${
        scaleTick
          ? "after:origin-left after:[transform:translateY(-50%)_scaleX(calc(0.7+var(--effect,0)*0.6))]"
          : 'after:-translate-y-1/2'
      }`
    : '';

  return (
    <nav
      aria-label={ariaLabel}
      className={`relative flex justify-start${showMarker ? ' [padding-left:calc(var(--marker-length)+var(--marker-gap))]' : ''}${className ? ` ${className}` : ''}`}
      style={
        {
          '--accent-color': accentColor,
          '--text-color': textColor,
          '--marker-color': markerColor,
          '--marker-length': `${markerLength}px`,
          '--marker-gap': `${markerGap}px`,
          '--tick-scale': tickScale,
          '--max-shift': `${maxShift}px`,
          '--item-gap': `${itemGap}px`,
          '--font-size': `${fontSize}rem`,
          '--smoothing': `${smoothing}ms`
        } as CSSProperties
      }
    >
      <ul
        ref={listRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="m-0 flex w-full list-none flex-col [gap:var(--item-gap)]"
      >
        {items.map((raw, index) => {
          const item = resolveItem(raw);
          const active = activeIndex === index;
          const inner = renderItem ? (
            renderItem(item.label, index, active)
          ) : (
            <>
              {item.icon}
              {showIndex && (
                <span className="font-mono text-[0.85em] tabular-nums [opacity:calc(0.55+var(--effect,0)*0.45)]">
                  {String(index + 1).padStart(2, '0')}
                </span>
              )}
              <span className="truncate">{item.label}</span>
              {item.count !== undefined && item.count !== null ? (
                <span className="ml-auto text-meta text-muted-foreground tabular-nums">
                  {item.count}
                </span>
              ) : null}
            </>
          );

          return (
            <li
              key={`${item.label}-${index}`}
              ref={el => {
                itemRefs.current[index] = el;
              }}
              data-line-active={active ? '' : undefined}
              onClick={() => handleClick(index, item.label)}
              className={`group/line relative before:absolute before:-inset-x-12 before:-inset-y-[6px] before:content-[''] ${tickClass}`}
            >
              {showMarker && (
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 left-[calc(-1*var(--marker-length)-var(--marker-gap))] h-px w-[length:var(--marker-length)] origin-left [background-color:color-mix(in_srgb,var(--accent-color)_calc(var(--effect,0)*100%),var(--marker-color))] [transform:translateY(-50%)_scaleX(calc(0.7+var(--effect,0)*0.5))]"
                />
              )}
              <span
                className="relative flex w-full [color:color-mix(in_srgb,var(--accent-color)_calc(var(--effect,0)*100%),var(--text-color))] [font-size:var(--font-size)] [transform:translateX(calc(var(--effect,0)*var(--max-shift)))]"
              >
                {renderItem ? (
                  inner
                ) : item.href ? (
                  <a
                    href={item.href}
                    aria-label={item.ariaLabel ?? item.label}
                    aria-current={active ? 'page' : undefined}
                    className="flex min-h-10 w-full items-center gap-3 rounded-md px-2 outline-none [color:inherit] no-underline"
                  >
                    {inner}
                  </a>
                ) : (
                  <button
                    type="button"
                    aria-label={item.ariaLabel ?? item.label}
                    aria-pressed={active}
                    className="flex min-h-10 w-full items-center gap-3 rounded-md px-2 text-left outline-none [color:inherit]"
                  >
                    {inner}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default LineSidebar;
