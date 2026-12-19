import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import {
  Boxes,
  Cog,
  Heart,
  Info,
  LayoutGrid,
  LoaderCircle,
  MousePointerClick,
  Package,
  Play,
  Plus,
  Settings,
  Square,
  UserRound,
} from "lucide-react";
import { EASE_OUT, staggerParent } from "../lib/motion";
import { MockTile, MockTitleBar } from "./mockups/MockWindow";

type Phase = "ready" | "launching" | "running";

const STAGES = ["Checking Java…", "Verifying files…", "Starting game…"];
const LAUNCH_MS = 1800;

const innerStagger = staggerParent(0.045, 0.16);
const innerItem = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE_OUT } },
};

const SIDEBAR_ITEMS = [
  { label: "Instances", icon: LayoutGrid, active: true },
  { label: "Accounts", icon: UserRound, active: false },
  { label: "Settings", icon: Settings, active: false },
  { label: "About", icon: Info, active: false },
];

const INSTANCES = [
  { name: "Skyforge", meta: "1.21.4 · Fabric", tint: 1 as const, icon: Boxes },
  { name: "Create: Above", meta: "1.20.1 · Quilt", tint: 4 as const, icon: Cog },
  { name: "Hardcore SMP", meta: "1.21.1 · Fabric", tint: 5 as const, icon: Heart },
  { name: "Vanilla 1.8.9", meta: "1.8.9 · Vanilla", tint: 3 as const, icon: Package },
];

