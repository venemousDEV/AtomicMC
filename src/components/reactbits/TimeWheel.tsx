'use client';

// Vendored from React Bits (https://reactbits.dev/r/TimeWheel-TS-TW).
// Local changes for AtomicMC:
// - token defaults (`--card`, `--muted`, `--foreground`) and a hairline
//   border with no drop shadows or letter spacing
// - snap motion has no bounce; honours the in-app Reduce animations switch
//   alongside `prefers-reduced-motion` (the wheel jumps to the value)
// - new optional `options` prop turns the wheel into a single list picker
//   (e.g. jump to a day); `value`/`onChange` then hold the chosen label

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent
} from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionValue
} from 'motion/react';
import { isReducedMotion } from '@/lib/motion';

export interface TimeWheelProps {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** When given, one wheel lists these labels instead of the hour/minute wheels. */
  options?: readonly string[];
  format?: '12h' | '24h';
  minuteStep?: number;
  rowHeight?: number;
  visibleRows?: 3 | 5 | 7;
  fontSize?: number;
  inertia?: number;
  settle?: number;
  surfaceColor?: string;
  selectionColor?: string;
  inkColor?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

const wrap = (n: number, count: number) => ((n % count) + count) % count;
const pad = (n: number) => String(n).padStart(2, '0');
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

export default function TimeWheel({
  value,
  defaultValue = '09:41',
  onChange,
  options,
  format = '12h',
  minuteStep = 1,
  rowHeight = 40,
  visibleRows = 5,
  fontSize = 22,
  inertia = 0.15,
  settle = 0.32,
  surfaceColor = 'var(--card)',
  selectionColor = 'var(--muted)',
  inkColor = 'var(--foreground)',
  disabled = false,
  ariaLabel = 'Time',
  className = ''
}: TimeWheelProps) {
  const [local, setLocal] = useState(defaultValue);
  const list = options !== undefined && options.length > 0;
  const [hours, minutes] = (list ? '00:00' : (value ?? local)).split(':').map(Number);
  const hour = clamp(Math.trunc(hours) || 0, 0, 23);
  const step = clamp(Math.round(minuteStep), 1, 59);
  const minute = clamp(Math.round((minutes || 0) / step), 0, Math.floor(59 / step)) * step;
  const twelve = format === '12h';
  const wheel = { height: clamp(rowHeight, 28, 72), rows: visibleRows, inertia, settle, disabled };
  const listIndex = list
    ? clamp(options.indexOf(value ?? local), 0, options.length - 1)
    : 0;
  const change = (h: number, m: number) => {
    const next = `${pad(h)}:${pad(m)}`;
    if (value === undefined) setLocal(next);
    onChange?.(next);
  };
  const pick = (i: number) => {
    const next = options ? options[i] : undefined;
    if (next === undefined) return;
    if (value === undefined) setLocal(next);
    onChange?.(next);
  };
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`relative isolate box-border flex max-w-full select-none items-center overflow-hidden rounded-[12px] border border-border py-1.5 px-3 [font-family:inherit] font-medium leading-none tabular-nums ${className}`}
      style={
        {
          height: wheel.height * visibleRows + 12,
          width: list ? 160 : twelve ? 252 : 188,
          background: surfaceColor,
          color: inkColor,
          fontSize,
          opacity: disabled ? 0.5 : 1
        } as CSSProperties
      }
    >
      <div
        className="pointer-events-none absolute inset-x-2 rounded-[8px]"
        style={{ height: wheel.height, background: selectionColor }}
      />
      {list ? (
        <Wheel
          {...wheel}
          label={ariaLabel}
          count={options.length}
          index={listIndex}
          text={i => options[i]}
          change={pick}
          bounded
        />
      ) : (
        <>
      <Wheel
        {...wheel}
        label="Hour"
        count={twelve ? 12 : 24}
        index={twelve ? hour % 12 : hour}
        text={i => pad(twelve && i === 0 ? 12 : i)}
        change={i => change(i + (twelve && hour >= 12 ? 12 : 0), minute)}
      />
      <span aria-hidden="true" className="relative pb-[3px] opacity-60">
        :
      </span>
      <Wheel
        {...wheel}
        label="Minute"
        count={Math.ceil(60 / step)}
        index={minute / step}
        text={i => pad(i * step)}
        change={i => change(hour, i * step)}
      />
      {twelve && (
        <Wheel
          {...wheel}
          label="Period"
          count={2}
          index={hour >= 12 ? 1 : 0}
          text={i => (i ? 'PM' : 'AM')}
          change={i => change((hour % 12) + i * 12, minute)}
          bounded
        />
      )}
        </>
      )}
    </div>
  );
}

