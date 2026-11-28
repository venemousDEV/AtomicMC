import {
  Check,
  Copy,
  FileArchive,
  Folder,
  FolderInput,
  LoaderCircle,
  MoreHorizontal,
  PackageOpen,
  Pencil,
  Play,
  Share2,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Instance } from "@/lib/instances";

interface InstanceActionsMenuProps {
  /** The instance the menu acts on. */
  instance: Instance;
  /** All group names that can be selected. */
  groups: string[];
  /** Whether the game is running. */
  running: boolean;
  /** Whether this instance's Minecraft files are installed. */
  installed: boolean;
  /** Whether an action on this instance is already running. */
  busy: boolean;
  /** Controlled open state, so right-click can open the same menu. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPlay: (instance: Instance) => void;
  onOpenFolder: (instance: Instance) => void;
  onDuplicate: (instance: Instance) => void;
  onRename: (instance: Instance) => void;
  onMoveToGroup: (instance: Instance, group: string | null) => void;
  onExport: (instance: Instance, kind: "mrpack" | "zip") => void;
  onSettings: (instance: Instance) => void;
  onDelete: (instance: Instance) => void;
}

/** Three-dot and right-click menu shared by instance cards and list rows. */
export function InstanceActionsMenu({
  instance,
  groups,
  running,
  installed,
  busy,
  open,
  onOpenChange,
  onPlay,
  onOpenFolder,
  onDuplicate,
  onRename,
  onMoveToGroup,
  onExport,
  onSettings,
  onDelete,
}: InstanceActionsMenuProps) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Actions for ${instance.name}`}
          disabled={busy}
        >
          {busy ? <LoaderCircle className="animate-spin" /> : <MoreHorizontal />}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="min-w-[208px]">
        <DropdownMenuItem
          onSelect={() => onPlay(instance)}
          disabled={running || !installed || busy}
        >
          <Play />
          Play
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onOpenFolder(instance)} disabled={busy}>
          <Folder />
          Open folder
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onDuplicate(instance)} disabled={busy}>
          <Copy />
          Duplicate
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onRename(instance)} disabled={busy}>
          <Pencil />
          Rename
        </DropdownMenuItem>

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <FolderInput />
            Move to group
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-[180px]">
            {groups.map((group) => (
              <DropdownMenuItem
                key={group}
                onSelect={() => onMoveToGroup(instance, group)}
                disabled={instance.group === group}
              >
                {instance.group === group ? <Check /> : <span className="size-4" />}
                {group}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem
              onSelect={() => onMoveToGroup(instance, null)}
              disabled={instance.group === null}
            >
              {instance.group === null ? <Check /> : <span className="size-4" />}
              Ungrouped
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Share2 />
            Export
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-[190px]">
            <DropdownMenuItem onSelect={() => onExport(instance, "mrpack")} disabled={busy}>
              <PackageOpen />
              Export as .mrpack
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onExport(instance, "zip")} disabled={busy}>
              <FileArchive />
              Export as .zip
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

        <DropdownMenuItem onSelect={() => onSettings(instance)} disabled={busy}>
          <SlidersHorizontal />
          Settings
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => onDelete(instance)}
          disabled={busy}
        >
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
