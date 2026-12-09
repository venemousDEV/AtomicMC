// One tile in the instances grid. Displays the instance's newest screenshot
// lazily under a ~76% navy overlay with a compact 24px icon next to the name,
// or a solid navy tile with a 56px icon when no screenshot exists.

import { useState, type CSSProperties } from "react";
import {
  Clock3,
  Download,
  Hourglass,
  LoaderCircle,
  Play,
  ScrollText,
  Square,
} from "lucide-react";
import { cn } from "cn";

import { StatusBadge } from "@/components/StatusBadge";
import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceActionsMenu } from "@/components/instances/InstanceActionsMenu";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import {
  formatLastPlayed,
  formatLoaderName,
  formatPlayTime,
} from "@/components/instances/instanceFormat";
import { useInstanceCover } from "@/components/instances/useInstanceCover";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { Instance } from "@/lib/instances";

export interface InstanceInlineProgress {
  percent: number;
  stageLabel: string;
}

interface InstanceCardProps {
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

/** One instance card with cover banner, adaptive icon size, and larger tonal Play button. */
export function InstanceCard({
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
}: InstanceCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { containerRef, coverUrl, loaded, onImageLoad } = useInstanceCover(instance.id, 480);
  const hasCover = coverUrl !== null;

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
        "item-enter group relative flex flex-col overflow-hidden rounded-md border bg-card outline-none transition-state",
        "hover:border-link/50",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        !renaming && "active:scale-[0.99]",
        selected ? "border-link bg-selected/15 dark:bg-surface-container-high/70" : "border-border",
        dragging && "scale-[0.98] opacity-40",
      )}
    >
      {/* Cover area: newest screenshot with ~76% navy overlay + 24px icon, or solid navy tile + 56px icon. */}
      <div
        ref={containerRef}
        className="relative flex min-h-[108px] flex-col justify-end overflow-hidden bg-cover-fallback p-4"
      >
        {hasCover && (
          <>
            <img
              src={coverUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onLoad={onImageLoad}
              className={cn(
                "pointer-events-none absolute inset-0 size-full object-cover transition-opacity duration-[var(--motion-surface-enter-duration)] ease-[var(--motion-surface-enter-ease)]",
                loaded ? "opacity-100" : "opacity-0",
              )}
            />
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-cover-overlay" />
          </>
        )}

        {running && (
          <div className="relative z-10 mb-2 flex justify-end">
            <StatusBadge status="running" className="dark:bg-cover-fallback/90" />
          </div>
        )}

        {hasCover ? (
          <div className="relative z-10 min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpen(instance);
                }}
                aria-label={`Open ${instance.name}`}
                title={`Open ${instance.name}`}
                className="-m-1 flex size-8 shrink-0 items-center justify-center rounded-sm transition-state hover:scale-[1.06] active:scale-[0.95]"
              >
                <InstanceIcon
                  icon={instance.icon}
                  instanceId={instance.id}
                  boxClassName="size-6 rounded-sm bg-cover-fallback/80"
                  glyphClassName="size-3.5"
                />
              </button>
              <InlineInstanceName
                value={instance.name}
                editing={renaming}
                onStartRename={() => onRenameStart(instance)}
                onCancelRename={onRenameCancel}
                onSave={(name) => onRenameSave(instance, name)}
                className={renaming ? undefined : "text-sidebar-foreground"}
              />
            </div>
            <p className="mt-1 truncate text-[12px] leading-4 text-sidebar-foreground/95 tabular-nums">
              {instance.mcVersion} · {formatLoaderName(instance.loader)}
            </p>
          </div>
        ) : (
          <div className="relative z-10 flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onOpen(instance);
              }}
              aria-label={`Open ${instance.name}`}
              title={`Open ${instance.name}`}
              className="shrink-0 rounded-md transition-state hover:scale-[1.03] active:scale-[0.96]"
            >
              <InstanceIcon
                icon={instance.icon}
                instanceId={instance.id}
                boxClassName="size-14 bg-white/10"
                glyphClassName="size-7"
              />
            </button>

            <div className="min-w-0 flex-1">
              <InlineInstanceName
                value={instance.name}
                editing={renaming}
                onStartRename={() => onRenameStart(instance)}
                onCancelRename={onRenameCancel}
                onSave={(name) => onRenameSave(instance, name)}
                className={renaming ? undefined : "text-sidebar-foreground"}
              />
              <p className="mt-0.5 truncate text-[12px] leading-4 text-sidebar-muted tabular-nums">
                {instance.mcVersion} · {formatLoaderName(instance.loader)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Card body: comfortable metadata spacing + larger tonal action footer. */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] leading-4 text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Clock3 className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden />
              <span className="truncate tabular-nums">
                {formatLastPlayed(instance.lastPlayed)}
              </span>
            </span>
            {instance.playTime > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1.5 tabular-nums">
                <Hourglass className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden />
                {formatPlayTime(instance.playTime)}
              </span>
            )}
          </div>

          {instance.notes.trim() !== "" && (
            <p
              className="line-clamp-2 text-[12px] leading-4 text-muted-foreground"
              title={instance.notes}
            >
              {instance.notes}
            </p>
          )}

          <div
            className="collapse-grid"
            data-collapsed={installProgress === null ? "true" : "false"}
            aria-hidden={installProgress === null}
          >
            <div className="collapse-inner">
              <div className="pt-1">
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px] leading-4">
                  <span className="truncate text-muted-foreground">
                    {installProgress?.stageLabel ?? ""}
                  </span>
                  <span className="shrink-0 font-mono font-bold text-link tabular-nums">
                    {installProgress?.percent ?? 0}%
                  </span>
                </div>
                <Progress
                  value={installProgress?.percent ?? 0}
                  aria-label={`${instance.name} progress`}
                  className="h-1.5"
                />
              </div>
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 pt-1">
          <div
            className="flex min-w-0 items-center gap-2"
            onClick={(event) => event.stopPropagation()}
          >
            {running ? (
              <Button
                type="button"
                size="default"
                variant="destructive"
                onClick={() => onKill(instance)}
                disabled={busy}
              >
                <Square strokeWidth={1.75} />
                Stop
              </Button>
            ) : launching ? (
              <Button type="button" size="default" variant="tonal" disabled>
                <LoaderCircle className="animate-spin" strokeWidth={1.75} />
                Starting…
              </Button>
            ) : !installed ? (
              <Button
                type="button"
                size="default"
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
                size="default"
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
                size="sm"
                variant="ghost"
                onClick={() => onShowLog(instance)}
              >
                <ScrollText strokeWidth={1.75} />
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
            triggerSize="icon"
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
        </footer>
      </div>
    </article>
  );
}
