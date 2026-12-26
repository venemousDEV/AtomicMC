import { useRef, useState, type FormEvent } from "react";
import { AnimatePresence, m } from "motion/react";
import {
  Boxes,
  Heart,
  KeyRound,
  Package,
  Plus,
  Share2,
  Users,
} from "lucide-react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { EASE_OUT } from "../../lib/motion";
import { MockTile, Toggle } from "./MockWindow";

const SHARED_ITEMS = ["Saves", "Resource packs", "Shader packs"] as const;
type SharedItem = (typeof SHARED_ITEMS)[number];

const MEMBERS = [
  { id: "skyforge", name: "Skyforge", tint: 1 as const, icon: Boxes },
  { id: "hardcore-smp", name: "Hardcore SMP", tint: 5 as const, icon: Heart },
  { id: "vanilla-189", name: "Vanilla 1.8.9", tint: 3 as const, icon: Package },
];

type Group = {
  id: number;
  name: string;
  shared: Record<SharedItem, boolean>;
  members: string[];
};

const INITIAL_GROUPS: Group[] = [
  {
    id: 1,
    name: "Team SMP",
    shared: { Saves: true, "Resource packs": true, "Shader packs": false },
    members: MEMBERS.map((member) => member.id),
  },
];

/** Feature mockup: sharing groups and the accounts card. */
export function SharingMock() {
  const reduceMotion = useReducedMotion();
  const swap = {
    duration: reduceMotion ? 0 : 0.22,
    ease: EASE_OUT,
  };
  const collapse = reduceMotion
    ? { opacity: 0, transition: { duration: 0 } }
    : { height: 0, opacity: 0 };
  const expand = reduceMotion ? false : ({ height: 0, opacity: 0 } as const);
  const [groups, setGroups] = useState(INITIAL_GROUPS);
  const [activeId, setActiveId] = useState(INITIAL_GROUPS[0].id);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [account, setAccount] = useState<"offline" | "elyby">("offline");
  const nextId = useRef(2);

  const group = groups.find((item) => item.id === activeId) ?? groups[0];
  const online = account === "elyby";

  const updateGroup = (update: (current: Group) => Group) => {
    setGroups((current) =>
      current.map((item) => (item.id === group.id ? update(item) : item)),
    );
  };

  const toggleShared = (item: SharedItem) => {
    updateGroup((current) => ({
      ...current,
      shared: { ...current.shared, [item]: !current.shared[item] },
    }));
  };

  const toggleMember = (memberId: string) => {
    updateGroup((current) => ({
      ...current,
      members: current.members.includes(memberId)
        ? current.members.filter((id) => id !== memberId)
        : [...current.members, memberId],
    }));
  };

  const createGroup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = nextId.current++;
    const name = newName.trim() || `New group ${id}`;
    setGroups((current) => [
      ...current,
      {
        id,
        name,
        shared: { Saves: true, "Resource packs": false, "Shader packs": false },
        members: [],
      },
    ]);
    setActiveId(id);
    setNewName("");
    setCreating(false);
  };

  return (
    <div
      role="group"
      aria-label="Interactive preview: sharing groups and accounts"
      className="mock-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-base font-medium">
          <Share2
            className="h-4 w-4 text-primary"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Sharing
        </span>
        <button
          type="button"
          onClick={() => setCreating((value) => !value)}
          aria-expanded={creating}
          aria-controls="sharing-mock-new"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-meta font-medium"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          New group
        </button>
      </div>

      <AnimatePresence initial={false}>
        {creating ? (
          <m.form
            key="new-group"
            id="sharing-mock-new"
            onSubmit={createGroup}
            initial={expand}
            animate={{ height: "auto", opacity: 1 }}
            exit={collapse}
            transition={swap}
            className="flex items-center gap-1.5 overflow-hidden"
          >
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Group name"
              aria-label="New group name"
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
      </AnimatePresence>

      {groups.length > 1 ? (
        <div
          role="group"
          aria-label="Sharing groups"
          className="flex flex-wrap gap-1.5"
        >
          <AnimatePresence initial={false}>
            {groups.map((item) => (
              <m.button
                key={item.id}
                layout={!reduceMotion}
                type="button"
                aria-pressed={item.id === group.id}
                onClick={() => setActiveId(item.id)}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={swap}
                className={`rounded-md border px-2.5 py-1 text-meta transition-colors duration-150 ${
                  item.id === group.id
                    ? "border-control-border bg-muted font-medium text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.name}
              </m.button>
            ))}
          </AnimatePresence>
        </div>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={group.id}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, y: -6 }
          }
          transition={swap}
          className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium">{group.name}</span>
            <span className="rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground">
              {group.members.length} instances
            </span>
          </div>

          <div className="flex flex-col divide-y divide-border">
            {SHARED_ITEMS.map((item) => (
              <div
                key={item}
                className="flex items-center justify-between py-1.5"
              >
                <span className="text-meta">{item}</span>
                <Toggle
                  on={group.shared[item]}
                  onToggle={() => toggleShared(item)}
                  label={`Share ${item.toLowerCase()}`}
                />
              </div>
            ))}
          </div>

          <div
            role="group"
            aria-label="Instances in this group"
            className="flex flex-wrap items-center gap-1.5"
          >
            {MEMBERS.map((member) => {
              const Icon = member.icon;
              const included = group.members.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={included}
                  onClick={() => toggleMember(member.id)}
                  aria-label={
                    included
                      ? `Remove ${member.name} from ${group.name}`
                      : `Add ${member.name} to ${group.name}`
                  }
                  title={
                    included
                      ? `Remove ${member.name} from ${group.name}`
                      : `Add ${member.name} to ${group.name}`
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border py-1 pr-2 pl-1 text-meta transition-colors duration-150 ${
                    included
                      ? "border-primary text-foreground"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <MockTile tint={member.tint} className="h-5 w-5 rounded">
                    <Icon
                      className="h-3 w-3"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </MockTile>
                  <span className="hidden sm:inline">{member.name}</span>
                </button>
              );
            })}
          </div>
          <p className="text-meta text-muted-foreground">
            Newest file wins for options and servers. A launch guard stops two
            instances using the same world at once.
          </p>
        </m.div>
      </AnimatePresence>

      <div className="mt-auto flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users
              className="h-4 w-4 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="text-sm font-medium">Accounts</span>
          </div>
          <button
            type="button"
            onClick={() =>
              setAccount((current) => (current === "offline" ? "elyby" : "offline"))
            }
            className="inline-flex h-7 items-center rounded-md border border-input px-2 text-meta font-medium hover:bg-muted"
          >
            {online ? "Go offline" : "Use Ely.by"}
          </button>
        </div>
        <div className="flex items-center gap-2.5">
          <MockTile tint={2} className="h-8 w-8 rounded-md text-meta font-semibold">
            A
          </MockTile>
          <div className="min-w-0 flex-1">
            <p className="truncate text-meta leading-5 font-medium">Alex</p>
            <p className="truncate text-meta text-muted-foreground">
              {online ? "Ely.by · Signed in" : "Offline · Default account"}
            </p>
          </div>
          <span className="rounded bg-muted px-1.5 py-0.5 text-meta text-muted-foreground">
            {online ? "Ely.by" : "Offline"}
          </span>
        </div>
        <div className="flex items-center gap-2 text-meta text-muted-foreground">
          <KeyRound
            className="h-3.5 w-3.5 flex-none"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Ely.by tokens stay in Windows Credential Manager.
        </div>
      </div>
    </div>
  );
}
