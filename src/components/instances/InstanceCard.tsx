// One tile in the instances grid: placeholder icon, name, Minecraft version
// and when it was last played. Right-clicking the card (or using the "..."
// button) opens Edit / Duplicate / Delete. The footer plays the game, shows
// a Running state with Kill / Log while it runs, and offers Install when the
// version is not downloaded yet.

import { useState } from "react";
import {
  Copy,
  Download,
  FileArchive,
  LoaderCircle,
  MoreVertical,
  PackageOpen,
  Pencil,
  Play,
  ScrollText,
  Square,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import type { Instance } from "@/lib/instances";

/** Human-friendly "last played" text from an epoch-milliseconds timestamp. */
export function formatLastPlayed(timestamp: number | null): string {
  if (timestamp === null) return "Never played";
  const date = new Date(timestamp);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (timestamp >= startOfToday.getTime()) {
    return `Today, ${date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
  }
  const startOfYesterday = startOfToday.getTime() - 24 * 60 * 60 * 1000;
  if (timestamp >= startOfYesterday) return "Yesterday";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/**
 * Human-friendly total play time from seconds ("3h 25m", "45m").
 * Empty for 0 so never-played cards stay clean.
 */
export function formatPlayTime(seconds: number): string {
  if (seconds <= 0) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m played`;
  if (minutes > 0) return `${minutes}m played`;
  return "Under a minute played";
}

interface InstanceCardProps {
  instance: Instance;
  /** Called when the user picks "Edit" in the menu. */
  onEdit: (instance: Instance) => void;
  /** Called when the user picks "Delete" in the menu (confirm happens next). */
  onDelete: (instance: Instance) => void;
  /** Called when the user picks "Duplicate" in the menu. */
  onDuplicate: (instance: Instance) => void;
  /** Called when the user picks "Export as .mrpack" in the menu. */
  onExportMrpack: (instance: Instance) => void;
  /** Called when the user picks "Export as .zip" in the menu. */
  onExportZip: (instance: Instance) => void;
  /** Called when the user presses "Install" for a missing version. */
  onInstall: (instance: Instance) => void;
  /** Called when the user presses "Play". */
  onPlay: (instance: Instance) => void;
  /** Called when the user presses "Kill" while the game runs. */
  onKill: (instance: Instance) => void;
  /** Called when the user wants to see this instance's log. */
  onShowLog: (instance: Instance) => void;
  /** Called when the user starts dragging this card between groups. */
  onDragStart: (instance: Instance) => void;
  /** Called when a drag of this card ended (dropped or cancelled). */
  onDragEnd: () => void;
  /** Whether this instance's Minecraft version is already installed. */
  installed: boolean;
  /** Whether the game of this instance is running right now. */
  running: boolean;
  /** True while the game is starting (install + spawn in progress). */
  launching: boolean;
  /** Whether any log lines were collected for this instance. */
  hasLog: boolean;
  /** True while a duplicate/delete on exactly this instance is running. */
  busy: boolean;
  /** True while this card is the one being dragged (dims it). */
  dragging: boolean;
}

/** One instance tile; the menu opens from right-click or the "..." button. */
export function InstanceCard({
  instance,
  onEdit,
  onDelete,
  onDuplicate,
  onExportMrpack,
  onExportZip,
  onInstall,
  onPlay,
  onKill,
  onShowLog,
  onDragStart,
  onDragEnd,
  installed,
  running,
  launching,
  hasLog,
  busy,
  dragging,
}: InstanceCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      // Right-click opens the same menu as the "..." button.
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      // Cards can be dragged onto a group section to move the instance.
      draggable
      onDragStart={(event) => {
        // The id travels in the payload for browsers that want it; the page
        // also tracks it in state (dragover cannot read the payload).
        event.dataTransfer.setData("text/plain", instance.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(instance);
      }}
      onDragEnd={onDragEnd}
      className={
        dragging
          ? "group relative flex flex-col gap-3 rounded-lg border bg-card p-4 opacity-40"
          : "group relative flex flex-col gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-accent"
      }
      // The browser skips cards that are scrolled out of sight, so a page
      // with many instances stays smooth. The placeholder size keeps the
      // scrollbar from jumping while the real height is unknown.
      style={{ contentVisibility: "auto", containIntrinsicSize: "0 220px" }}
    >
      <div className="flex items-start justify-between">
        {/* Built-in icon or the uploaded image; "" shows the placeholder. */}
        <InstanceIcon icon={instance.icon} instanceId={instance.id} />

        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${instance.name}`}
              className="opacity-60 group-hover:opacity-100"
            >
              {busy ? <LoaderCircle className="animate-spin" /> : <MoreVertical />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onEdit(instance)}>
              <Pencil />
              Settings…
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDuplicate(instance)} disabled={busy}>
              <Copy />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onExportMrpack(instance)} disabled={busy}>
              <PackageOpen />
              Export as .mrpack
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onExportZip(instance)} disabled={busy}>
              <FileArchive />
              Export as .zip
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(instance)} disabled={busy}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={instance.notes || instance.name}>
          {instance.name}
        </p>
        <p className="text-muted-foreground text-sm">Minecraft {instance.mcVersion}</p>
        <p className="text-muted-foreground text-xs">{formatLastPlayed(instance.lastPlayed)}</p>
        {instance.playTime > 0 && (
          <p className="text-muted-foreground text-xs">{formatPlayTime(instance.playTime)}</p>
        )}
        {instance.notes.trim() !== "" && (
          // Two lines max; the full text is in the settings dialog (and as
          // this line's tooltip).
          <p className="mt-1 line-clamp-2 text-muted-foreground text-xs" title={instance.notes}>
            {instance.notes}
          </p>
        )}
      </div>

      {running ? (
        // While the game runs: show it, and offer the log and Kill.
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-500 text-xs">
            <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
            Running
          </span>
          <Button size="sm" variant="outline" onClick={() => onShowLog(instance)}>
            <ScrollText />
            Log
          </Button>
          <Button size="sm" variant="destructive" onClick={() => onKill(instance)}>
            <Square />
            Kill
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => onPlay(instance)} disabled={busy || launching}>
            {launching ? <LoaderCircle className="animate-spin" /> : <Play />}
            {launching ? "Starting…" : "Play"}
          </Button>
          {!installed && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onInstall(instance)}
              disabled={busy || launching}
            >
              <Download />
              Install
            </Button>
          )}
          {hasLog && (
            <Button size="sm" variant="ghost" onClick={() => onShowLog(instance)}>
              Log
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

