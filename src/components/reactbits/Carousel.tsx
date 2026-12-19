'use client';

// Vendored from React Bits (https://reactbits.dev/r/Carousel-TS-TW).
// Local changes for AtomicMC:
// - Lucide icons instead of Hugeicons; decorative icons are hidden from screen readers
// - flat token surfaces: no gradients, blur, shadows, hover filters, press scale
//   or letter spacing; text over images sits on a solid `bg-card` surface
// - ease-out tween (no spring overshoot); durations use the 100 to 300ms tokens
// - honours the in-app Reduce animations switch alongside `prefers-reduced-motion`:
//   no autoplay, no slide transform (instant swap), no animation loop
// - arrow, dot and bar controls are 40px targets

import {
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode
} from 'react';
import { ArrowLeft, ArrowRight, Command, Image as ImageIcon, Layers, MoveHorizontal, Timer } from 'lucide-react';
import { isReducedMotion, subscribeReducedMotion } from '@/lib/motion';

export interface CarouselItem {
  id?: string | number;
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  image?: string;
  alt?: string;
}

export type CarouselEntry = CarouselItem | string | ReactElement;

export interface CarouselProps {
  items?: CarouselEntry[];
  baseWidth?: number | string;
  aspectRatio?: number;
  peek?: number;
  gap?: number;
  radius?: number;
  frame?: boolean;
  effect?: 'tilt' | 'slide' | 'scale' | 'fade' | 'cube';
  indicator?: 'dots' | 'bars' | 'counter' | 'none';
  arrows?: boolean;
  autoplay?: boolean;
  autoplayDelay?: number;
  pauseOnHover?: boolean;
  loop?: boolean;
  draggable?: boolean;
  round?: boolean;
  initialIndex?: number;
  theme?: 'dark' | 'light';
  onChange?: (index: number) => void;
  className?: string;
  style?: CSSProperties;
}

type Settings = {
  count: number;
  mode: string;
  width: number;
  bleed: number;
  inset: number;
  cardWidth: number;
  span: number;
  loop: boolean;
  autoplay: boolean;
  autoplayDelay: number;
  pauseOnHover: boolean;
  draggable: boolean;
  bars: boolean;
  shade: number;
};

type Drag = {
  id: number;
  x: number;
  y: number;
  p: number;
  from: number;
  moved: boolean;
  samples: [number, number][];
};

type Engine = {
  goTo: (index: number) => void;
  step: (direction: number, auto?: boolean) => void;
  sync: () => void;
};

const ROOT =
  'group/root relative flex max-w-full box-border flex-col items-center outline-none [-webkit-tap-highlight-color:transparent]';
const ROOT_BARE = `${ROOT} gap-5`;
const ROOT_FRAMED = `${ROOT} gap-4`;
const STAGE_BASE =
  'relative box-border flex flex-col items-center gap-3 self-stretch group-focus-visible/root:outline-2 group-focus-visible/root:outline-offset-4 group-focus-visible/root:outline-[var(--carousel-ink)]';
const STAGE_PANEL = 'overflow-hidden p-2.5 [background:var(--carousel-frame)]';
const STAGE = `${STAGE_BASE} rounded-[var(--carousel-radius)]`;
const STAGE_FRAME = `${STAGE_BASE} ${STAGE_PANEL} rounded-[calc(var(--carousel-radius)+10px)]`;
const STAGE_RING = `${STAGE_BASE} ${STAGE_PANEL} rounded-full`;
// The rims are hairline borders now; the gradient highlights and shadows are gone.
const FRAME_RIM = 'pointer-events-none absolute inset-0 z-30 rounded-[inherit] border border-border';
const VIEWPORT =
  'relative touch-pan-y select-none self-stretch data-[draggable=true]:cursor-grab data-[dragging=true]:cursor-grabbing';
const SLIDE = 'group/slide absolute top-0 [backface-visibility:hidden]';
const SLIDE_OTHER = `${SLIDE} cursor-pointer`;
const CARD_BASE =
  'relative box-border h-full w-full overflow-hidden rounded-[var(--carousel-radius)] bg-card text-foreground transition-colors duration-150 ease-[var(--ease-out)]';
