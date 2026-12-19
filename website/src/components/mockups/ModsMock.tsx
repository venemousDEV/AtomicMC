import { Check, Search, SlidersHorizontal } from "lucide-react";
import { MockTile } from "./MockWindow";

const TABS = ["Mods", "Resource packs", "Shaders", "Datapacks"];

const RESULTS = [
  {
    name: "Sodium",
    author: "CaffeineMC",
    letter: "S",
    tint: 1 as const,
    installed: false,
  },
  {
    name: "Iris Shaders",
    author: "IrisShaders",
    letter: "I",
    tint: 2 as const,
    installed: false,
  },
  {
    name: "Lithium",
    author: "CaffeineMC",
    letter: "L",
    tint: 3 as const,
    installed: true,
  },
  {
    name: "FerriteCore",
    author: "malte0811",
    letter: "F",
    tint: 6 as const,
    installed: true,
  },
];

/** Feature mockup: browsing Modrinth inside an instance. */
export function ModsMock() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-0 flex-1 flex-col gap-3 bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-medium">Browse mods</p>
          <p className="truncate text-meta text-muted-foreground">
            Skyforge · Minecraft 1.21.4 · Fabric
          </p>
        </div>
        <span className="inline-flex h-8 flex-none items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-meta font-medium">
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          Filters
        </span>
      </div>

      {/* Type switch */}
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((tab, index) => (
          <span
            key={tab}
            className={`rounded-md border px-2.5 py-1 text-meta ${
              index === 0
                ? "border-control-border bg-muted font-medium text-foreground"
                : "border-border text-muted-foreground"
            }`}
          >
            {tab}
          </span>
        ))}
      </div>

      {/* Search field with the active loader/version chips */}
      <div className="flex items-center gap-2 rounded-md border border-control-border bg-card px-3 py-2 text-meta">
        <Search className="h-3.5 w-3.5 flex-none text-muted-foreground" strokeWidth={1.75} />
        <span className="flex-1 truncate text-foreground">performance</span>
        <span className="hidden rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground sm:inline">
          Fabric
        </span>
        <span className="hidden rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground sm:inline">
          1.21.4
        </span>
      </div>

      <ul className="flex list-none flex-col gap-2 p-0">
        {RESULTS.map((result) => (
          <li
            key={result.name}
            className="flex items-center gap-3 rounded-lg border border-border bg-card p-2.5"
          >
            <MockTile
              tint={result.tint}
              className="h-9 w-9 rounded-lg text-sm font-semibold"
            >
              {result.letter}
            </MockTile>
            <div className="min-w-0 flex-1">
              <p className="truncate text-meta leading-5 font-medium">
                {result.name}
              </p>
              <p className="truncate text-meta text-muted-foreground">
                by {result.author}
              </p>
            </div>
            {result.installed ? (
              <span className="inline-flex h-7 flex-none items-center gap-1 rounded-md border border-border px-2 text-meta text-muted-foreground">
                <Check className="h-3 w-3" strokeWidth={2} />
                Installed
              </span>
            ) : (
              <span className="inline-flex h-7 flex-none items-center rounded-md bg-primary px-2.5 text-meta font-medium text-primary-foreground">
                Install
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
