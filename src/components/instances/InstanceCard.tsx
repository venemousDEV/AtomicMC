// One tile in the instances grid: placeholder icon, name, Minecraft version
// and when it was last played. Right-clicking the card (or using the "..."
// button) opens Edit / Duplicate / Delete. When the instance's Minecraft
// version is not installed yet, a button starts the install.

import { useState } from "react";
import { Blocks, Copy, Download, LoaderCircle, MoreVertical, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

interface InstanceCardProps {
  instance: Instance;
  /** Called when the user picks "Edit" in the menu. */
  onEdit: (instance: Instance) => void;
  /** Called when the user picks "Delete" in the menu (confirm happens next). */
  onDelete: (instance: Instance) => void;
  /** Called when the user picks "Duplicate" in the menu. */
  onDuplicate: (instance: Instance) => void;
  /** Called when the user presses "Install" for a missing version. */
  onInstall: (instance: Instance) => void;
  /** Whether this instance's Minecraft version is already installed. */
  installed: boolean;
  /** True while a duplicate/delete on exactly this instance is running. */
  busy: boolean;
}

/** One instance tile; the menu opens from right-click or the "..." button. */
export function InstanceCard({
  instance,
  onEdit,
  onDelete,
  onDuplicate,
  onInstall,
  installed,
  busy,
}: InstanceCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      // Right-click opens the same menu as the "..." button.
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      className="group relative flex flex-col gap-3 rounded-lg border bg-card p-4 transition-colors hover:border-accent"
    >
      <div className="flex items-start justify-between">
        {/* Placeholder icon; instance.icon stays empty until icons exist. */}
        <div className="flex size-14 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Blocks className="size-7" />
        </div>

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
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDuplicate(instance)} disabled={busy}>
              <Copy />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(instance)} disabled={busy}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={instance.name}>
          {instance.name}
        </p>
        <p className="text-muted-foreground text-sm">Minecraft {instance.mcVersion}</p>
        <p className="text-muted-foreground text-xs">{formatLastPlayed(instance.lastPlayed)}</p>
      </div>

      {instance.group && <Badge label={instance.group} />}

      {/* Playing comes in a later phase; for now the card shows whether the
          version is ready and lets the user install it when it is not. */}
      {installed ? (
        <p className="text-muted-foreground text-xs">Ready to play</p>
      ) : (
        <Button size="sm" onClick={() => onInstall(instance)} disabled={busy}>
          <Download />
          Install
        </Button>
      )}
    </div>
  );
}

/** Small group label, shown under the card text when a group was set. */
function Badge({ label }: { label: string }) {
  return (
    <span className="w-fit rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground text-xs">
      {label}
    </span>
  );
}
