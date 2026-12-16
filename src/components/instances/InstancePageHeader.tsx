// Header for the full instance page: identity, version wording and the main
// play/stop/install action.

import { useState } from "react";
import {
  ArrowLeft,
  Download,
  FolderOpen,
  LoaderCircle,
  Play,
  Square,
} from "lucide-react";

import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceTile } from "@/components/instances/InstanceTile";
import { formatLoaderName } from "@/components/instances/instanceFormat";
import {
  instanceNameTransitionName,
  instanceTileTransitionName,
} from "@/components/instances/instanceTint";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Instance } from "@/lib/instances";

interface InstancePageHeaderProps {
  /** The instance shown by this page. */
  instance: Instance;
  /** Whether this instance's Minecraft files are installed. */
  installed: boolean;
  /** Whether the game is currently running. */
  running: boolean;
  /** Whether a header action is currently working. */
  busy: boolean;
  /** Goes back to the Instances page. */
  onBack: () => void;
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
  busy,
  onBack,
  onRename,
  onPlay,
  onStop,
  onInstall,
  onOpenFolder,
}: InstancePageHeaderProps) {
  const [editing, setEditing] = useState(false);

  const loaderText =
    instance.loader.trim().toLowerCase() === "none"
      ? "Vanilla"
      : `${formatLoaderName(instance.loader)}${
          instance.loaderVersion ? ` ${instance.loaderVersion}` : ""
        }`;

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-border bg-card px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onBack}
              aria-label="Back to instances"
            >
              <ArrowLeft strokeWidth={1.75} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Back to instances</TooltipContent>
        </Tooltip>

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
            {loaderText} on Minecraft {instance.mcVersion}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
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
              <FolderOpen strokeWidth={1.75} />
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
          <Button type="button" size="lg" onClick={onPlay} disabled={busy}>
            {busy ? (
              <LoaderCircle className="animate-spin" strokeWidth={1.75} />
            ) : (
              <Play strokeWidth={1.75} />
            )}
            Play
          </Button>
        )}
      </div>
    </header>
  );
}
