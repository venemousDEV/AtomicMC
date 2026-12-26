import { useRef, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import {
  Check,
  Clock,
  History,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { EASE_OUT } from "../../lib/motion";
import { Progress } from "./MockWindow";
import { useMockTimers } from "./useMockTimers";

type Snapshot = {
  id: number;
  title: string;
  detail: string;
  kind: "Auto" | "Manual";
};

const SNAPSHOTS: Snapshot[] = [
  {
    id: 1,
    title: "Before mod install",
    detail: "Today, 14:32 · Added Sodium",
    kind: "Auto",
  },
  {
    id: 2,
    title: "Game exit",
    detail: "Yesterday, 21:08 · Hardcore SMP",
    kind: "Auto",
  },
  {
    id: 3,
    title: "Version change",
    detail: "2 days ago · 1.21.4 → 1.21.1",
    kind: "Auto",
  },
  {
    id: 4,
    title: "Before restore",
    detail: "3 days ago · Safety copy",
    kind: "Manual",
  },
];

const RESTORE_MS = 800;

/** Feature mockup: the Time Machine snapshot list. */
export function TimeMachineMock() {
  const reduceMotion = useReducedMotion();
  const { after } = useMockTimers();
  const [snapshots, setSnapshots] = useState(SNAPSHOTS);
  const [currentId, setCurrentId] = useState(SNAPSHOTS[0].id);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const nextId = useRef(100);

  const added = snapshots.length - SNAPSHOTS.length;

  const restore = (snapshot: Snapshot) => {
    if (restoringId !== null || currentId === snapshot.id) return;

    const finish = () => {
      const safety: Snapshot = {
        id: nextId.current++,
        title: "Before restore",
        detail: `Just now · Safety copy before “${snapshot.title}”`,
        kind: "Auto",
      };
      setSnapshots((current) => [safety, ...current]);
      setCurrentId(snapshot.id);
      setRestoringId(null);
      setStatus(
        `Restored to ${snapshot.title}. A safety snapshot was taken first.`,
      );
    };

    setStatus("");
    // With reduced motion the restore happens at once, with no waiting state.
    if (reduceMotion) {
      finish();
      return;
    }
    setRestoringId(snapshot.id);
    after(finish, RESTORE_MS);
  };

  return (
    <div
      role="group"
      aria-label="Interactive preview: Time Machine snapshots"
      className="flex min-h-0 flex-1 flex-col gap-3 bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-base font-medium">
          <History
            className="h-4 w-4 text-primary"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Time Machine
        </span>
        <span className="text-meta text-muted-foreground">
          {snapshots.length} snapshots
        </span>
      </div>

      <ol className="mock-scroll flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto p-0 pr-1">
        <AnimatePresence initial={false}>
        {snapshots.map((snapshot, index) => {
          const isCurrent = snapshot.id === currentId;
          const isRestoring = snapshot.id === restoringId;
          return (
            <m.li
              key={snapshot.id}
              layout={!reduceMotion}
              initial={reduceMotion ? false : { opacity: 0, height: 0, y: -8 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.26, ease: EASE_OUT }}
              className="flex flex-none items-center gap-3 overflow-hidden"
            >
              {/* Timeline rail: dot + connecting line */}
              <span className="flex w-3 flex-none flex-col items-center self-stretch">
                <span
                  className={`mt-2 h-2 w-2 flex-none rounded-full ${
                    isCurrent
                      ? "bg-primary"
                      : "border border-control-border bg-card"
                  }`}
                />
                {index < snapshots.length - 1 ? (
                  <span className="mt-1 w-px flex-1 bg-border" />
                ) : null}
              </span>
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-meta leading-5 font-medium">
                    {snapshot.title}
                  </p>
                  <p className="truncate text-meta text-muted-foreground">
                    {snapshot.detail}
                  </p>
                </div>
                <span className="hidden rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground sm:inline">
                  {snapshot.kind}
                </span>
                {isRestoring ? (
                  <span className="inline-flex h-7 flex-none items-center gap-1 rounded-md border border-border px-2 text-meta text-muted-foreground">
                    <LoaderCircle
                      className="spinner h-3 w-3"
                      aria-hidden="true"
                    />
                    Restoring
                  </span>
                ) : isCurrent ? (
                  <span className="inline-flex h-7 flex-none items-center gap-1 rounded-md bg-muted px-2 text-meta font-medium text-foreground">
                    <Check
                      className="h-3 w-3 text-primary"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    Current
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => restore(snapshot)}
                    disabled={restoringId !== null}
                    aria-label={`Restore ${snapshot.title}`}
                    className="inline-flex h-7 flex-none items-center gap-1 rounded-md border border-input px-2 text-meta font-medium hover:bg-muted disabled:opacity-60"
                  >
                    <RotateCcw
                      className="h-3 w-3"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Restore
                  </button>
                )}
              </div>
            </m.li>
          );
        })}
        </AnimatePresence>
      </ol>

      <div className="mt-auto rounded-lg border border-border bg-card p-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-meta">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Clock
              className="h-3.5 w-3.5 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Deduplicated storage
          </span>
          <span className="text-muted-foreground">
            {(1.8 + added * 0.08).toFixed(1)} GB
          </span>
        </div>
        <Progress value={Math.min(0.95, 0.42 + added * 0.04)} />
        <p className="mt-2 text-meta text-muted-foreground">
          Unchanged files are stored once, so every restore point stays cheap.
        </p>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
