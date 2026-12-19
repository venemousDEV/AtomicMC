import { Boxes, Heart, KeyRound, Package, Plus, Share2, Users } from "lucide-react";
import { MockTile, Toggle } from "./MockWindow";

const SHARED_ITEMS = [
  { label: "Saves", on: true },
  { label: "Resource packs", on: true },
  { label: "Shader packs", on: false },
];

const MEMBERS = [
  { name: "Skyforge", tint: 1 as const, icon: Boxes },
  { name: "Hardcore SMP", tint: 5 as const, icon: Heart },
  { name: "Vanilla 1.8.9", tint: 3 as const, icon: Package },
];

/** Feature mockup: a sharing group and the accounts card. */
export function SharingMock() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-0 flex-1 flex-col gap-3 bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-base font-medium">
          <Share2 className="h-4 w-4 text-primary" strokeWidth={1.75} />
          Sharing
        </span>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-meta font-medium">
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          New group
        </span>
      </div>

      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">Team SMP</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground">
            3 instances
          </span>
        </div>

        <div className="flex flex-col divide-y divide-border">
          {SHARED_ITEMS.map((item) => (
            <div key={item.label} className="flex items-center justify-between py-1.5">
              <span className="text-meta">{item.label}</span>
              <Toggle on={item.on} />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {MEMBERS.map((member) => {
            const Icon = member.icon;
            return (
              <span
                key={member.name}
                className="inline-flex items-center gap-1.5 rounded-md border border-border py-1 pr-2 pl-1 text-meta"
              >
                <MockTile tint={member.tint} className="h-5 w-5 rounded">
                  <Icon className="h-3 w-3" strokeWidth={1.75} />
                </MockTile>
                <span className="hidden sm:inline">{member.name}</span>
              </span>
            );
          })}
        </div>
        <p className="text-meta text-muted-foreground">
          Newest file wins for options and servers. A launch guard stops two
          instances using the same world at once.
        </p>
      </div>

      <div className="mt-auto flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
          <span className="text-sm font-medium">Accounts</span>
        </div>
        <div className="flex items-center gap-2.5">
          <MockTile tint={2} className="h-8 w-8 rounded-md text-meta font-semibold">
            A
          </MockTile>
          <div className="min-w-0 flex-1">
            <p className="truncate text-meta leading-5 font-medium">Alex</p>
            <p className="truncate text-meta text-muted-foreground">
              Offline · Default account
            </p>
          </div>
          <span className="rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground">
            Offline
          </span>
        </div>
        <div className="flex items-center gap-2 text-meta text-muted-foreground">
          <KeyRound className="h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
          Ely.by tokens stay in Windows Credential Manager.
        </div>
      </div>
    </div>
  );
}
