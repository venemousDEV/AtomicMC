// One row in the instances list table (40px icon, 15px bold name, tonal Play).

import { useState, type CSSProperties } from "react";
import { Download, LoaderCircle, Play, ScrollText, Square } from "lucide-react";
import { cn } from "cn";

import { StatusBadge } from "@/components/StatusBadge";
import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceActionsMenu } from "@/components/instances/InstanceActionsMenu";
import type { InstanceInlineProgress } from "@/components/instances/InstanceCard";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import {
  formatLastPlayed,
  formatLoaderName,
} from "@/components/instances/instanceFormat";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { Instance } from "@/lib/instances";

interface InstanceListRowProps {
  instance: Instance;
  groups: string[];
  onSelect: (instance: Instance) => void;
  onOpen: (instance: Instance) => void;
  onSettings: (instance: Instance) => void;
  onDelete: (instance: Instance) => void;
  onDuplicate: (instance: Instance) => void;
  onRename: (instance: Instance) => void;
  onOpenFolder: (instance: Instance) => void;
  onMoveToGroup: (instance: Instance, group: string | null) => void;
  onExport: (instance: Instance, kind: "mrpack" | "zip") => void;
  onInstall: (instance: Instance) => void;
  onPlay: (instance: Instance) => void;
  onKill: (instance: Instance) => void;
  onShowLog: (instance: Instance) => void;
  onDragStart: (instance: Instance) => void;
  onDragEnd: () => void;
  selected: boolean;
  installed: boolean;
  running: boolean;
  launching: boolean;
  installProgress: InstanceInlineProgress | null;
  hasLog: boolean;
  busy: boolean;
  dragging: boolean;
  renaming: boolean;
  onRenameStart: (instance: Instance) => void;
  onRenameCancel: () => void;
  onRenameSave: (instance: Instance, name: string) => Promise<boolean>;
  flipRef?: (node: HTMLElement | null) => void;
  staggerIndex?: number;
}

/** One draggable instance row inside the framed list table. */
export function InstanceListRow({
  instance,
  groups,
  onSelect,
  onOpen,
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
  selected,
  installed,
  running,
  launching,
  installProgress,
  hasLog,
  busy,
  dragging,
  renaming,
  onRenameStart,
  onRenameCancel,
  onRenameSave,
  flipRef,
  staggerIndex = 0,
}: InstanceListRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <article
      ref={flipRef}
      tabIndex={0}
      aria-selected={selected}
      data-selected={selected ? "true" : "false"}
      onClick={() => onSelect(instance)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") {
          event.preventDefault();
          onOpen(instance);
        } else if (event.key === " ") {
          event.preventDefault();
          onSelect(instance);
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onSelect(instance);
        setMenuOpen(true);
      }}
      draggable={!renaming}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", instance.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(instance);
      }}
      onDragEnd={onDragEnd}
      style={{ "--stagger-index": staggerIndex } as CSSProperties}
      className={cn(
        "item-enter relative grid min-w-0 cursor-default grid-cols-[44px_minmax(100px,1fr)_72px_68px_92px_132px] items-center gap-2 border-t border-outline-variant px-4 py-2.5 outline-none transition-state",
        "hover:bg-surface-container-high",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        selected && "bg-selected/40 dark:bg-selected/20",
        dragging && "scale-[0.99] opacity-40",
      )}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onOpen(instance);
        }}
        aria-label={`Open ${instance.name}`}
        title={`Open ${instance.name}`}
        className="flex size-10 items-center justify-center rounded-md transition-state hover:scale-[1.04] active:scale-[0.95]"
      >
        <InstanceIcon
          icon={instance.icon}
          instanceId={instance.id}
          boxClassName="size-10 shrink-0"
          glyphClassName="size-5"
        />
      </button>

      <div className="flex min-w-0 flex-col justify-center">
        <div className="flex min-w-0 items-center gap-2">
          <InlineInstanceName
            value={instance.name}
            editing={renaming}
            onStartRename={() => onRenameStart(instance)}
            onCancelRename={onRenameCancel}
            onSave={(name) => onRenameSave(instance, name)}
            className="text-[15px] font-bold leading-5"
          />
          {running && <StatusBadge status="running" className="shrink-0" />}
        </div>

        <div
          className="collapse-grid"
          data-collapsed={installProgress === null ? "true" : "false"}
          aria-hidden={installProgress === null}
        >
          <div className="collapse-inner">
            <div className="flex items-center gap-2 pt-1.5">
              <Progress
                value={installProgress?.percent ?? 0}
                aria-label={`${instance.name} progress`}
                className="h-1.5 flex-1"
              />
              <span className="shrink-0 font-mono text-[11px] font-bold text-link tabular-nums">
                {installProgress?.percent ?? 0}%
              </span>
            </div>
          </div>
        </div>
      </div>

      <span className="truncate text-[12px] text-muted-foreground tabular-nums">
        {instance.mcVersion}
      </span>
      <span className="truncate text-[12px] text-muted-foreground">
        {formatLoaderName(instance.loader)}
      </span>
      <span className="truncate text-[12px] text-muted-foreground tabular-nums">
        {formatLastPlayed(instance.lastPlayed)}
      </span>

      <div
        className="flex min-w-0 items-center justify-end gap-1"
        onClick={(event) => event.stopPropagation()}
      >
        {running ? (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => onKill(instance)}
            disabled={busy}
          >
            <Square strokeWidth={1.75} />
            Stop
          </Button>
        ) : launching ? (
          <Button type="button" size="sm" variant="tonal" disabled>
            <LoaderCircle className="animate-spin" strokeWidth={1.75} />
            Starting…
          </Button>
        ) : !installed ? (
          <Button
            type="button"
            size="sm"
            variant="tonal"
            onClick={() => onInstall(instance)}
            disabled={busy || installProgress !== null}
          >
            <Download strokeWidth={1.75} />
            Install
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="tonal"
            onClick={() => onPlay(instance)}
            disabled={busy}
          >
            <Play strokeWidth={1.75} />
            Play
          </Button>
        )}

        {(running || hasLog) && (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Show logs for ${instance.name}`}
            title="Show logs"
            onClick={() => onShowLog(instance)}
          >
            <ScrollText strokeWidth={1.75} />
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
          onOpen={onOpen}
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
