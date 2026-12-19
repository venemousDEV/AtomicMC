// Overview tab for one instance: the key facts about the instance, its game
// folder, autosaving notes, quick actions and recently played worlds.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Copy,
  FileArchive,
  FolderOpen,
  Globe,
  LoaderCircle,
  PackageOpen,
  Share2,
} from "lucide-react";
import { Link } from "react-router";
import { toast } from "@/components/ui/toaster";

import { ErrorState } from "@/components/ErrorState";
import {
  formatLastPlayed,
  formatLoaderName,
} from "@/components/instances/instanceFormat";
import Counter from "@/components/reactbits/Counter";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { updateInstance, type Instance } from "@/lib/instances";
import { formatWorldSize, listWorlds, type World } from "@/lib/worlds";

interface InstanceOverviewProps {
  /** The instance being summarized. */
  instance: Instance;
  /** Whether a quick action is currently running. */
  busy: boolean;
  /** Stores an updated instance after the notes are saved. */
  onSaved: (instance: Instance) => void;
  /** Duplicates this instance. */
  onDuplicate: () => void;
  /** Exports this instance in the chosen format. */
  onExport: (kind: "mrpack" | "zip") => void;
  /** Opens the instance's game folder. */
  onOpenFolder: () => void;
}

/** Formats a millisecond timestamp as a short date like "Nov 2, 2026". */
function formatCreatedDate(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "Unknown";
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** One label/value row of the overview facts. */
function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border py-3 first:border-t-0">
      <span className="shrink-0 text-secondary text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right text-secondary text-foreground">
        {value}
      </span>
    </div>
  );
}