const CARD = `${CARD_BASE} flex flex-col items-start justify-between gap-4 p-[calc(16px*var(--carousel-scale,1))]`;
const CARD_ROUND = `${CARD_BASE} flex flex-col items-center justify-center gap-3 p-[14%] text-center`;
const CARD_CUSTOM = `${CARD_BASE} block p-0`;
const CARD_RIM = 'pointer-events-none absolute inset-0 rounded-[inherit] border border-border';
const IMAGE = 'pointer-events-none absolute inset-0 h-full w-full object-cover';
const SCRIM_BASE = 'pointer-events-none absolute inset-0 opacity-[var(--carousel-focus,1)]';
// Flat scrims (no gradient). Text over an image gets its own card surface below.
const SCRIM = `${SCRIM_BASE} bg-black/45`;
const SCRIM_ROUND = `${SCRIM_BASE} bg-black/30`;
const ICON_BASE = 'relative grid h-8 w-8 flex-none place-items-center rounded-full [&_svg]:h-4 [&_svg]:w-4';
const ICON = `${ICON_BASE} bg-muted text-foreground`;
const ICON_IMAGE = `${ICON_BASE} bg-card text-foreground`;
const TEXT = 'relative mt-auto opacity-[var(--carousel-focus,1)]';
const TEXT_ROUND = 'relative mt-0 opacity-[var(--carousel-focus,1)]';
// Text on an image sits on an opaque card surface, not on the scrim.
const TEXT_IMAGE = 'relative mt-auto rounded-[8px] bg-card px-3 py-2 text-foreground opacity-[var(--carousel-focus,1)]';
const TEXT_IMAGE_ROUND = 'relative mt-0 rounded-[8px] bg-card px-3 py-2 text-foreground opacity-[var(--carousel-focus,1)]';
const TITLE = 'text-title font-medium';
const DESCRIPTION = 'mb-0 mt-1 text-body text-muted-foreground';
const SHADE = 'pointer-events-none absolute inset-0 rounded-[var(--carousel-radius)] bg-black';
const CONTROLS = 'flex max-w-full items-center justify-center gap-3';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--carousel-ink)]';
// 40px targets. Hover and press only change colour (no scale, no filter).
const ARROW = `grid h-10 w-10 flex-none cursor-pointer place-items-center rounded-full border border-input bg-card p-0 text-foreground transition-[background-color,border-color] duration-150 ease-[var(--ease-out)] disabled:cursor-default disabled:opacity-35 enabled:hover:bg-muted enabled:active:bg-[color-mix(in_srgb,var(--foreground)_14%,transparent)] enabled:active:duration-100 ${FOCUS}`;
const DOTS = 'flex flex-wrap items-center justify-center';
const DOT = `group/dot grid h-10 w-10 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 ${FOCUS}`;
const DOT_MARK_BASE = 'h-2 w-2 rounded-full transition-[background-color,transform] duration-200 ease-[var(--ease-out)]';
const DOT_MARK = `${DOT_MARK_BASE} bg-[var(--carousel-faint)] group-hover/dot:bg-[var(--carousel-soft)]`;
const DOT_MARK_ACTIVE = `${DOT_MARK_BASE} scale-[1.2] bg-[var(--carousel-ink)]`;
const BARS = 'flex min-w-0 flex-1 gap-1.5';
const BAR = `group/bar flex h-10 flex-1 cursor-pointer items-center border-none bg-transparent p-0 ${FOCUS}`;
const BAR_TRACK =
  'relative h-[3px] w-full overflow-hidden rounded-[3px] bg-[var(--carousel-faint)] transition-colors duration-200 group-hover/bar:bg-[var(--carousel-soft)]';
const BAR_FILL = 'absolute inset-0 origin-left bg-[var(--carousel-ink)]';
const COUNTER = 'flex items-baseline gap-1.5 overflow-hidden text-secondary tabular-nums text-muted-foreground';
const COUNTER_CURRENT = 'inline-block text-foreground';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const DEFAULT_ITEMS: CarouselItem[] = [
  {
    id: 1,
    title: 'Swipe with momentum',
    description: 'Fling the cards and they glide into place.',
    icon: <MoveHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 2,
    title: 'Autoplay with a timer',
    description: 'The indicator fills up so people know what comes next.',
    icon: <Timer size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 3,
    title: 'Five transitions',
    description: 'Tilt, slide, scale, fade or turn the cards like a cube.',
    icon: <Layers size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 4,
    title: 'Keyboard friendly',
    description: 'Arrow keys, Home and End move between the cards.',
    icon: <Command size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 5,
    title: 'Bring any content',
    description: 'Pass text, images or your own components as cards.',
    icon: <ImageIcon size={16} strokeWidth={1.75} aria-hidden="true" />
  }
];

