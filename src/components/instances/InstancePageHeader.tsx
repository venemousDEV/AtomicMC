// Header for the full instance page: identity, version wording and the main
// play/stop/install action.

import { useState } from "react";
import { Download, LoaderCircle, Play, Square } from "lucide-react";

import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceTile } from "@/components/instances/InstanceTile";
import {
  instanceNameTransitionName,
  instanceTileTransitionName,
} from "@/components/instances/instanceTint";
import { StatusBadge } from "@/components/StatusBadge";
import ClickSpark from "@/components/reactbits/ClickSpark";
import Folder from "@/components/reactbits/Folder";
import SpecularButton from "@/components/reactbits/SpecularButton";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Instance } from "@/lib/instances";

/** "14 hours played" style summary of an instance's total play time. */
export function formatPlayedSummary(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "not played yet";
  const hours = Math.floor(seconds / 3600);
  if (hours >= 1) return `${hours} ${hours === 1 ? "hour" : "hours"} played`;
  const minutes = Math.max(1, Math.floor(seconds / 60));
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"} played`;
}

interface InstancePageHeaderProps {
  /** The instance shown by this page. */
  instance: Instance;
  /** Whether this instance's Minecraft files are installed. */
  installed: boolean;
  /** Whether the game is currently running. */
  running: boolean;
  /** Whether this instance belongs to a sharing group. */
  shared?: boolean;
  /** Whether a header action is currently working. */
  busy: boolean;
  /** Saves an inline name change. */
  onRename: (name: string) => Promise<boolean>;
  /** Starts the game. */
  onPlay: () => void;
  /** Stops the running game. */
  onStop: () => void;
  /** Starts installing the missing Minecraft files. */
  onInstall: () => void;
  /** Opens the instance's game folder. */
  onOpenFolder: () => void;
}

/** Header shown above the instance tabs. */
export function InstancePageHeader({
  instance,
  installed,
  running,
  shared = false,
  busy,
  onRename,
  onPlay,
  onStop,
  onInstall,
  onOpenFolder,
}: InstancePageHeaderProps) {
  const [editing, setEditing] = useState(false);

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <span
          className="inline-flex shrink-0"
          data-vt-tile=""
          style={{ viewTransitionName: instanceTileTransitionName(instance.id) }}
        >
          <InstanceTile instance={instance} size={48} running={running} />
        </span>

        <div className="flex min-w-0 flex-col gap-1">
          <div
            data-vt-name=""
            style={{ viewTransitionName: instanceNameTransitionName(instance.id) }}
            className="min-w-0"
          >
            <InlineInstanceName
              value={instance.name}
              editing={editing}
              onStartRename={() => setEditing(true)}
              onCancelRename={() => setEditing(false)}
              onSave={onRename}
              editOnClick
              heading
            />
          </div>
          <p className="truncate text-secondary text-muted-foreground">
            Minecraft {instance.mcVersion}, {formatPlayedSummary(instance.playTime)}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {shared && <StatusBadge status="active" label="Shared" />}
        {running && <StatusBadge status="running" label="Running" />}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={onOpenFolder}
              disabled={busy}
              aria-label="Open instance folder"
            >
              {/* React Bits Folder: the folder face of the button. It is
                  decorative here; the button itself owns the click. */}
              <span className="pointer-events-none flex items-center justify-center">
                <Folder
                  decorative
                  size={0.1}
                  color="var(--primary)"
                  paperColor="var(--card)"
                />
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Open instance folder</TooltipContent>
        </Tooltip>

        {running ? (
          <Button
            type="button"
            size="lg"
            variant="destructive"
            onClick={onStop}
            disabled={busy}
          >
            {busy ? (
              <LoaderCircle className="animate-spin" strokeWidth={1.75} />
            ) : (
              <Square strokeWidth={1.75} />
            )}
            Stop game
          </Button>
        ) : !installed ? (
          <Button type="button" size="lg" onClick={onInstall} disabled={busy}>
            {busy ? (
              <LoaderCircle className="animate-spin" strokeWidth={1.75} />
            ) : (
              <Download strokeWidth={1.75} />
            )}
            Install
          </Button>
        ) : (
          // React Bits ClickSpark: the Play burst in the active accent.
          <ClickSpark
            sparkColor="var(--primary)"
            sparkSize={10}
            sparkRadius={24}
            sparkCount={8}
            sparkWidth={2}
            duration={300}
            easing="ease-out"
            disabled={busy}
          >
            {/* React Bits SpecularButton: the page header's primary Play action. */}
            <SpecularButton
              size="lg"
              radius={8}
              onClick={onPlay}
              disabled={busy}
              tint="var(--primary)"
              tintOpacity={1}
              textColor="var(--primary-foreground)"
              lineColor="var(--foreground)"
              baseColor="var(--primary)"
            >
              {busy ? (
                <LoaderCircle className="animate-spin" strokeWidth={1.75} />
              ) : (
                <Play strokeWidth={1.75} />
              )}
              Play
            </SpecularButton>
          </ClickSpark>
        )}
      </div>
    </header>
  );
}