/** The first tab of an instance page. */
export function InstanceOverview({
  instance,
  busy,
  onSaved,
  onDuplicate,
  onExport,
  onOpenFolder,
}: InstanceOverviewProps) {
  const [notes, setNotes] = useState(instance.notes);
  const [notesState, setNotesState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [worlds, setWorlds] = useState<World[] | null>(null);
  const [worldsError, setWorldsError] = useState<string | null>(null);

  // Notes are saved in the background. A small queue prevents an older save
  // from overwriting a newer note when the user types quickly.
  const notesTimer = useRef<number | null>(null);
  const notesRevision = useRef(0);
  const lastQueuedRevision = useRef(0);
  const lastSavedRevision = useRef(0);
  const notesQueue = useRef<Promise<void>>(Promise.resolve());
  const latestInstance = useRef(instance);
  const latestNotes = useRef(instance.notes);
  const mounted = useRef(true);
  const queueNotesSaveRef = useRef<(value: string, revision: number) => void>(() => undefined);

  latestInstance.current = instance;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (notesTimer.current !== null) {
        window.clearTimeout(notesTimer.current);
        notesTimer.current = null;
        // Flush a pending edit even when the user leaves the tab quickly.
        queueNotesSaveRef.current(latestNotes.current, notesRevision.current);
      }
    };
  }, []);

  /** Queues the latest note value for saving. */
  function queueNotesSave(value: string, revision = notesRevision.current) {
    if (revision <= lastSavedRevision.current || revision === lastQueuedRevision.current) return;
    lastQueuedRevision.current = revision;
    if (mounted.current) setNotesState("saving");

    notesQueue.current = notesQueue.current.then(async () => {
      // A newer edit has its own queued save, so this older one can be skipped.
      if (revision !== notesRevision.current) return;

      try {
        const saved = await updateInstance({ ...latestInstance.current, notes: value });
        latestInstance.current = saved;
        lastSavedRevision.current = revision;
        onSaved(saved);
        if (mounted.current && revision === notesRevision.current) setNotesState("saved");
      } catch (err: unknown) {
        if (revision === lastQueuedRevision.current) {
          lastQueuedRevision.current = 0;
          if (mounted.current) setNotesState("error");
          toast.error("Could not save the notes", { description: String(err) });
        }
      }
    });
  }

  queueNotesSaveRef.current = queueNotesSave;

  /** Updates the notes and saves them after a short pause. */
  function handleNotesChange(value: string) {
    latestNotes.current = value;
    notesRevision.current += 1;
    setNotes(value);
    setNotesState("saving");
    if (notesTimer.current !== null) window.clearTimeout(notesTimer.current);
    notesTimer.current = window.setTimeout(() => {
      notesTimer.current = null;
      queueNotesSave(value, notesRevision.current);
    }, 600);
  }

  /** Saves immediately when the editor loses focus. */
  function handleNotesBlur() {
    if (notesTimer.current !== null) {
      window.clearTimeout(notesTimer.current);
      notesTimer.current = null;
    }
    queueNotesSave(latestNotes.current, notesRevision.current);
  }

  /** Loads the worlds used by the recently-played section. */
  const loadWorlds = useCallback(async () => {
    setWorldsError(null);
    try {
      setWorlds(await listWorlds(instance.id));
    } catch (err: unknown) {
      setWorldsError(String(err));
    }
  }, [instance.id]);

  useEffect(() => {
    void loadWorlds();
  }, [loadWorlds]);

  const showWorldsSkeleton = useDelayedLoading(worlds === null && worldsError === null);

  const recentWorlds = (worlds ?? [])
    .filter((world) => world.lastPlayed !== null)
    .sort((left, right) => (right.lastPlayed ?? 0) - (left.lastPlayed ?? 0))
    .slice(0, 3);

  const loaderValue =
    instance.loader === "none"
      ? "Vanilla"
      : `${formatLoaderName(instance.loader)}${
          instance.loaderVersion ? ` ${instance.loaderVersion}` : ""
        }`;

  return (
    <div className="flex flex-col gap-5 pb-1">
      <h2 className="text-title font-medium text-foreground">Overview</h2>

      <section aria-label="Instance details" className="flex flex-col">
        <InfoRow label="Minecraft" value={instance.mcVersion} />
        <InfoRow label="Mod loader" value={loaderValue} />
        <InfoRow label="Java" value={instance.javaPath ?? "Automatic"} />
        <InfoRow label="Last played" value={formatLastPlayed(instance.lastPlayed)} />
        <InfoRow
          label="Play time"
          value={
            instance.playTime > 0 ? (
              instance.playTime >= 3600 ? (
                // React Bits Counter: hours played rolls up to the total.
                <Counter
                  value={instance.playTime / 3600}
                  decimals={instance.playTime >= 36000 ? 0 : 1}
                  duration={0.4}
                  bounce={0}
                  fontSize="inherit"
                  fontWeight="inherit"
                  textColor="inherit"
                  intro={false}
                  suffix=" hours played"
                />
              ) : (
                <Counter
                  value={Math.max(1, Math.floor(instance.playTime / 60))}
                  duration={0.4}
                  bounce={0}
                  fontSize="inherit"
                  fontWeight="inherit"
                  textColor="inherit"
                  intro={false}
                  suffix=" minutes played"
                />
              )
            ) : (
              "Not played yet"
            )
          }
        />
        <InfoRow label="Created" value={formatCreatedDate(instance.created)} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
          <span className="text-secondary text-muted-foreground">Game folder</span>
          <Button
            type="button"
            variant="secondary"
            onClick={onOpenFolder}
            disabled={busy}
          >
            <FolderOpen strokeWidth={1.75} aria-hidden />
            Open folder
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-2 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="instance-overview-notes">Notes (optional)</Label>
          <span
            className="flex min-h-10 items-center gap-1.5 text-meta text-muted-foreground"
            aria-live="polite"
          >
            {notesState === "saving" && (
              <>
                <LoaderCircle className="size-3 animate-spin" strokeWidth={1.75} aria-hidden />
                Saving…
              </>
            )}
            {notesState === "saved" && "Saved"}
            {notesState === "error" && (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => queueNotesSave(notes)}
              >
                Retry
              </Button>
            )}
          </span>
        </div>
        <Textarea
          id="instance-overview-notes"
          value={notes}
          onChange={(event) => handleNotesChange(event.target.value)}
          onBlur={handleNotesBlur}
          placeholder="Anything worth remembering about this instance"
          maxLength={2000}
          className="min-h-24 resize-y"
        />
      </section>

      <section className="flex flex-col gap-3 border-t border-border pt-4">
        <div>
          <h3 className="text-body font-medium text-foreground">Quick actions</h3>
          <p className="mt-0.5 text-meta text-muted-foreground">
            Duplicate this instance or export it as a file.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onDuplicate}
            disabled={busy}
          >
            <Copy strokeWidth={1.75} aria-hidden />
            Duplicate
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" disabled={busy}>
                <Share2 strokeWidth={1.75} aria-hidden />
                Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => onExport("mrpack")} disabled={busy}>
                <PackageOpen strokeWidth={1.75} aria-hidden />
                Export as .mrpack
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onExport("zip")} disabled={busy}>
                <FileArchive strokeWidth={1.75} aria-hidden />
                Export as .zip
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </section>

      <section className="flex flex-col gap-2 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-body font-medium text-foreground">Recently played worlds</h3>
          <Button asChild variant="link" size="xs">
            <Link to={`/instances/${encodeURIComponent(instance.id)}/worlds`}>
              View all worlds
            </Link>
          </Button>
        </div>

        {worldsError !== null ? (
          <ErrorState
            message="Could not load recently played worlds."
            details={worldsError}
            onRetry={() => void loadWorlds()}
            className="border-0 bg-transparent py-6"
          />
        ) : worlds === null ? (
          showWorldsSkeleton ? (
            <RecentWorldsSkeleton />
          ) : (
            <div aria-busy="true" className="min-h-24" />
          )
        ) : recentWorlds.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-4 py-6 text-center text-secondary text-muted-foreground">
            No recently played worlds yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            {recentWorlds.map((world) => (
              <div
                key={world.folder}
                className="flex items-center justify-between gap-3 border-t border-border px-3 py-2.5 first:border-t-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <Globe className="size-4" strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-body font-medium text-foreground">
                      {world.name}
                    </p>
                    <p className="truncate text-meta text-muted-foreground">
                      {formatWorldSize(world.size)}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-meta text-muted-foreground tabular-nums">
                  {formatLastPlayed(world.lastPlayed)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/** Placeholder rows for the recent-worlds list while it loads. */
function RecentWorldsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      <span className="sr-only">Loading recently played worlds</span>
      {Array.from({ length: 2 }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 border-t border-border px-3 py-2.5 first:border-t-0"
          aria-hidden
        >
          <div className="skeleton size-10 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="skeleton h-3 w-32 max-w-full rounded-sm" />
            <div className="skeleton h-2.5 w-20 max-w-full rounded-sm" />
          </div>
        </div>
      ))}
    </div>
  );
}