// The `theme` prop is kept for API compatibility, but both branches now use the
// same AtomicMC tokens, so the carousel follows the app's light/dark mode.
// Flat values only: no gradients, glows, shadows or hover filters. The variable
// names stay so any caller passing `--carousel-*` overrides still works.
const CAROUSEL_TOKENS: Record<string, string> = {
  '--carousel-frame': 'var(--card)',
  '--carousel-frame-edge': 'none',
  '--carousel-frame-highlight': 'none',
  '--carousel-frame-shadow': 'none',
  '--carousel-tile': 'var(--card)',
  '--carousel-tile-edge': 'none',
  '--carousel-tile-highlight': 'none',
  '--carousel-tile-shadow': 'none',
  '--carousel-ink': 'var(--foreground)',
  '--carousel-muted': 'var(--muted-foreground)',
  '--carousel-faint': 'var(--border)',
  '--carousel-soft': 'var(--muted-foreground)',
  '--carousel-badge': 'var(--muted)',
  '--carousel-hover': 'none',
  '--carousel-press': 'none'
};

const THEMES: Record<string, Record<string, string>> = {
  dark: CAROUSEL_TOKENS,
  light: CAROUSEL_TOKENS
};

const EFFECTS = ['tilt', 'slide', 'scale', 'fade', 'cube'];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const wrap = (value: number, count: number) => ((value % count) + count) % count;
const nearest = (offset: number, count: number) => wrap(offset + count / 2, count) - count / 2;

// DESIGN.md ease-out: cubic-bezier(0.16, 1, 0.3, 1). The slide tween below
// runs on requestAnimationFrame, so it needs the curve as a function.
const EASE_X1 = 0.16;
const EASE_X2 = 0.3;
const easeOutProgress = (t: number) => {
  const x = clamp(t, 0, 1);
  let lo = 0;
  let hi = 1;
  let u = x;
  for (let i = 0; i < 12; i++) {
    u = (lo + hi) / 2;
    const curveX = 3 * (1 - u) * (1 - u) * u * EASE_X1 + 3 * (1 - u) * u * u * EASE_X2 + u * u * u;
    if (curveX < x) lo = u;
    else hi = u;
  }
  // y1 = y2 = 1, so y(u) = 3u - 3u² + u³.
  return 3 * u - 3 * u * u + u * u * u;
};

const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

const edgeMask = (size: number) => {
  const stops = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map(t => [smootherstep(t).toFixed(3), (t * size).toFixed(1)]);
  const left = stops.map(([alpha, x]) => `rgba(0, 0, 0, ${alpha}) ${x}px`);
  const right = [...stops].reverse().map(([alpha, x]) => `rgba(0, 0, 0, ${alpha}) calc(100% - ${x}px)`);
  return `linear-gradient(to right, ${[...left, ...right].join(', ')})`;
};

const band = (value: number, max: number) => {
  if (value < 0) return -0.3 * (1 - Math.exp(value / 0.55));
  if (value > max) return max + 0.3 * (1 - Math.exp((max - value) / 0.55));
  return value;
};

const pose = (index: number, position: number, s: Settings) => {
  const offset = s.loop ? nearest(index - position, s.count) : index - position;
  const distance = Math.abs(offset);
  const near = Math.min(distance, 1);
  const result = {
    transform: 'none',
    opacity: 1,
    visible: true,
    layer: 10 - Math.min(9, Math.round(distance * 2)),
    shade: 0,
    focus: 1
  };
  if (s.mode === 'fade') {
    const half = Math.min(1, near * 2);
    result.visible = distance < 1;
    result.opacity = 1 - near * near * (3 - 2 * near);
    result.transform = `scale(${1 - 0.04 * near})`;
    result.focus = 1 - half * half * (3 - 2 * half);
    return result;
  }
  if (s.mode === 'cube') {
    const half = s.cardWidth / 2;
    const turn = Math.sin(Math.PI * (position - Math.floor(position)));
    result.visible = distance < 1;
    result.transform = `scale(${1 - 0.12 * turn}) translateZ(${-half}px) rotateY(${clamp(offset, -1, 1) * 90}deg) translateZ(${half}px)`;
    result.shade = near * s.shade;
    return result;
  }
  let x = offset * s.span;
  result.visible = x > -(s.inset + s.cardWidth + 2) && x < s.width + s.bleed * 2 - s.inset + 2;
  result.focus = 1 - near * near * (3 - 2 * near);
  if (s.mode === 'tilt') {
    result.visible = result.visible && distance < 1;
    result.transform = `translate3d(${x}px, 0, 0) rotateY(${-clamp(offset, -1, 1) * 90}deg)`;
  } else if (s.mode === 'scale') {
    x -= Math.sign(offset) * near * s.cardWidth * 0.06;
    result.transform = `translate3d(${x}px, 0, 0) scale(${1 - 0.12 * near})`;
    result.opacity = 1 - 0.5 * near;
  } else {
    result.transform = `translate3d(${x}px, 0, 0)`;
  }
  return result;
};

