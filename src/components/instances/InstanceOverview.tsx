// Overview tab for one instance: play statistics, autosaving notes, quick
// actions and recently played worlds.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Copy,
  FileArchive,
  FolderOpen,
  LoaderCircle,
  PackageOpen,
  Share2,
  Trees,
} from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";

import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { formatLastPlayed, formatPlayTime } from "@/components/instances/instanceFormat";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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

  const recentWorlds = (worlds ?? [])
    .filter((world) => world.lastPlayed !== null)
    .sort((left, right) => (right.lastPlayed ?? 0) - (left.lastPlayed ?? 0))
    .slice(0, 3);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section className="flex flex-col gap-1 rounded-md border border-border bg-surface-container p-3.5">
          <span className="text-[12px] leading-4 text-muted-foreground">Last played</span>
          <span className="text-[15px] font-bold leading-5 text-foreground">
            {formatLastPlayed(instance.lastPlayed)}
          </span>
          <span className="text-[12px] leading-4 text-muted-foreground">
            {instance.lastPlayed === null
              ? "This instance has not been played yet"
              : new Date(instance.lastPlayed).toLocaleString()}
          </span>
        </section>

        <section className="flex flex-col gap-1 rounded-md border border-border bg-surface-container p-3.5">
          <span className="text-[12px] leading-4 text-muted-foreground">Total playtime</span>
          <span className="text-[15px] font-bold leading-5 text-foreground tabular-nums">
            {formatPlayTime(instance.playTime)}
          </span>
          <span className="text-[12px] leading-4 text-muted-foreground">
            Total time spent in Minecraft
          </span>
        </section>
      </div>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="instance-overview-notes">Notes</Label>
          <span className="flex items-center gap-1 text-[12px] text-muted-foreground" aria-live="polite">
            {notesState === "saving" && <LoaderCircle className="size-3 animate-spin" />}
            {notesState === "saving" && "Saving…"}
            {notesState === "saved" && "Saved"}
            {notesState === "error" && (
              <Button variant="link" size="xs" onClick={() => queueNotesSave(notes)}>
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
          placeholder="What this instance is for, seed, to-do…"
          maxLength={2000}
          className="min-h-28 resize-y"
        />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase">
          Quick actions
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onDuplicate}
            disabled={busy}
          >
            <Copy />
            Duplicate
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" disabled={busy}>
                <Share2 />
                Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => onExport("mrpack")} disabled={busy}>
                <PackageOpen />
                Export as .mrpack
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onExport("zip")} disabled={busy}>
                <FileArchive />
                Export as .zip
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            variant="secondary"
            onClick={onOpenFolder}
            disabled={busy}
          >
            <FolderOpen />
            Open folder
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase">
            Recently played worlds
          </h2>
          <Button asChild variant="link" size="sm">
            <Link to={`/instances/${encodeURIComponent(instance.id)}/worlds`}>View all worlds</Link>
          </Button>
        </div>

        {worldsError !== null ? (
          <ErrorState
            message="Could not load recently played worlds."
            onRetry={() => void loadWorlds()}
            className="min-h-32"
          />
        ) : worlds === null ? (
          <LoadingSkeleton variant="rows" count={2} />
        ) : recentWorlds.length === 0 ? (
          <div className="rounded-md border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
            No recently played worlds yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-border bg-surface-container">
            {recentWorlds.map((world) => (
              <div
                key={world.folder}
                className="flex items-center justify-between gap-3 border-b border-outline-variant px-3.5 py-2.5 last:border-b-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface-variant text-link">
                    <Trees className="size-4" aria-hidden />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-bold leading-5 text-foreground">
                      {world.name}
                    </p>
                    <p className="truncate text-[12px] leading-4 text-muted-foreground">
                      {formatWorldSize(world.size)}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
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
