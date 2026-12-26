import { useId, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, m } from "motion/react";
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  Cog,
  Heart,
  LoaderCircle,
  Package,
  Play,
  Plus,
  Square,
} from "lucide-react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { EASE_OUT } from "../../lib/motion";
import { MockTile } from "./MockWindow";
import { useMockTimers } from "./useMockTimers";

type Tint = 1 | 2 | 3 | 4 | 5 | 6;

type Instance = {
  id: string;
  name: string;
  meta: string;
  tint: Tint;
  icon: typeof Boxes;
};

const MAIN_WORLDS: Instance[] = [
  { id: "skyforge", name: "Skyforge", meta: "1.21.4 · Fabric", tint: 1, icon: Boxes },
  { id: "hardcore-smp", name: "Hardcore SMP", meta: "1.21.1 · Fabric", tint: 5, icon: Heart },
];

const EXPERIMENTS: Instance[] = [
  { id: "create-above", name: "Create: Above", meta: "1.20.1 · Quilt", tint: 4, icon: Cog },
  { id: "vanilla-189", name: "Vanilla 1.8.9", meta: "1.8.9 · Vanilla", tint: 3, icon: Package },
];

const LAUNCH_MS = 1200;
const NEW_TINTS: Tint[] = [2, 6, 1, 4, 5, 3];

type Group = "main" | "experiments";

function InstanceCard({
  instance,
  status,
  selected,
  onSelect,
  onToggleLaunch,
}: {
  instance: Instance;
  status: "ready" | "launching" | "running";
  selected: boolean;
  onSelect: () => void;
  onToggleLaunch: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const Icon = instance.icon;
  const launching = status === "launching";
  const running = status === "running";

  return (
    <m.div
      layout={!reduceMotion}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.22, ease: EASE_OUT }}
      className={`flex flex-col gap-2 rounded-lg border bg-card p-2.5 transition-colors duration-150 ${
        selected ? "border-primary" : "border-border"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <MockTile tint={instance.tint} className="h-8 w-8 rounded-lg">
          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </MockTile>
        <button
          type="button"
          onClick={onToggleLaunch}
          disabled={launching}
          aria-label={
            launching
              ? `Launching ${instance.name}`
              : running
                ? `Stop ${instance.name}`
                : `Play ${instance.name}`
          }
          className="inline-flex h-7 min-w-7 items-center justify-center rounded-md bg-muted px-1.5 text-muted-foreground hover:text-foreground disabled:opacity-70"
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
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
          )}
        </button>
      </div>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="min-w-0 text-left"
      >
        <span className="block truncate text-meta leading-5 font-medium">
          {instance.name}
        </span>
        <span
          className={`block truncate text-meta ${
            running ? "text-primary" : "text-muted-foreground"
          }`}
        >
          {launching ? "Launching…" : running ? "Running" : instance.meta}
        </span>
      </button>
    </m.div>
  );
}

/** Feature mockup: instances grouped in the launcher. */
export function InstancesMock() {
  // The mockup is rendered twice (phone stack + desktop sticky stage), so its
  // element ids get a per-instance prefix to stay unique in the page.
  const idPrefix = useId();
  const createId = `${idPrefix}-create`;
  const mainId = `${idPrefix}-main`;
  const experimentsId = `${idPrefix}-experiments`;
  const reduceMotion = useReducedMotion();
  const { after, clear } = useMockTimers();
  const [main, setMain] = useState(MAIN_WORLDS);
  const [experiments] = useState(EXPERIMENTS);
  const [open, setOpen] = useState<Record<Group, boolean>>({
    main: true,
    experiments: true,
  });
  const [selectedId, setSelectedId] = useState(MAIN_WORLDS[0].id);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const nextId = useRef(1);

  const toggleGroup = (group: Group) =>
    setOpen((current) => ({ ...current, [group]: !current[group] }));

  const stopLaunch = () => {
    clear();
    setLaunchingId(null);
    setRunningId(null);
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
    if (reduceMotion) {
      setRunningId(id);
      return;
    }
    setLaunchingId(id);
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
    setMain((current) => [
      ...current,
      { id, name, meta: "1.21.4 · Fabric", tint, icon: Boxes },
    ]);
    setSelectedId(id);
    setNewName("");
    setCreating(false);
  };

  const statusFor = (id: string) =>
    launchingId === id ? "launching" : runningId === id ? "running" : "ready";

  return (
    <div
      role="group"
      aria-label="Interactive preview: instances"
      className="mock-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-base font-medium">Instances</span>
        <button
          type="button"
          onClick={() => setCreating((value) => !value)}
          aria-expanded={creating}
          aria-controls={creating ? createId : undefined}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-meta font-medium"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Create instance
        </button>
      </div>

      {creating ? (
        <form
          id={createId}
          onSubmit={createInstance}
          className="flex items-center gap-1.5"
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
        </form>
      ) : null}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => toggleGroup("main")}
          aria-expanded={open.main}
          aria-controls={open.main ? mainId : undefined}
          className="flex items-center gap-1.5 self-start text-meta font-medium"
        >
          {open.main ? (
            <ChevronDown
              className="h-3.5 w-3.5 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              className="h-3.5 w-3.5 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          Main worlds
          <span className="ml-1 text-muted-foreground">{main.length}</span>
        </button>
        <AnimatePresence initial={false}>
          {open.main ? (
            <m.div
              key="main"
              id={mainId}
              initial={reduceMotion ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: { duration: 0 } }
                  : { height: 0, opacity: 0 }
              }
              transition={{ duration: reduceMotion ? 0 : 0.22, ease: EASE_OUT }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-2 gap-2.5 p-0.5">
                {main.map((item) => (
                  <InstanceCard
                    key={item.id}
                    instance={item}
                    status={statusFor(item.id)}
                    selected={selectedId === item.id}
                    onSelect={() => setSelectedId(item.id)}
                    onToggleLaunch={() => toggleLaunch(item.id)}
                  />
                ))}
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => toggleGroup("experiments")}
          aria-expanded={open.experiments}
          aria-controls={open.experiments ? experimentsId : undefined}
          className="flex items-center gap-1.5 self-start text-meta font-medium"
        >
          {open.experiments ? (
            <ChevronDown
              className="h-3.5 w-3.5 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              className="h-3.5 w-3.5 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          Experiments
          <span className="ml-1 text-muted-foreground">{experiments.length}</span>
        </button>
        <AnimatePresence initial={false}>
          {open.experiments ? (
            <m.div
              key="experiments"
              id={experimentsId}
              initial={reduceMotion ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={
                reduceMotion
                  ? { opacity: 0, transition: { duration: 0 } }
                  : { height: 0, opacity: 0 }
              }
              transition={{ duration: reduceMotion ? 0 : 0.22, ease: EASE_OUT }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-2 gap-2.5 p-0.5">
                {experiments.map((item) => (
                  <InstanceCard
                    key={item.id}
                    instance={item}
                    status={statusFor(item.id)}
                    selected={selectedId === item.id}
                    onSelect={() => setSelectedId(item.id)}
                    onToggleLaunch={() => toggleLaunch(item.id)}
                  />
                ))}
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>

      <p className="mt-auto text-meta text-muted-foreground">
        {main.length + experiments.length} instances
      </p>
    </div>
  );
}