const keyOf = (item: CarouselEntry, index: number) => {
  if (isValidElement(item)) return item.key ?? index;
  if (typeof item === 'object' && item !== null && item.id != null) return item.id;
  return index;
};

// Reduced motion: no slide transform. Only the current slide is shown, so
// moving between slides is an instant swap (no easing, no rAF loop).
const reducedPose = (index: number, position: number, s: Settings) => {
  const current = s.loop ? wrap(Math.round(position), s.count) : clamp(Math.round(position), 0, s.count - 1);
  const on = index === current;
  return {
    transform: 'none',
    opacity: on ? 1 : 0,
    visible: on,
    layer: on ? 10 : 0,
    shade: 0,
    focus: on ? 1 : 0
  };
};

const Chevron = ({ flip = false }: { flip?: boolean }) => {
  const Icon = flip ? ArrowLeft : ArrowRight;
  return <Icon size={16} strokeWidth={1.75} aria-hidden="true" />;
};

const Card = ({ item, round, compact }: { item: CarouselEntry; round: boolean; compact: boolean }) => {
  if (isValidElement(item)) {
    return (
      <div className={CARD_CUSTOM}>
        {item}
        <span className={CARD_RIM} />
      </div>
    );
  }
  const {
    image,
    alt = '',
    icon: mark,
    title,
    description
  }: CarouselItem = typeof item === 'string' ? { image: item } : (item ?? {});
  const text = Boolean(title || description);
  const textClass = image
    ? round
      ? TEXT_IMAGE_ROUND
      : TEXT_IMAGE
    : round
      ? TEXT_ROUND
      : TEXT;
  return (
    <div className={round ? CARD_ROUND : CARD}>
      {image && <img className={IMAGE} src={image} alt={alt} draggable={false} decoding="async" />}
      {image && text && <span className={round ? SCRIM_ROUND : SCRIM} />}
      {mark && <span className={image ? ICON_IMAGE : ICON}>{mark}</span>}
      {text && (
        <div className={textClass}>
          {title && <div className={TITLE}>{title}</div>}
          {description && !compact && <p className={DESCRIPTION}>{description}</p>}
        </div>
      )}
      <span className={CARD_RIM} />
    </div>
  );
};

