// One row in the instances list table. It shares the action menu and inline
// rename behavior with the grid card.

import { useState } from "react";
import { Download, LoaderCircle, Play, Square } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceActionsMenu } from "@/components/instances/InstanceActionsMenu";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import {
  formatLastPlayed,
  formatLoaderName,
} from "@/components/instances/instanceFormat";
import type { Instance } from "@/lib/instances";

interface InstanceListRowProps {
  /** The instance shown by this row. */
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
  /** Called when the user starts dragging this row between groups. */
  onDragStart: (instance: Instance) => void;
  /** Called when a drag of this row ended. */
  onDragEnd: () => void;
  /** Whether this instance's Minecraft files are already installed. */
  installed: boolean;
  /** Whether the game is running right now. */
  running: boolean;
  /** True while the game is starting. */
  launching: boolean;
  /** True while an action on this instance is running. */
  busy: boolean;
  /** True while this row is being dragged. */
  dragging: boolean;
  /** Whether this row's name is being edited in place. */
  renaming: boolean;
  /** Starts inline renaming. */
  onRenameStart: (instance: Instance) => void;
  /** Cancels inline renaming. */
  onRenameCancel: () => void;
  /** Saves an inline rename and reports whether it succeeded. */
  onRenameSave: (instance: Instance, name: string) => Promise<boolean>;
}

/** One draggable instance row inside the framed list table. */
export function InstanceListRow({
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
  onDragStart,
  onDragEnd,
  installed,
  running,
  launching,
  busy,
  dragging,
  renaming,
  onRenameStart,
  onRenameCancel,
  onRenameSave,
}: InstanceListRowProps) {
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
        "grid min-w-0 grid-cols-[36px_minmax(110px,1fr)_76px_64px_92px_112px] items-center gap-2 border-t border-outline-variant px-4 py-2.5 transition-state hover:bg-surface-container-high/50",
        dragging && "opacity-40",
      )}
    >
      <InstanceIcon
        icon={instance.icon}
        instanceId={instance.id}
        boxClassName="size-7 shrink-0"
        glyphClassName="size-4"
      />

      <div className="flex min-w-0 items-center gap-2">
        <InlineInstanceName
          value={instance.name}
          editing={renaming}
          onStartRename={() => onRenameStart(instance)}
          onCancelRename={onRenameCancel}
          onSave={(name) => onRenameSave(instance, name)}
          className="text-[13px]"
        />
        {running && <StatusBadge status="running" />}
      </div>

      <span className="truncate text-[12px] text-muted-foreground tabular-nums">
        {instance.mcVersion}
      </span>
      <span className="truncate text-[12px] text-muted-foreground">
        {formatLoaderName(instance.loader)}
      </span>
      <span className="truncate text-[12px] text-muted-foreground">
        {formatLastPlayed(instance.lastPlayed)}
      </span>

      <div className="flex min-w-0 items-center justify-end gap-1">
        {running ? (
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
      </div>
    </article>
  );
}