function formatClock(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * The hero launcher window. It looks like the real app, and its Play button
 * runs a short simulated launch: Ready -> Launching -> Running -> Ready.
 * Only the Play / Stop button is interactive and exposed to screen readers;
 * everything else is decorative and hidden from assistive technology.
 */
export function LauncherMockup() {
  const reduceMotion = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("ready");
  const [stage, setStage] = useState(0);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };

  // Always clear pending launch timers when the mockup unmounts.
  useEffect(() => clearTimers, []);

  // Ticking clock while the simulated game is running.
  useEffect(() => {
    if (phase !== "running") return;
    setSeconds(0);
    const interval = window.setInterval(() => {
      setSeconds((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase]);

  const startLaunch = () => {
    clearTimers();
    setHasPlayed(true);
    // With reduced motion there is no launch animation: jump to Running.
    if (reduceMotion) {
      setPhase("running");
      return;
    }
    setStage(0);
    setPhase("launching");
    timers.current.push(window.setTimeout(() => setStage(1), LAUNCH_MS * 0.33));
    timers.current.push(window.setTimeout(() => setStage(2), LAUNCH_MS * 0.66));
    timers.current.push(window.setTimeout(() => setPhase("running"), LAUNCH_MS));
  };

  const stopLaunch = () => {
    clearTimers();
    setPhase("ready");
    setSeconds(0);
  };

  const isRunning = phase === "running";
  const isLaunching = phase === "launching";

  return (
    <div
      role="group"
      aria-label="Interactive preview of the AtomicMC launcher"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div aria-hidden="true">
        <MockTitleBar />
      </div>

      <div className="flex bg-background">
        {/* Sidebar — hidden on narrow viewports where the window is small. */}
        <m.div
          aria-hidden="true"
          variants={innerStagger}
          className="hidden w-[164px] flex-none flex-col gap-1 border-r border-border bg-sidebar p-3 sm:flex"
        >
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <m.span
                key={item.label}
                variants={innerItem}
                className={`flex h-9 items-center gap-2.5 rounded-md px-3 text-meta font-medium ${
                  item.active
                    ? "bg-muted text-foreground"
                    : "text-sidebar-muted"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${item.active ? "text-primary" : ""}`}
                  strokeWidth={1.75}
                />
                {item.label}
              </m.span>
            );
          })}
          <m.span
            variants={innerItem}
            className="mt-6 flex items-center gap-2.5 rounded-md p-1.5"
          >
            <MockTile tint={2} className="h-7 w-7 rounded-md text-meta font-semibold">
              A
            </MockTile>
            <span className="min-w-0">
              <span className="block truncate text-meta font-medium text-foreground">
                Alex
              </span>
              <span className="block text-meta text-sidebar-muted">Offline</span>
            </span>
          </m.span>
        </m.div>

        {/* Main panel */}
        <m.div
          variants={innerStagger}
          className="min-w-0 flex-1 p-2.5 sm:p-4"
        >
          <m.div
            variants={innerItem}
            aria-hidden="true"
            className="mb-3 flex items-center justify-between gap-2"
          >
            <span className="text-base font-medium sm:text-lg">Instances</span>
            <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-meta font-medium text-foreground">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Create instance
            </span>
          </m.div>

          {/* Continue playing strip: the only interactive part of the mockup. */}
          <m.div
            variants={innerItem}
            data-tint={1}
            className="tint-strip relative flex items-center gap-2 overflow-hidden rounded-lg border border-border p-2.5 sm:gap-3 sm:p-3"
          >
            <MockTile
              tint={1}
              className="h-9 w-9 rounded-lg sm:h-10 sm:w-10"
            >
              <Boxes className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </MockTile>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm leading-5 font-medium">Skyforge</p>
              <div
                className="mt-0.5 flex h-5 items-center text-meta text-muted-foreground"
                aria-live="polite"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isLaunching ? (
                    <m.span
                      key={`stage-${stage}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15, ease: EASE_OUT }}
                      className="truncate"
                    >
                      {STAGES[stage]}
                    </m.span>
                  ) : isRunning ? (
                    <m.span
                      key="running"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15, ease: EASE_OUT }}
                      className="flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <span
                        className="status-dot-live h-1.5 w-1.5 rounded-full bg-primary"
                        aria-hidden="true"
                      />
                      Running · {formatClock(seconds)}
                    </m.span>
                  ) : (
                    <m.span
                      key="ready"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15, ease: EASE_OUT }}
                      className="truncate"
                    >
                      Minecraft 1.21.4 · Fabric
                    </m.span>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {isRunning ? (
              <button
                type="button"
                onClick={stopLaunch}
                className="btn btn-secondary h-9 min-w-[116px] shrink-0 px-2.5"
                aria-label="Stop Skyforge — interactive demo"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Stop game
              </button>
            ) : (
              <button
                type="button"
                onClick={startLaunch}
                disabled={isLaunching}
                className="btn btn-primary h-9 min-w-[116px] shrink-0 px-2.5"
                aria-label={
                  isLaunching
                    ? "Launching Skyforge — interactive demo"
                    : "Play Skyforge — interactive demo"
                }
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isLaunching ? (
                    <m.span
                      key="launching"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15, ease: EASE_OUT }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <LoaderCircle
                        className="spinner h-4 w-4"
                        aria-hidden="true"
                      />
                      Launching
                    </m.span>
                  ) : (
                    <m.span
                      key="play"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15, ease: EASE_OUT }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <Play
                        className="h-4 w-4 fill-current"
                        aria-hidden="true"
                      />
                      Play
                    </m.span>
                  )}
                </AnimatePresence>
              </button>
            )}

            {/* Progress bar fills left to right while "launching". */}
            {isLaunching ? (
              <m.span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-1 origin-left bg-primary"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: LAUNCH_MS / 1000, ease: EASE_OUT }}
              />
            ) : null}
          </m.div>

          {/* "Try it" hint reserves its height so nothing jumps when it leaves. */}
          <div className="flex h-6 items-center justify-end" aria-hidden="true">
            <AnimatePresence>
              {!hasPlayed ? (
                <m.p
                  key="hint"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: { delay: 1, duration: 0.3 } }}
                  exit={{ opacity: 0, transition: { duration: 0.15 } }}
                  className="flex items-center gap-1.5 text-meta text-muted-foreground"
                >
                  <MousePointerClick className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Try it — click Play
                </m.p>
              ) : null}
            </AnimatePresence>
          </div>

          {/* Instance cards (decorative) */}
          <m.div
            variants={innerItem}
            aria-hidden="true"
            className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4"
          >
            {INSTANCES.map((instance, index) => {
              const Icon = instance.icon;
              const active = index === 0 && isRunning;
              return (
                <div
                  key={instance.name}
                  className={`rounded-lg border bg-card p-2 transition-colors duration-150 sm:p-2.5 ${
                    active ? "border-primary" : "border-border"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <MockTile
                      tint={instance.tint}
                      className="h-8 w-8 rounded-lg sm:h-9 sm:w-9"
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </MockTile>
                    {active ? (
                      <span className="status-dot-live h-2 w-2 rounded-full bg-primary" />
                    ) : (
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-muted text-muted-foreground">
                        <Play className="h-3 w-3 fill-current" />
                      </span>
                    )}
                  </div>
                  <p className="truncate text-meta leading-5 font-medium">
                    {instance.name}
                  </p>
                  <p className="truncate text-meta text-muted-foreground">
                    {active ? "Running" : instance.meta}
                  </p>
                </div>
              );
            })}
          </m.div>
        </m.div>
      </div>
    </div>
  );
}
