import { Clock, History, RotateCcw } from "lucide-react";
import { Progress } from "./MockWindow";

const SNAPSHOTS = [
  {
    title: "Before mod install",
    detail: "Today, 14:32 · Added Sodium",
    kind: "Auto",
  },
  {
    title: "Game exit",
    detail: "Yesterday, 21:08 · Hardcore SMP",
    kind: "Auto",
  },
  {
    title: "Version change",
    detail: "2 days ago · 1.21.4 → 1.21.1",
    kind: "Auto",
  },
  {
    title: "Before restore",
    detail: "3 days ago · Safety copy",
    kind: "Manual",
  },
];

/** Feature mockup: the Time Machine snapshot list. */
export function TimeMachineMock() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-0 flex-1 flex-col gap-3 bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-base font-medium">
          <History className="h-4 w-4 text-primary" strokeWidth={1.75} />
          Time Machine
        </span>
        <span className="text-meta text-muted-foreground">12 snapshots</span>
      </div>

      <ol className="flex list-none flex-col gap-2 p-0">
        {SNAPSHOTS.map((snapshot, index) => (
          <li key={snapshot.title} className="flex items-center gap-3">
            {/* Timeline rail: dot + connecting line */}
            <span className="flex w-3 flex-none flex-col items-center self-stretch">
              <span
                className={`mt-2 h-2 w-2 flex-none rounded-full ${
                  index === 0 ? "bg-primary" : "border border-control-border bg-card"
                }`}
              />
              {index < SNAPSHOTS.length - 1 ? (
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
              <span className="inline-flex h-7 flex-none items-center gap-1 rounded-md border border-input px-2 text-meta font-medium">
                <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                Restore
              </span>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-auto rounded-lg border border-border bg-card p-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-meta">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
            Deduplicated storage
          </span>
          <span className="text-muted-foreground">1.8 GB</span>
        </div>
        <Progress value={0.42} />
        <p className="mt-2 text-meta text-muted-foreground">
          Unchanged files are stored once, so every restore point stays cheap.
        </p>
      </div>
    </div>
  );
}