export default function Carousel({
  items = DEFAULT_ITEMS,
  baseWidth = 300,
  aspectRatio = 1.25,
  peek = 0,
  gap = 16,
  radius = 12,
  frame = true,
  effect = 'tilt',
  indicator = 'dots',
  arrows = false,
  autoplay = false,
  autoplayDelay = 3000,
  pauseOnHover = false,
  loop = false,
  draggable = true,
  round = false,
  initialIndex = 0,
  theme = 'dark',
  onChange,
  className = '',
  style
}: CarouselProps) {
  const count = items.length;
  const mode = EFFECTS.includes(effect) ? effect : 'tilt';
  const stacked = mode === 'fade' || mode === 'cube';
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const fillRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const counterRef = useRef<HTMLSpanElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const ratio = clamp(aspectRatio, 0.3, 4);
  const maxWidth =
    typeof baseWidth === 'number' && round && frame ? 20 + (baseWidth - 20) * Math.min(1, 1 / ratio) : baseWidth;
  const [width, setWidth] = useState(typeof maxWidth === 'number' ? maxWidth - (frame ? 20 : 0) : 300);
  const [active, setActive] = useState(() => clamp(Math.round(initialIndex), 0, Math.max(0, count - 1)));
  const startRef = useRef(active);
  const reportedRef = useRef(active);
  const previousRef = useRef(active);

  // Motion preference: the OS setting (or saved choice) and the in-app Reduce
  // animations switch. Subscribing re-renders when either one changes so the
  // slides snap to the instant pose and autoplay stops.
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && isReducedMotion());
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  useEffect(() => subscribeReducedMotion(setReduced), []);

  const side = stacked || (round && frame) ? 0 : clamp(peek, 0, width * 0.2);
  const slot = Math.max(40, width - side * 2);
  const diameter = frame ? slot : Math.min(slot, slot / ratio);
  const cardWidth = round ? diameter : slot;
  const cardHeight = round ? diameter : slot / ratio;
  const clipped = !frame && !stacked;
  const bleed = clipped ? Math.round(Math.min(48, cardWidth * 0.12)) : 0;
  const inset = bleed + (width - cardWidth) / 2;
  const settings: Settings = {
    count,
    mode,
    width,
    bleed,
    inset,
    cardWidth,
    span: cardWidth + Math.max(0, gap),
    loop: loop && count > 1,
    autoplay: autoplay && count > 1 && !reduced,
    autoplayDelay: Math.max(600, autoplayDelay),
    pauseOnHover,
    draggable: draggable && count > 1,
    bars: indicator === 'bars',
    shade: theme === 'light' ? 0.3 : 0.6
  };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    const viewport = viewportRef.current;
    if (!root || !stage || !viewport) return undefined;

    // True when slides should jump instead of animating: the Windows motion
    // setting, the saved choice in motion.ts, or the in-app switch.
    const prefersReduce = () =>
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) ||
      isReducedMotion() ||
      reducedRef.current;

    // The slide tween replaces the upstream spring: `p` eases from `from` to
    // `target` over `duration` ms with the design ease-out curve (no overshoot).
    const state = {
      p: startRef.current,
      from: startRef.current,
      target: startRef.current,
      started: 0,
      duration: 0,
      shown: startRef.current,
      elapsed: 0,
      hovered: false,
      focused: false,
      visible: true,
      drag: null as Drag | null,
      wheeling: false,
      wheelTimer: 0 as number,
      suppress: false,
      last: 0
    };
    let raf = 0;
    let alive = true;

    const unit = (s: Settings) => (s.mode === 'fade' || s.mode === 'cube' ? s.cardWidth : s.span);
    const limit = (s: Settings, value: number) => (s.loop ? value : clamp(value, 0, s.count - 1));

    const apply = (instant: boolean) => {
      const s = settingsRef.current;
      for (let i = 0; i < s.count; i++) {
        const slide = slideRefs.current[i];
        if (!slide) continue;
        const next = instant ? reducedPose(i, state.p, s) : pose(i, state.p, s);
        slide.style.transform = next.transform;
        slide.style.opacity = String(next.opacity);
        slide.style.visibility = next.visible ? 'visible' : 'hidden';
        slide.style.zIndex = String(next.layer);
        slide.style.setProperty('--carousel-focus', String(next.focus));
        const shade = shadeRefs.current[i];
        if (shade) shade.style.opacity = String(next.shade);
      }
      if (!s.bars) return;
      const progress = s.autoplay ? clamp(state.elapsed / s.autoplayDelay, 0, 1) : 1;
      for (let i = 0; i < s.count; i++) {
        const fill = fillRefs.current[i];
        if (fill) fill.style.transform = `scaleX(${i < state.shown ? 1 : i === state.shown ? progress : 0})`;
      }
    };

    const announce = () => {
      const s = settingsRef.current;
      if (!s.count) return;
      const index = s.loop ? wrap(Math.round(state.target), s.count) : clamp(Math.round(state.target), 0, s.count - 1);
      if (index === state.shown) return;
      state.shown = index;
      setActive(index);
    };

    const paused = (s: Settings) =>
      (s.pauseOnHover && state.hovered) ||
      state.focused ||
      Boolean(state.drag) ||
      state.wheeling ||
      !state.visible ||
      document.hidden;

    const tick = (now: number) => {
      raf = 0;
      if (!alive) return;
      const s = settingsRef.current;
      const reduced = prefersReduce();
      const dt = state.last ? Math.min(0.05, (now - state.last) / 1000) : 1 / 60;
      state.last = now;
      let busy = false;
      if (!state.drag?.moved && !state.wheeling) {
        if (reduced) {
          // No slide motion: settle on the target at once and stop looping.
          state.p = state.target;
          state.from = state.target;
          state.started = 0;
        } else if (state.started) {
          const progress = state.duration > 0 ? (now - state.started) / state.duration : 1;
          if (progress >= 1) {
            state.p = state.target;
            state.started = 0;
          } else {
            state.p = state.from + (state.target - state.from) * easeOutProgress(progress);
            busy = true;
          }
        }
        if (!busy && s.loop && s.count) {
          state.target = wrap(Math.round(state.target), s.count);
          state.p = state.target;
        }
      }
      if (s.autoplay && !reduced && !paused(s)) {
        state.elapsed += dt * 1000;
        if (state.elapsed >= s.autoplayDelay) step(1, true);
        busy = true;
      } else if (reduced) {
        state.elapsed = 0;
      }
      apply(reduced);
      if (busy) raf = requestAnimationFrame(tick);
      else state.last = 0;
    };

    const wake = () => {
      if (!raf && alive) raf = requestAnimationFrame(tick);
    };

    const moveTo = (target: number) => {
      const reduced = prefersReduce();
      const s = settingsRef.current;
      state.elapsed = 0;
      state.target = reduced && s.loop && s.count ? wrap(target, s.count) : target;
      if (reduced) {
        // Jump straight to the slide; nothing to animate.
        state.p = state.target;
        state.from = state.target;
        state.started = 0;
      } else {
        state.from = state.p;
        state.started = performance.now();
        // Only the 200ms and 300ms tokens are used for slide changes.
        state.duration = Math.abs(state.target - state.p) > 1.5 ? 300 : 200;
      }
      announce();
      apply(reduced);
      if (!reduced) wake();
    };

    const step = (direction: number, auto = false) => {
      const s = settingsRef.current;
      if (s.count < 2) return;
      let next = Math.round(state.target) + direction;
      if (!s.loop) {
        if (auto && next > s.count - 1) next = 0;
        next = clamp(next, 0, s.count - 1);
      }
      moveTo(next);
    };

    const goTo = (index: number) => {
      const s = settingsRef.current;
      if (!s.count) return;
      const goal = clamp(Math.round(index), 0, s.count - 1);
      const current = Math.round(state.target);
      moveTo(s.loop ? current + nearest(goal - wrap(current, s.count), s.count) : goal);
    };

    const onPointerDown = (event: PointerEvent) => {
      const s = settingsRef.current;
      if (!s.draggable || (event.pointerType === 'mouse' && event.button !== 0)) return;
      state.drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        p: state.p,
        from: 0,
        moved: false,
        samples: []
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      const drag = state.drag;
      if (!drag || event.pointerId !== drag.id) return;
      const s = settingsRef.current;
      if (!drag.moved) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          state.drag = null;
          return;
        }
        drag.moved = true;
        drag.x = event.clientX;
        drag.p = state.p;
        drag.from = Math.round(state.target);
        viewport.setPointerCapture?.(event.pointerId);
        viewport.dataset.dragging = 'true';
      }
      const raw = drag.p - (event.clientX - drag.x) / unit(s);
      state.p = s.loop ? raw : band(raw, s.count - 1);
      // The pointer takes over: stop the tween until the drag ends.
      state.started = 0;
      state.from = state.p;
      state.target = Math.round(limit(s, state.p));
      drag.samples.push([event.timeStamp, event.clientX]);
      if (drag.samples.length > 8) drag.samples.shift();
      announce();
      apply(prefersReduce());
    };

    const onPointerUp = (event: PointerEvent) => {
      const drag = state.drag;
      if (!drag || event.pointerId !== drag.id) return;
      state.drag = null;
      delete viewport.dataset.dragging;
      if (!drag.moved) {
        wake();
        return;
      }
      state.suppress = true;
      window.setTimeout(() => {
        state.suppress = false;
      }, 0);
      const s = settingsRef.current;
      const sample: [number, number] = drag.samples.find(([time]) => event.timeStamp - time < 90) ?? [
        event.timeStamp,
        event.clientX
      ];
      const elapsed = Math.max(16, event.timeStamp - sample[0]);
      const velocity = clamp(((sample[1] - event.clientX) / elapsed) * (1000 / unit(s)), -12, 12);
      const travelled = state.p - drag.from;
      let target = Math.round(state.p + velocity * 0.2);
      if (target === drag.from) {
        if (Math.abs(velocity) > 0.8) target += Math.sign(velocity);
        else if (Math.abs(travelled) > 0.18) target += Math.sign(travelled);
      }
      if (!s.loop) target = clamp(target, 0, s.count - 1);
      moveTo(target);
    };

    const onClickCapture = (event: MouseEvent) => {
      if (!state.suppress) return;
      event.preventDefault();
      event.stopPropagation();
      state.suppress = false;
    };

    const onWheel = (event: WheelEvent) => {
      const s = settingsRef.current;
      if (!s.draggable || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const raw = state.p + event.deltaX / unit(s);
      state.p = s.loop ? raw : clamp(raw, -0.15, s.count - 0.85);
      state.started = 0;
      state.from = state.p;
      state.wheeling = true;
      state.target = Math.round(limit(s, state.p));
      announce();
      apply(prefersReduce());
      window.clearTimeout(state.wheelTimer);
      state.wheelTimer = window.setTimeout(() => {
        state.wheeling = false;
        moveTo(Math.round(limit(settingsRef.current, state.p)));
      }, 120);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.isContentEditable) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select')) return;
      const s = settingsRef.current;
      const keys: Record<string, () => void> = {
        ArrowRight: () => step(1),
        ArrowLeft: () => step(-1),
        Home: () => goTo(0),
        End: () => goTo(s.count - 1)
      };
      if (!keys[event.key]) return;
      event.preventDefault();
      keys[event.key]();
    };

    const onEnter = () => {
      state.hovered = true;
    };

    const onLeave = () => {
      state.hovered = false;
      wake();
    };

    const onFocusIn = () => {
      try {
        state.focused = root.matches(':focus-visible') || Boolean(root.querySelector(':focus-visible'));
      } catch {
        state.focused = false;
      }
    };

    const onFocusOut = (event: FocusEvent) => {
      if (root.contains(event.relatedTarget as Node | null)) return;
      state.focused = false;
      wake();
    };

    const onVisibility = () => {
      if (document.hidden) return;
      state.last = 0;
      wake();
    };

    const resizeObserver = new ResizeObserver(entries => {
      const box = entries[entries.length - 1]?.contentRect;
      if (box) setWidth(Math.max(1, Math.round(box.width)));
    });
    resizeObserver.observe(stage);
    const visibility = new IntersectionObserver(entries => {
      state.visible = entries.some(entry => entry.isIntersecting);
      if (state.visible) wake();
    });
    visibility.observe(root);

    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', onPointerUp);
    viewport.addEventListener('pointercancel', onPointerUp);
    viewport.addEventListener('click', onClickCapture, true);
    viewport.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('keydown', onKeyDown);
    root.addEventListener('mouseenter', onEnter);
    root.addEventListener('mouseleave', onLeave);
    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
    document.addEventListener('visibilitychange', onVisibility);

    engineRef.current = {
      goTo,
      step,
      sync: () => {
        const s = settingsRef.current;
        if (!s.loop && s.count) {
          state.target = clamp(Math.round(state.target), 0, s.count - 1);
          state.p = clamp(state.p, -0.3, s.count - 0.7);
        }
        announce();
        const reduced = prefersReduce();
        apply(reduced);
        if (!reduced) wake();
      }
    };
    engineRef.current.sync();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(state.wheelTimer);
      engineRef.current = null;
      resizeObserver.disconnect();
      visibility.disconnect();
      viewport.removeEventListener('pointerdown', onPointerDown);
      viewport.removeEventListener('pointermove', onPointerMove);
      viewport.removeEventListener('pointerup', onPointerUp);
      viewport.removeEventListener('pointercancel', onPointerUp);
      viewport.removeEventListener('click', onClickCapture, true);
      viewport.removeEventListener('wheel', onWheel);
      root.removeEventListener('keydown', onKeyDown);
      root.removeEventListener('mouseenter', onEnter);
      root.removeEventListener('mouseleave', onLeave);
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    engineRef.current?.sync();
  });

  useEffect(() => {
    if (reportedRef.current === active) return;
    reportedRef.current = active;
    onChangeRef.current?.(active);
  }, [active]);

  useIsomorphicLayoutEffect(() => {
    const previous = previousRef.current;
    previousRef.current = active;
    const counter = counterRef.current;
    if (!counter?.animate || previous === active) return;
    // Reduced motion: the number swaps without sliding.
    if (
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false) ||
      isReducedMotion() ||
      reducedRef.current
    )
      return;
    const delta = loop && count > 1 ? nearest(active - previous, count) : active - previous;
    counter.animate(
      [
        { transform: `translateY(${delta > 0 ? 70 : -70}%)`, opacity: 0 },
        { transform: 'translateY(0)', opacity: 1 }
      ],
      // 200ms token with the DESIGN.md ease-out curve.
      { duration: 200, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
  }, [active, count, loop]);

  const controls = count > 1 && (indicator !== 'none' || arrows);
  const atStart = !settings.loop && active === 0;
  const atEnd = !settings.loop && active === count - 1;
  const perspective = mode === 'cube' ? `${Math.round(cardWidth * 2.6)}px` : mode === 'tilt' ? '1000px' : undefined;
  const mask = clipped ? edgeMask(inset) : undefined;

  const controlsNode = controls ? (
    <div className={CONTROLS} style={{ width: cardWidth }}>
      {arrows && (
        <button
          type="button"
          className={ARROW}
          aria-label="Previous slide"
          disabled={atStart}
          onClick={() => engineRef.current?.step(-1)}
        >
          <Chevron flip />
        </button>
      )}

      {indicator === 'dots' && (
        <div className={DOTS}>
          {items.map((_, index) => (
            <button
              key={index}
              type="button"
              className={DOT}
              aria-label={`Go to slide ${index + 1}`}
              aria-current={index === active ? 'true' : undefined}
              onClick={() => engineRef.current?.goTo(index)}
            >
              <span className={index === active ? DOT_MARK_ACTIVE : DOT_MARK} />
            </button>
          ))}
        </div>
      )}

      {indicator === 'bars' && (
        <div className={BARS}>
          {items.map((_, index) => (
            <button
              key={index}
              type="button"
              className={BAR}
              aria-label={`Go to slide ${index + 1}`}
              aria-current={index === active ? 'true' : undefined}
              onClick={() => engineRef.current?.goTo(index)}
            >
              <span className={BAR_TRACK}>
                <span
                  ref={element => {
                    fillRefs.current[index] = element;
                  }}
                  className={BAR_FILL}
                  style={{
                    transform: `scaleX(${index < active ? 1 : index === active && !settings.autoplay ? 1 : 0})`
                  }}
                />
              </span>
            </button>
          ))}
        </div>
      )}

      {indicator === 'counter' && (
        <div className={COUNTER}>
          <span ref={counterRef} className={COUNTER_CURRENT}>
            {String(active + 1).padStart(2, '0')}
          </span>
          <span>/</span>
          <span>{String(count).padStart(2, '0')}</span>
        </div>
      )}

      {arrows && (
        <button
          type="button"
          className={ARROW}
          aria-label="Next slide"
          disabled={atEnd}
          onClick={() => engineRef.current?.step(1)}
        >
          <Chevron />
        </button>
      )}
    </div>
  ) : null;
  const inside = frame && !round;

  return (
    <div
      ref={rootRef}
      className={`${frame ? ROOT_FRAMED : ROOT_BARE}${className ? ` ${className}` : ''}`}
      style={
        {
          ...(THEMES[theme] ?? THEMES.dark),
          '--carousel-radius': `${round ? 9999 : Math.max(0, radius)}px`,
          '--carousel-scale': clamp(cardWidth / 300, 0.86, 1),
          width: typeof maxWidth === 'number' ? '100%' : maxWidth,
          maxWidth: typeof maxWidth === 'number' ? maxWidth : undefined,
          ...style
        } as CSSProperties
      }
      role="region"
      aria-roledescription="carousel"
      aria-label="Carousel"
      tabIndex={0}
    >
      <div ref={stageRef} className={frame ? (round ? STAGE_RING : STAGE_FRAME) : STAGE}>
        <div
          ref={viewportRef}
          className={VIEWPORT}
          data-draggable={settings.draggable ? 'true' : undefined}
          aria-live={settings.autoplay ? 'off' : 'polite'}
          style={{
            height: cardHeight,
            marginInline: bleed ? -bleed : undefined,
            perspective,
            overflowX: clipped ? 'clip' : 'visible',
            maskImage: mask,
            WebkitMaskImage: mask
          }}
        >
          {items.map((item, index) => {
            const initial = reduced ? reducedPose(index, active, settings) : pose(index, active, settings);
            return (
              <div
                key={keyOf(item, index)}
                ref={element => {
                  slideRefs.current[index] = element;
                }}
                className={index === active ? SLIDE : SLIDE_OTHER}
                style={
                  {
                    left: inset,
                    width: cardWidth,
                    height: cardHeight,
                    transform: initial.transform,
                    opacity: initial.opacity,
                    visibility: initial.visible ? 'visible' : 'hidden',
                    zIndex: initial.layer,
                    '--carousel-focus': initial.focus
                  } as CSSProperties
                }
                data-current={index === active ? 'true' : undefined}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${count}`}
                onClick={() => {
                  if (index !== active) engineRef.current?.goTo(index);
                }}
              >
                <Card item={item} round={round} compact={round && cardWidth < 240} />
                {mode === 'cube' && (
                  <span
                    ref={element => {
                      shadeRefs.current[index] = element;
                    }}
                    className={SHADE}
                    style={{ opacity: initial.shade }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {inside && controlsNode}
        {frame && <span className={FRAME_RIM} />}
      </div>

      {!inside && controlsNode}
    </div>
  );
}
