import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, m } from "motion/react";
import { useReducedMotion } from "../hooks/useReducedMotion";
import {
  Boxes,
  Check,
  Cog,
  Heart,
  Info,
  KeyRound,
  LayoutGrid,
  LoaderCircle,
  MousePointerClick,
  Package,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Square,
  UserRound,
} from "lucide-react";
import { EASE_OUT, staggerParent } from "../lib/motion";
import { LogoMark } from "./Logo";
import { MockTile, MockTitleBar, Toggle } from "./mockups/MockWindow";
import { useMockTimers } from "./mockups/useMockTimers";

type Section = "instances" | "accounts" | "settings" | "about";
type Tint = 1 | 2 | 3 | 4 | 5 | 6;
type AccountKind = "offline" | "elyby";
type UpdateState = "idle" | "checking" | "done";

type Instance = {
  id: string;
  name: string;
  meta: string;
  tint: Tint;
  icon: typeof Boxes;
};

const STAGES = ["Checking Java…", "Verifying files…", "Starting game…"];
const LAUNCH_MS = 1800;
const UPDATE_MS = 700;
const MEMORY_OPTIONS = [2, 4, 6, 8];
const NEW_TINTS: Tint[] = [2, 6, 1, 4, 5, 3];

const innerStagger = staggerParent(0.045, 0.16);
const innerItem = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE_OUT } },
};

const SIDEBAR_ITEMS: { id: Section; label: string; icon: typeof LayoutGrid }[] = [
  { id: "instances", label: "Instances", icon: LayoutGrid },
  { id: "accounts", label: "Accounts", icon: UserRound },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "about", label: "About", icon: Info },
];

const SECTION_TITLES: Record<Section, string> = {
  instances: "Instances",
  accounts: "Accounts",
  settings: "Settings",
  about: "About",
};

const INITIAL_INSTANCES: Instance[] = [
  { id: "skyforge", name: "Skyforge", meta: "1.21.4 · Fabric", tint: 1, icon: Boxes },
  { id: "create-above", name: "Create: Above", meta: "1.20.1 · Quilt", tint: 4, icon: Cog },
  { id: "hardcore-smp", name: "Hardcore SMP", meta: "1.21.1 · Fabric", tint: 5, icon: Heart },
  { id: "vanilla-189", name: "Vanilla 1.8.9", meta: "1.8.9 · Vanilla", tint: 3, icon: Package },
];

