// One tile in the instances grid. It follows the calm card layout from
// DESIGN.md and shares its actions menu with the list view.

import { useState } from "react";
import { Clock3, Download, LoaderCircle, Play, ScrollText, Square } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceActionsMenu } from "@/components/instances/InstanceActionsMenu";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import {
  formatLastPlayed,
  formatLoaderName,
  formatPlayTime,
} from "@/components/instances/instanceFormat";
import type { Instance } from "@/lib/instances";

interface InstanceCardProps {
  /** The instance shown by this card. */
  instance: Instance;
  /** All group names available in the move-to-group menu. */
  groups: string[];
  /** Called when the user chooses "Settings". */
  onSettings: (instance: Instance) => void;
  /** Called when the user chooses "Delete". */
  onDelete: (instance: Instance) => void;
  /** Called when the user chooses "Duplicate". */
  onDuplicate: (instance: Instance) => void;
  /** Called when the user chooses "Rename". */
  onRename: (instance: Instance) => void;
  /** Called when the user chooses "Open folder". */
  onOpenFolder: (instance: Instance) => void;
  /** Called when the user chooses a destination in "Move to group". */
  onMoveToGroup: (instance: Instance, group: string | null) => void;
  /** Called when the user chooses an export format. */
  onExport: (instance: Instance, kind: "mrpack" | "zip") => void;
  /** Called when the user presses "Install" for missing files. */
  onInstall: (instance: Instance) => void;
  /** Called when the user presses "Play". */
  onPlay: (instance: Instance) => void;
  /** Called when the user presses "Stop". */
  onKill: (instance: Instance) => void;
  /** Called when the user chooses "Show logs". */
  onShowLog: (instance: Instance) => void;
  /** Called when the user starts dragging this card between groups. */
  onDragStart: (instance: Instance) => void;
  /** Called when a drag of this card ended. */
  onDragEnd: () => void;
  /** Whether this instance's Minecraft files are already installed. */
  installed: boolean;
  /** Whether the game is running right now. */
  running: boolean;
  /** True while the game is starting. */
  launching: boolean;
  /** Whether any log lines were collected for this instance. */
  hasLog: boolean;
  /** True while an action on this instance is running. */
  busy: boolean;
  /** True while this card is being dragged. */
  dragging: boolean;
  /** Whether this card's name is being edited in place. */
  renaming: boolean;
  /** Starts inline renaming. */
  onRenameStart: (instance: Instance) => void;
  /** Cancels inline renaming. */
  onRenameCancel: () => void;
  /** Saves an inline rename and reports whether it succeeded. */
  onRenameSave: (instance: Instance, name: string) => Promise<boolean>;
}

/** One instance tile; the menu opens from right-click or the three-dot button. */
export function InstanceCard({
  instance,
  groups,
  onSettings,
  onDelete,
  onDuplicate,
  onRename,
  onOpenFolder,
  onMoveToGroup,
  onExport,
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
  renaming,
  onRenameStart,
  onRenameCancel,
  onRenameSave,
}: InstanceCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <article
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      draggable={!renaming}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", instance.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(instance);
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "group relative flex min-h-[158px] flex-col justify-between rounded-md border border-border bg-surface-container p-4 transition-state",
        "hover:border-link/40",
        dragging && "opacity-40",
      )}
      // Off-screen cards cost no layout or paint until they approach the view.
      style={{ contentVisibility: "auto", containIntrinsicSize: "0 158px" }}
    >
      <div>
        <div className="flex min-w-0 items-start gap-3">
          <InstanceIcon
            icon={instance.icon}
            instanceId={instance.id}
            boxClassName="size-10 shrink-0"
            glyphClassName="size-5"
          />

          <div className="min-w-0 flex-1">
            <InlineInstanceName
              value={instance.name}
              editing={renaming}
              onStartRename={() => onRenameStart(instance)}
              onCancelRename={onRenameCancel}
              onSave={(name) => onRenameSave(instance, name)}
            />
            <p className="mt-0.5 truncate text-[12px] leading-4 text-muted-foreground">
              {instance.mcVersion} - {formatLoaderName(instance.loader)}
            </p>
          </div>

          {running && <StatusBadge status="running" className="shrink-0" />}
        </div>

        <div className="mt-3 flex items-center gap-1.5 text-[12px] leading-4 text-muted-foreground">
          <Clock3 className="size-3.5 shrink-0" />
          <span className="truncate">{formatLastPlayed(instance.lastPlayed)}</span>
        </div>
        {instance.playTime > 0 && (
          <p className="mt-1 text-[12px] leading-4 text-muted-foreground">
            {formatPlayTime(instance.playTime)}
          </p>
        )}
        {instance.notes.trim() !== "" && (
          <p
            className="mt-1 line-clamp-2 text-[12px] leading-4 text-muted-foreground"
            title={instance.notes}
          >
            {instance.notes}
          </p>
        )}
      </div>

      <footer className="mt-4 flex items-center justify-between gap-2 border-t border-outline-variant pt-3">
        <div className="flex min-w-0 items-center gap-1.5">
          {running ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => onKill(instance)}
                disabled={busy}
              >
                <Square />
                Stop
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onShowLog(instance)}
              >
                <ScrollText />
                Show logs
              </Button>
            </>
          ) : launching ? (
            <Button type="button" size="sm" disabled>
              <LoaderCircle className="animate-spin" />
              Starting…
            </Button>
          ) : !installed ? (
            <Button
              type="button"
              size="sm"
              onClick={() => onInstall(instance)}
              disabled={busy}
            >
              <Download />
              Install
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => onPlay(instance)}
              disabled={busy}
            >
              <Play />
              Play
            </Button>
          )}

          {!running && hasLog && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onShowLog(instance)}
            >
              <ScrollText />
              Show logs
            </Button>
          )}
        </div>

        <InstanceActionsMenu
          instance={instance}
          groups={groups}
          running={running}
          installed={installed}
          busy={busy || renaming}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onPlay={onPlay}
          onOpenFolder={onOpenFolder}
          onDuplicate={onDuplicate}
          onRename={onRename}
          onMoveToGroup={onMoveToGroup}
          onExport={onExport}
          onSettings={onSettings}
          onDelete={onDelete}
        />
      </footer>
    </article>
  );
}
