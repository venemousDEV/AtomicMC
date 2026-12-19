import { Boxes, ChevronDown, ChevronRight, Cog, Heart, Package, Plus } from "lucide-react";
import { MockTile } from "./MockWindow";

const MAIN_WORLDS = [
  { name: "Skyforge", meta: "1.21.4 · Fabric", tint: 1 as const, icon: Boxes },
  { name: "Hardcore SMP", meta: "1.21.1 · Fabric", tint: 5 as const, icon: Heart },
];

const EXPERIMENTS = [
  { name: "Create: Above", meta: "1.20.1 · Quilt", tint: 4 as const, icon: Cog },
  { name: "Vanilla 1.8.9", meta: "1.8.9 · Vanilla", tint: 3 as const, icon: Package },
];

function InstanceCard({
  name,
  meta,
  tint,
  icon: Icon,
}: {
  name: string;
  meta: string;
  tint: 1 | 3 | 4 | 5;
  icon: typeof Boxes;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2.5">
      <div className="flex items-center justify-between gap-2">
        <MockTile tint={tint} className="h-8 w-8 rounded-lg">
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </MockTile>
        <span className="rounded-md bg-muted px-1.5 py-0.5 text-meta text-muted-foreground">
          Ready
        </span>
      </div>
      <div className="min-w-0">
        <p className="truncate text-meta leading-5 font-medium">{name}</p>
        <p className="truncate text-meta text-muted-foreground">{meta}</p>
      </div>
    </div>
  );
}

/** Feature mockup: instances grouped in the launcher. */
export function InstancesMock() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-0 flex-1 flex-col gap-3 bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-base font-medium">Instances</span>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-meta font-medium">
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          Create instance
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-meta font-medium">
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
          Main worlds
          <span className="ml-1 text-muted-foreground">2</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {MAIN_WORLDS.map((item) => (
            <InstanceCard key={item.name} {...item} />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 text-meta font-medium">
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
          Experiments
          <span className="ml-1 text-muted-foreground">2</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {EXPERIMENTS.map((item) => (
            <InstanceCard key={item.name} {...item} />
          ))}
        </div>
      </div>

      <p className="mt-auto text-meta text-muted-foreground">4 instances</p>
    </div>
  );
}