function formatClock(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * The hero launcher window. It looks like the real app and its panels work:
 * pick an instance, launch or stop it, create a new one, switch sections,
 * change memory, toggle settings, switch account type or check for updates.
 * All launches and checks are simulated in the browser.
 */
export function LauncherMockup() {
  const reduceMotion = useReducedMotion();
  const { after, clear } = useMockTimers();
  const [section, setSection] = useState<Section>("instances");
  const [instances, setInstances] = useState(INITIAL_INSTANCES);
  const [selectedId, setSelectedId] = useState(INITIAL_INSTANCES[0].id);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [stage, setStage] = useState(0);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [memoryByInstance, setMemoryByInstance] = useState<Record<string, number>>({});
  const [keepOpen, setKeepOpen] = useState(true);
  const [snapshotsOn, setSnapshotsOn] = useState(true);
  const [account, setAccount] = useState<AccountKind>("offline");
  const [updateState, setUpdateState] = useState<UpdateState>("idle");
  const nextId = useRef(1);

  const selectedInstance =
    instances.find((instance) => instance.id === selectedId) ?? instances[0];
  const SelectedIcon = selectedInstance.icon;
  const memoryGb = memoryByInstance[selectedInstance.id] ?? 4;
  const isLaunching = launchingId === selectedInstance.id;
  const isRunning = runningId === selectedInstance.id;
  const online = account === "elyby";

  // Ticking clock while a simulated game is running.
  useEffect(() => {
    if (!runningId) return;
    setSeconds(0);
    const interval = window.setInterval(() => {
      setSeconds((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [runningId]);

  const stopLaunch = () => {
    clear();
    setLaunchingId(null);
    setRunningId(null);
    setSeconds(0);
  };

  const toggleLaunch = (id: string) => {
    if (launchingId === id) return;
    // Clicking the running instance stops it; starting another replaces it.
    if (runningId === id) {
      stopLaunch();
      return;
    }
    clear();
    setRunningId(null);
    setLaunchingId(null);
    setSelectedId(id);
    setHasPlayed(true);
    // With reduced motion there is no launch animation: jump to Running.
    if (reduceMotion) {
      setRunningId(id);
      return;
    }
    setStage(0);
    setLaunchingId(id);
    after(() => setStage(1), LAUNCH_MS * 0.33);
    after(() => setStage(2), LAUNCH_MS * 0.66);
    after(() => {
      setLaunchingId(null);
      setRunningId(id);
    }, LAUNCH_MS);
  };

  const createInstance = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newName.trim() || `New Instance ${nextId.current}`;
    const id = `custom-${nextId.current}`;
    const tint = NEW_TINTS[(nextId.current - 1) % NEW_TINTS.length];
    nextId.current += 1;
    setInstances((current) => [
      ...current,
      { id, name, meta: "1.21.4 · Fabric", tint, icon: Boxes },
    ]);
    setSelectedId(id);
    setNewName("");
    setCreating(false);
    setSection("instances");
  };

  const checkUpdates = () => {
    if (updateState !== "idle") return;
    if (reduceMotion) {
      setUpdateState("done");
      return;
    }
    setUpdateState("checking");
    after(() => setUpdateState("done"), UPDATE_MS);
  };

  return (
    <div
      role="group"
      aria-label="Interactive preview of the AtomicMC launcher"
      className="mock-3d overflow-hidden rounded-xl border border-border bg-card"
    >
      <MockTitleBar />

      <div className="flex bg-background">
        {/* Sidebar: icon-only on narrow viewports where the window is small. */}
        <m.nav
          aria-label="Launcher sections"
          variants={innerStagger}
          className="flex w-11 flex-none flex-col gap-1 border-r border-border bg-sidebar p-2 sm:w-[164px] sm:p-3"
        >
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === section;
            return (
              <m.button
                key={item.id}
                type="button"
                variants={innerItem}
                onClick={() => setSection(item.id)}
                aria-current={active ? "page" : undefined}
                aria-label={item.label}
                title={item.label}
                className={`flex h-9 items-center justify-center gap-2.5 rounded-md text-meta font-medium sm:justify-start sm:px-3 ${
                  active
                    ? "bg-muted text-foreground"
                    : "text-sidebar-muted hover:text-foreground"
                }`}
              >
                <Icon
                  className={`h-4 w-4 flex-none ${active ? "text-primary" : ""}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{item.label}</span>
              </m.button>
            );
          })}
          <m.div
            variants={innerItem}
            className="mt-6 hidden items-center gap-2.5 rounded-md p-1.5 sm:flex"
          >
            <MockTile tint={2} className="h-7 w-7 rounded-md text-meta font-semibold">
              A
            </MockTile>
            <span className="min-w-0">
              <span className="block truncate text-meta font-medium text-foreground">
                Alex
              </span>
              <span className="block text-meta text-sidebar-muted">
                {online ? "Ely.by" : "Offline"}
              </span>
            </span>
          </m.div>
        </m.nav>

        {/* Main panel */}
        <m.div variants={innerStagger} className="min-w-0 flex-1 p-2.5 sm:p-4">
          <m.div
            variants={innerItem}
            className="mb-3 flex items-center justify-between gap-2"
          >
            <span className="text-base font-medium sm:text-lg">
              {SECTION_TITLES[section]}
            </span>
            {section === "instances" ? (
              <button
                type="button"
                onClick={() => setCreating((value) => !value)}
                aria-expanded={creating}
                aria-controls="launcher-mock-create"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-meta font-medium text-foreground"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Create instance
              </button>
            ) : null}
          </m.div>

          {section === "instances" ? (
            <>
              {creating ? (
                <m.form
                  variants={innerItem}
                  id="launcher-mock-create"
                  onSubmit={createInstance}
                  className="mb-3 flex items-center gap-1.5"
                >
                  <input
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    placeholder="Instance name"
                    aria-label="New instance name"
                    autoFocus
                    className="h-8 min-w-0 flex-1 rounded-md border border-input bg-card px-2.5 text-meta text-foreground placeholder:text-muted-foreground focus-visible:border-primary"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-8 flex-none items-center rounded-md bg-primary px-2.5 text-meta font-medium text-primary-foreground"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreating(false);
                      setNewName("");
                    }}
                    className="inline-flex h-8 flex-none items-center rounded-md border border-input px-2.5 text-meta font-medium"
                  >
                    Cancel
                  </button>
                </m.form>
              ) : null}

              {/* Continue playing strip for the selected instance. */}
              <m.div
                variants={innerItem}
                data-tint={selectedInstance.tint}
                className="tint-strip relative flex items-center gap-2 overflow-hidden rounded-lg border border-border p-2.5 sm:gap-3 sm:p-3"
              >
                <MockTile
                  tint={selectedInstance.tint}
                  className="h-9 w-9 rounded-lg sm:h-10 sm:w-10"
                >
                  <SelectedIcon
                    className="h-5 w-5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </MockTile>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm leading-5 font-medium">
                    {selectedInstance.name}
                  </p>
                  <div
                    className="mt-0.5 flex h-5 items-center text-meta text-muted-foreground"
                    aria-hidden="true"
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
                          key={`ready-${selectedInstance.id}`}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.15, ease: EASE_OUT }}
                          className="truncate"
                        >
                          {selectedInstance.meta}
                        </m.span>
                      )}
                    </AnimatePresence>
                  </div>
                  {/* Screen readers hear only the settled status, never the
                      per-second clock or the slide transition. */}
                  <span className="sr-only" aria-live="polite" aria-atomic="true">
                    {isLaunching
                      ? STAGES[stage]
                      : isRunning
                        ? "Running"
                        : selectedInstance.meta}
                  </span>
                </div>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={() => toggleLaunch(selectedInstance.id)}
                    className="btn btn-secondary h-9 min-w-[116px] shrink-0 px-2.5"
                    aria-label={`Stop ${selectedInstance.name} — interactive demo`}
                  >
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Stop game
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleLaunch(selectedInstance.id)}
                    disabled={isLaunching}
                    className="btn btn-primary h-9 min-w-[116px] shrink-0 px-2.5"
                    aria-label={
                      isLaunching
                        ? `Launching ${selectedInstance.name} — interactive demo`
                        : `Play ${selectedInstance.name} — interactive demo`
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
              <div
                className="flex h-6 items-center justify-end"
                aria-hidden="true"
              >
                <AnimatePresence>
                  {!hasPlayed ? (
                    <m.p
                      key="hint"
                      initial={{ opacity: 0 }}
                      animate={{
                        opacity: 1,
                        transition: { delay: 1, duration: 0.3 },
                      }}
                      exit={{ opacity: 0, transition: { duration: 0.15 } }}
                      className="flex items-center gap-1.5 text-meta text-muted-foreground"
                    >
                      <MousePointerClick
                        className="h-3.5 w-3.5"
                        strokeWidth={1.75}
                      />
                      Try it — pick an instance and press Play
                    </m.p>
                  ) : null}
                </AnimatePresence>
              </div>

              {/* Instance cards */}
              <m.div
                variants={innerItem}
                className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4"
              >
                {instances.map((instance) => {
                  const Icon = instance.icon;
                  const selected = instance.id === selectedInstance.id;
                  const launching = instance.id === launchingId;
                  const running = instance.id === runningId;
                  return (
                    <div
                      key={instance.id}
                      className={`rounded-lg border bg-card p-2 transition-colors duration-150 sm:p-2.5 ${
                        selected ? "border-primary" : "border-border"
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <MockTile
                          tint={instance.tint}
                          className="h-8 w-8 rounded-lg sm:h-9 sm:w-9"
                        >
                          <Icon
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </MockTile>
                        <button
                          type="button"
                          onClick={() => toggleLaunch(instance.id)}
                          disabled={launching}
                          aria-label={
                            launching
                              ? `Launching ${instance.name} — interactive demo`
                              : running
                                ? `Stop ${instance.name} — interactive demo`
                                : `Play ${instance.name} — interactive demo`
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-muted text-muted-foreground hover:text-foreground disabled:opacity-70"
                        >
                          {launching ? (
                            <LoaderCircle
                              className="spinner h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          ) : running ? (
                            <Square
                              className="h-3 w-3 fill-current text-primary"
                              aria-hidden="true"
                            />
                          ) : (
                            <Play
                              className="h-3 w-3 fill-current"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedId(instance.id)}
                        aria-pressed={selected}
                        className="block w-full min-w-0 text-left"
                      >
                        <span className="block truncate text-meta leading-5 font-medium">
                          {instance.name}
                        </span>
                        <span
                          className={`block truncate text-meta ${
                            running ? "text-primary" : "text-muted-foreground"
                          }`}
                        >
                          {launching
                            ? "Launching…"
                            : running
                              ? "Running"
                              : instance.meta}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </m.div>
            </>
          ) : null}

          {section === "accounts" ? (
            <m.div
              variants={innerItem}
              className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3"
            >
              <div className="flex items-center gap-2">
                <UserRound
                  className="h-4 w-4 text-muted-foreground"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="text-sm font-medium">Account</span>
                <span className="ml-auto rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground">
                  {online ? "Ely.by" : "Offline"}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <MockTile
                  tint={2}
                  className="h-9 w-9 rounded-md text-meta font-semibold"
                >
                  A
                </MockTile>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">Alex</p>
                  <p className="truncate text-meta text-muted-foreground">
                    {online
                      ? "Signed in with Ely.by"
                      : "Offline · Default account"}
                  </p>
                </div>
              </div>
              <div
                role="group"
                aria-label="Account type"
                className="grid grid-cols-2 gap-1.5"
              >
                {(["offline", "elyby"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={account === kind}
                    onClick={() => setAccount(kind)}
                    className={`h-8 rounded-md border text-meta font-medium ${
                      account === kind
                        ? "border-primary bg-muted text-foreground"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {kind === "offline" ? "Offline" : "Ely.by"}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-meta text-muted-foreground">
                <KeyRound
                  className="h-3.5 w-3.5 flex-none"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Ely.by tokens stay in Windows Credential Manager.
              </div>
            </m.div>
          ) : null}

          {section === "settings" ? (
            <m.div variants={innerItem} className="flex flex-col gap-2.5">
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-sm font-medium">
                  Memory for {selectedInstance.name}
                </p>
                <p className="mt-0.5 text-meta text-muted-foreground">
                  Each instance keeps its own Java memory.
                </p>
                <div
                  role="group"
                  aria-label="Memory"
                  className="mt-2.5 flex flex-wrap gap-1.5"
                >
                  {MEMORY_OPTIONS.map((gb) => (
                    <button
                      key={gb}
                      type="button"
                      aria-pressed={memoryGb === gb}
                      onClick={() =>
                        setMemoryByInstance((current) => ({
                          ...current,
                          [selectedInstance.id]: gb,
                        }))
                      }
                      className={`rounded-md border px-2.5 py-1 text-meta tabular-nums ${
                        memoryGb === gb
                          ? "border-primary bg-muted font-medium text-foreground"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {gb} GB
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card px-3">
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-meta">Keep launcher open after launch</span>
                  <Toggle
                    on={keepOpen}
                    onToggle={() => setKeepOpen((value) => !value)}
                    label="Keep launcher open after launch"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-meta">Snapshot before changes</span>
                  <Toggle
                    on={snapshotsOn}
                    onToggle={() => setSnapshotsOn((value) => !value)}
                    label="Snapshot before changes"
                  />
                </div>
              </div>
            </m.div>
          ) : null}

          {section === "about" ? (
            <m.div
              variants={innerItem}
              className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3"
            >
              <div className="flex items-center gap-2.5">
                <LogoMark className="h-8 text-primary" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">AtomicMC</p>
                  <p className="text-meta text-muted-foreground">
                    Version 0.1.0 · Windows 10/11
                  </p>
                </div>
              </div>
              <p className="text-meta leading-5 text-muted-foreground">
                Built with Tauri and Rust. Uses the WebView2 runtime that
                already ships with Windows, so there is no bundled browser.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border border-border bg-background px-2.5 py-2">
                  <p className="text-meta font-medium">3.7 MB</p>
                  <p className="text-meta text-muted-foreground">installer</p>
                </div>
                <div className="rounded-md border border-border bg-background px-2.5 py-2">
                  <p className="text-meta font-medium">~7 MB</p>
                  <p className="text-meta text-muted-foreground">idle memory</p>
                </div>
              </div>
              <button
                type="button"
                onClick={checkUpdates}
                disabled={updateState !== "idle"}
                className="inline-flex h-8 items-center justify-center gap-1.5 self-start rounded-md border border-input px-3 text-meta font-medium disabled:opacity-100"
              >
                {updateState === "checking" ? (
                  <>
                    <LoaderCircle
                      className="spinner h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    Checking…
                  </>
                ) : updateState === "done" ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-primary"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    Up to date
                  </>
                ) : (
                  <>
                    <RefreshCw
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Check for updates
                  </>
                )}
              </button>
              <p role="status" aria-live="polite" className="sr-only">
                {updateState === "checking"
                  ? "Checking for updates"
                  : updateState === "done"
                    ? "AtomicMC 0.1.0 is up to date"
                    : ""}
              </p>
            </m.div>
          ) : null}
        </m.div>
      </div>
    </div>
  );
}
