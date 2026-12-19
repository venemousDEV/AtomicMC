// One tile in the instances grid: 40px tinted tile, separate Play icon button
// with tooltip, name, loader/version metadata and the actions menu. The whole
// card opens the instance; the card button is focused before Play.
//
// React Bits PixelCard paints a quiet pixel shimmer along the surface on hover.
// TiltedCard wraps it with its tilt turned off (rotateAmplitude 0, parallax 0)
// so nothing on the card rotates, scales or shifts while hovered; the Play
// button and actions menu are marked `data-no-tilt`.

import { useRef, useState, type CSSProperties } from "react";
import {
  Download,
  LoaderCircle,
  Play,
  Square,
} from "lucide-react";
import { cn } from "cn";

import { StatusBadge } from "@/components/StatusBadge";
import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceActionsMenu } from "@/components/instances/InstanceActionsMenu";
import { InstanceTile } from "@/components/instances/InstanceTile";
import {
  formatLoaderName,
} from "@/components/instances/instanceFormat";
import PixelCard from "@/components/reactbits/PixelCard";
import TiltedCard from "@/components/reactbits/TiltedCard";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Instance } from "@/lib/instances";

export interface InstanceInlineProgress {
  percent: number;
  stageLabel: string;
}

interface InstanceCardProps {
  instance: Instance;
  groups: string[];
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

/** One instance card with a tinted tile, separate Play button and actions menu. */
export function InstanceCard({
  instance,
  groups,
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
}: InstanceCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);

  const style =
    staggerIndex === undefined
      ? undefined
      : ({ "--stagger-index": staggerIndex } as CSSProperties);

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
      onClick={(event) => {
        event.stopPropagation();
        onKill(instance);
      }}
    >
      <Square strokeWidth={1.75} />
    </Button>
  ) : launching ? (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={playLabel}
      disabled
    >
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
      onClick={(event) => {
        event.stopPropagation();
        onInstall(instance);
      }}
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
      onClick={(event) => {
        event.stopPropagation();
        onPlay(instance);
      }}
    >
      <Play strokeWidth={1.75} />
    </Button>
  );

  return (
    <article
      ref={(node) => {
        cardRef.current = node;
        flipRef?.(node);
      }}
      draggable={!renaming}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", instance.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(instance);
      }}
      onDragEnd={onDragEnd}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      style={style}
      className={cn(
        "min-w-0",
        staggerIndex !== undefined && "item-enter",
        dragging && "opacity-40",
      )}
    >
      <TiltedCard
        containerWidth="100%"
        containerHeight="100%"
        imageWidth="100%"
        imageHeight="100%"
        radius={8}
        rotateAmplitude={0}
        scaleOnHover={1}
        glare={0}
        shadow={0}
        parallax={0}
        gyroscope={false}
        intro={false}
        className="h-full w-full"
      >
        <PixelCard
          trigger="hover"
          colors={["var(--primary)", "var(--muted-foreground)"]}
          gap={12}
          speed={18}
          pixelSize={2}
          revealDuration={300}
          spotlight={0.3}
          glow={0}
          opacity={0.55}
          fade={0.5}
          radius={8}
          noFocus
          intro={false}
          className="instance-card group relative flex min-w-0 flex-col rounded-lg border p-4 transition-state"
        >
          <button
            type="button"
            aria-label={`Open ${instance.name}`}
            onClick={() => {
              if (!renaming) onOpen(instance, cardRef.current);
            }}
            className="absolute inset-0 z-0 rounded-lg"
          />

          <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2">
            <InstanceTile instance={instance} size={40} running={running} />

            <div
              data-no-tilt=""
              className="pointer-events-auto flex items-center gap-1"
              onClick={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.stopPropagation()}
            >
              <Tooltip>
                <TooltipTrigger asChild>{playButton}</TooltipTrigger>
                <TooltipContent side="bottom">{playLabel}</TooltipContent>
              </Tooltip>

              <InstanceActionsMenu
                instance={instance}
                groups={groups}
                running={running}
                installed={installed}
                hasLog={hasLog}
                busy={busy || renaming}
                open={menuOpen}
                onOpenChange={setMenuOpen}
                triggerSize="icon"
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
          </div>

          <div className="pointer-events-none relative z-10 mt-3 min-w-0">
            <span data-vt-name="" className="block min-w-0">
              <InlineInstanceName
                value={instance.name}
                editing={renaming}
                onStartRename={() => onRenameStart(instance)}
                onCancelRename={onRenameCancel}
                onSave={(name) => onRenameSave(instance, name)}
              />
            </span>
            <p className="mt-1 truncate text-meta text-muted-foreground">
              {formatLoaderName(instance.loader)} · {instance.mcVersion}
            </p>
            {running && (
              <StatusBadge status="running" className="mt-2" />
            )}
          </div>

          <div
            className="collapse-grid relative z-10"
            data-collapsed={installProgress === null ? "true" : "false"}
            aria-hidden={installProgress === null}
          >
            <div className="collapse-inner">
              <div className="pt-3">
                <div className="mb-1 flex items-center justify-between gap-2 text-meta">
                  <span className="truncate text-muted-foreground">
                    {installProgress?.stageLabel ?? ""}
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {installProgress?.percent ?? 0}%
                  </span>
                </div>
                <Progress
                  value={installProgress?.percent ?? 0}
                  aria-label={`${instance.name} progress`}
                />
              </div>
            </div>
          </div>
        </PixelCard>
      </TiltedCard>
    </article>
  );
}
