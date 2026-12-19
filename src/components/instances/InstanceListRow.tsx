// One row in the instances list table: tinted 40px tile, name and metadata,
// last played and the row actions (Play/Stop, logs, menu).

import { memo, useRef, useState } from "react";
import {
  Download,
  LoaderCircle,
  Play,
  ScrollText,
  Square,
} from "lucide-react";
import { cn } from "cn";

import { StatusBadge } from "@/components/StatusBadge";
import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceActionsMenu } from "@/components/instances/InstanceActionsMenu";
import type { InstanceInlineProgress } from "@/components/instances/InstanceCard";
import { InstanceTile } from "@/components/instances/InstanceTile";
import {
  formatLastPlayed,
  formatLoaderName,
} from "@/components/instances/instanceFormat";
import { Button } from "@/components/ui/button";
import { DataTableRow } from "@/components/ui/data-table";
import { Progress } from "@/components/ui/progress";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Instance } from "@/lib/instances";

interface InstanceListRowProps {
  instance: Instance;
  groups: string[];
  selected?: boolean;
  onOpen: (instance: Instance, source?: HTMLElement | null) => void;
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
  /** Stagger delay index, only supplied on the first load. */
  staggerIndex?: number;
}

/** One draggable instance row inside the framed list table. */
export const InstanceListRow = memo(function InstanceListRow({
  instance,
  groups,
  selected = false,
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
  staggerIndex,
}: InstanceListRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement | null>(null);

  const playDisabled = busy || renaming || launching || installProgress !== null;
  const playLabel = running
    ? `Stop game for ${instance.name}`
    : !installed
      ? `Install ${instance.name}`
      : launching
        ? `Starting ${instance.name}`
        : `Play ${instance.name}`;

  const playButton = running ? (
    <Button
      type="button"
      variant="destructive"
      size="icon"
      aria-label={playLabel}
      disabled={busy}
      onClick={() => onKill(instance)}
    >
      <Square strokeWidth={1.75} />
    </Button>
  ) : launching ? (
    <Button type="button" variant="ghost" size="icon" aria-label={playLabel} disabled>
      <LoaderCircle className="animate-spin" strokeWidth={1.75} />
    </Button>
  ) : !installed ? (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={playLabel}
      disabled={playDisabled}
      className="instance-play"
      onClick={() => onInstall(instance)}
    >
      <Download strokeWidth={1.75} />
    </Button>
  ) : (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={playLabel}
      disabled={playDisabled}
      className="instance-play"
      onClick={() => onPlay(instance)}
    >
      <Play strokeWidth={1.75} />
    </Button>
  );

  return (
    <DataTableRow
      ref={(node) => {
        rowRef.current = node;
        flipRef?.(node);
      }}
      tabIndex={0}
      selected={selected}
      enterIndex={staggerIndex}
      data-dragging={dragging ? "true" : undefined}
      onClick={(event) => {
        if (renaming) return;
        const target = event.target as HTMLElement | null;
        if (target?.closest("button, input, form, a")) return;
        onOpen(instance, rowRef.current);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" && !renaming) {
          event.preventDefault();
          onOpen(instance, rowRef.current);
        }
      }}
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
        "inst-table-row w-full cursor-pointer outline-none",
        "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
        dragging && "opacity-40",
      )}
    >
      <InstanceTile instance={instance} size={40} running={running} />

      <div className="dt-name flex min-w-0 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <span data-vt-name="" className="flex min-w-0 flex-1">
            <InlineInstanceName
              value={instance.name}
              editing={renaming}
              onStartRename={() => onRenameStart(instance)}
              onCancelRename={onRenameCancel}
              onSave={(name) => onRenameSave(instance, name)}
            />
          </span>
          {running && <StatusBadge status="running" className="shrink-0" />}
        </div>
        <p className="dt-secondary mt-1 truncate text-meta text-muted-foreground">
          {formatLoaderName(instance.loader)} · {instance.mcVersion}
        </p>

        <div
          className="collapse-grid"
          data-collapsed={installProgress === null ? "true" : "false"}
          aria-hidden={installProgress === null}
        >
          <div className="collapse-inner">
            <div className="flex items-center gap-2 pt-2">
              <Progress
                value={installProgress?.percent ?? 0}
                aria-label={`${instance.name} progress`}
                className="min-w-0 flex-1"
              />
              <span className="shrink-0 text-meta text-muted-foreground tabular-nums">
                {installProgress?.percent ?? 0}%
              </span>
            </div>
          </div>
        </div>
      </div>

      <span className="dt-cell inst-col-version">{instance.mcVersion}</span>
      <span className="dt-cell inst-col-loader">
        {formatLoaderName(instance.loader)}
      </span>
      <span className="dt-cell inst-col-played">
        {formatLastPlayed(instance.lastPlayed)}
      </span>

      <div
        className="inst-col-actions"
        onClick={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <Tooltip>
          <TooltipTrigger asChild>{playButton}</TooltipTrigger>
          <TooltipContent side="bottom">{playLabel}</TooltipContent>
        </Tooltip>

        {(running || hasLog) && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Show logs for ${instance.name}`}
                onClick={() => onShowLog(instance)}
              >
                <ScrollText strokeWidth={1.75} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Show logs</TooltipContent>
          </Tooltip>
        )}

        <InstanceActionsMenu
          instance={instance}
          groups={groups}
          running={running}
          installed={installed}
          hasLog={hasLog}
          busy={busy || renaming}
          open={menuOpen}
          onOpenChange={setMenuOpen}
          onOpen={(target) => onOpen(target)}
          onPlay={onPlay}
          onOpenFolder={onOpenFolder}
          onDuplicate={onDuplicate}
          onRename={onRename}
          onMoveToGroup={onMoveToGroup}
          onExport={onExport}
          onSettings={onSettings}
          onDelete={onDelete}
          onShowLog={onShowLog}
        />
      </div>
    </DataTableRow>
  );
});