interface WheelProps {
  label: string;
  index: number;
  count: number;
  text: (i: number) => string;
  change: (i: number) => void;
  rows: number;
  height: number;
  inertia: number;
  settle: number;
  disabled: boolean;
  bounded?: boolean;
}
function Wheel({
  label,
  index,
  count,
  text,
  change,
  rows,
  height,
  inertia,
  settle,
  disabled,
  bounded = false
}: WheelProps) {
  const reduced = useReducedMotion() || isReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const position = useMotionValue(index);
  const [center, setCenter] = useState(index);
  const drag = useRef<{ id: number; start: number; from: number; last: number; at: number; velocity: number } | null>(
    null
  );
  const wheelDelta = useRef(0);
  const wheelAt = useRef(0);
  useMotionValueEvent(position, 'change', v => setCenter(Math.round(v)));
  const valid = (n: number) => (bounded ? clamp(n, 0, count - 1) : wrap(n, count));
  const target = useCallback(
    (n: number) => (bounded ? n : position.get() + wrap(n - position.get() + count / 2, count) - count / 2),
    [bounded, count, position]
  );
  const snap = useCallback(
    (n: number) => {
      if (reduced || settle <= 0) position.jump(n);
      else animate(position, n, { type: 'spring', duration: settle, bounce: 0 });
    },
    [position, reduced, settle]
  );
  useLayoutEffect(() => {
    if (disabled) drag.current = null;
    if (!drag.current) snap(target(index));
  }, [index, target, snap, disabled]);
  const choose = (n: number) => {
    const next = valid(Math.round(n));
    if (next !== index) change(next);
    snap(target(index));
  };
  useEffect(() => {
    const el = root.current;
    if (!el || disabled) return;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY || drag.current) return;
      e.preventDefault();
      if (e.timeStamp - wheelAt.current > 130) wheelDelta.current = 0;
      wheelAt.current = e.timeStamp;
      wheelDelta.current += e.deltaY * (e.deltaMode === 0 ? 1 : height);
      if (Math.abs(wheelDelta.current) >= height * 0.65) {
        choose(index + Math.sign(wheelDelta.current));
        wheelDelta.current = 0;
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  const keyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const steps: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      PageDown: index + 5,
      PageUp: index - 5,
      Home: 0,
      End: count - 1
    };
    if (!Object.prototype.hasOwnProperty.call(steps, e.key)) return;
    e.preventDefault();
    drag.current = null;
    choose(steps[e.key]);
  };
  const end = (e: PointerEvent<HTMLDivElement>, cancel = false) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (cancel || disabled) {
      snap(target(index));
      return;
    }
    if (Math.abs(d.start - e.clientY) < 4) {
      const rect = e.currentTarget.getBoundingClientRect();
      const offset = ((e.clientY - rect.top - rect.height / 2) / rect.height) * rows;
      choose(d.from + offset);
    } else {
      const carry =
        reduced || e.timeStamp - d.at > 85
          ? 0
          : clamp(d.velocity * inertia, -Math.min(count / 2 - 0.1, 7), Math.min(count / 2 - 0.1, 7));
      choose(position.get() + carry);
    }
  };
  return (
    <div
      className="relative h-full min-w-0 flex-1 touch-none cursor-grab active:cursor-grabbing aria-disabled:cursor-not-allowed overflow-hidden rounded-[14px] [-webkit-tap-highlight-color:transparent] outline-offset-[-3px] focus-visible:[outline:1px_solid_color-mix(in_srgb,currentColor_32%,transparent)]"
      role="spinbutton"
      aria-label={label}
      aria-valuemin={label === 'Hour' && count === 12 ? 1 : 0}
      aria-valuemax={label === 'Hour' && count === 12 ? 12 : bounded ? count - 1 : Number(text(count - 1)) || undefined}
      aria-valuenow={bounded ? index : Number(text(index)) || undefined}
      aria-valuetext={text(index)}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      ref={root}
      onKeyDown={keyDown}
      onPointerDown={e => {
        if (disabled || !e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        position.stop();
        drag.current = {
          id: e.pointerId,
          start: e.clientY,
          last: e.clientY,
          from: position.get(),
          at: e.timeStamp,
          velocity: 0
        };
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || disabled || d.id !== e.pointerId) return;
        const pitch = e.currentTarget.getBoundingClientRect().height / rows;
        const next = d.from + (d.start - e.clientY) / pitch;
        const interval = Math.max(8, e.timeStamp - d.at);
        const speed = (((d.last - e.clientY) / pitch) * 1000) / interval;
        d.velocity = interval > 90 ? 0 : d.velocity * 0.45 + speed * 0.55;
        d.at = e.timeStamp;
        d.last = e.clientY;
        position.set(bounded ? clamp(next, -0.18, count - 0.82) : next);
      }}
      onPointerUp={e => end(e)}
      onLostPointerCapture={e => end(e, true)}
    >
      {Array.from({ length: rows + 4 }, (_, i) => {
        const slot = center + i - Math.floor(rows / 2) - 2;
        if (bounded && (slot < 0 || slot >= count)) return null;
        return <Tick key={slot} slot={slot} position={position} rows={rows} height={height} text={text(valid(slot))} />;
      })}
    </div>
  );
}

function Tick({
  position,
  slot,
  rows,
  height,
  text
}: {
  position: MotionValue<number>;
  slot: number;
  rows: number;
  height: number;
  text: string;
}) {
  const transform = useTransform(() => {
    const angle = clamp((slot - position.get()) / (rows * 0.49), -1.6, 1.6);
    return `translateY(${Math.sin(angle) * height * rows * 0.49}px) scale(${0.81 + 0.19 * Math.cos(angle)}) rotateX(${-angle * 47}deg)`;
  });
  const opacity = useTransform(() =>
    Math.pow(Math.max(0, 1 - Math.abs(slot - position.get()) / (rows / 2 + 0.4)), 1.6)
  );
  return (
    <motion.span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-1/2 grid place-items-center"
      style={{ height, marginTop: -height / 2, transform, opacity }}
    >
      {text}
    </motion.span>
  );
}
