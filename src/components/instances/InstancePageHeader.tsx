// Header for the full instance page: identity, version badges and the main
// play/stop/install action.

import { useState } from "react";
import {
  ArrowLeft,
  Download,
  FolderOpen,
  LoaderCircle,
  Pencil,
  Play,
  Square,
} from "lucide-react";

import { InlineInstanceName } from "@/components/instances/InlineInstanceName";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import { formatLoaderName } from "@/components/instances/instanceFormat";
import { StatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

/** Large instance header shown above the instance tabs. */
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
      : `${formatLoaderName(instance.loader)}${instance.loaderVersion ? ` ${instance.loaderVersion}` : ""}`;

  return (
    <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border bg-surface-variant px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onBack}
          aria-label="Back to instances"
          title="Back to instances"
        >
          <ArrowLeft />
        </Button>

        <div className="shrink-0 rounded-md border border-border">
          <InstanceIcon
            icon={instance.icon}
            instanceId={instance.id}
            boxClassName="size-14"
            glyphClassName="size-7"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <InlineInstanceName
              value={instance.name}
              editing={editing}
              onStartRename={() => setEditing(true)}
              onCancelRename={() => setEditing(false)}
              onSave={onRename}
              editOnClick
              heading
              className="h-8 text-[24px] font-bold leading-8 tracking-[-0.2px] text-foreground"
            />
            {!editing && (
              <Pencil className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="tabular-nums">
              {instance.mcVersion}
            </Badge>
            <Badge className="tabular-nums">{loaderText}</Badge>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {running && <StatusBadge status="running" label="Running" />}

        <Button
          type="button"
          variant="secondary"
          size="lg"
          onClick={onOpenFolder}
          disabled={busy}
        >
          <FolderOpen />
          Open folder
        </Button>

        {running ? (
          <Button type="button" size="lg" onClick={onStop} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Square />}
            Stop
          </Button>
        ) : !installed ? (
          <Button type="button" size="lg" onClick={onInstall} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
            Install
          </Button>
        ) : (
          <Button type="button" size="lg" onClick={onPlay} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Play />}
            Play
          </Button>
        )}
      </div>
    </header>
  );
}
