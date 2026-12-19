import { ChevronRight, Stethoscope, TriangleAlert } from "lucide-react";

const OTHER_FINDINGS = [
  { title: "Missing Fabric API", action: "Install" },
  { title: "Outdated graphics driver", action: "View" },
];

/** Feature mockup: a Crash Doctor diagnosis with evidence and a fix. */
export function CrashDoctorMock() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-0 flex-1 flex-col gap-3 bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-base font-medium">
          <Stethoscope className="h-4 w-4 text-primary" strokeWidth={1.75} />
          Crash Doctor
        </span>
        <span className="text-meta text-muted-foreground">Skyforge · just now</span>
      </div>

      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <TriangleAlert className="h-4 w-4 flex-none text-warning" strokeWidth={1.75} />
          <span className="flex-1 text-sm font-medium">Out of memory</span>
          <span className="hidden text-meta text-muted-foreground sm:inline">
            latest.log
          </span>
        </div>
        <p className="text-meta leading-5 text-muted-foreground">
          Minecraft ran out of memory while loading mods. The game was given
          2 GB, which is too little for this modpack.
        </p>

        {/* Evidence block, like a collapsed log excerpt */}
        <div className="rounded-md border border-border bg-background px-2.5 py-2 font-mono text-meta text-muted-foreground">
          <p className="truncate text-danger">
            java.lang.OutOfMemoryError: Java heap space
          </p>
          <p className="truncate">at net.minecraft.client.Minecraft.run(…)</p>
          <p className="truncate">at java.base/java.lang.Thread.run(…)</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-meta font-medium text-primary-foreground">
            Raise memory to 6 GB
          </span>
          <span className="inline-flex h-8 items-center rounded-md border border-input px-3 text-meta font-medium">
            Java settings
          </span>
        </div>
      </div>

      <ul className="flex list-none flex-col gap-2 p-0">
        {OTHER_FINDINGS.map((finding) => (
          <li
            key={finding.title}
            className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2"
          >
            <span className="min-w-0 flex-1 truncate text-meta font-medium">
              {finding.title}
            </span>
            <span className="inline-flex items-center gap-1 text-meta text-muted-foreground">
              {finding.action}
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </span>
          </li>
        ))}
      </ul>

      <p className="mt-auto text-meta text-muted-foreground">
        Reads the last 2 MiB of latest.log and fresh crash reports.
      </p>
    </div>
  );
}
