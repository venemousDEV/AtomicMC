import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  FileArchive,
  FileText,
  Folder,
  FolderInput,
  LoaderCircle,
  MonitorUp,
  MoreHorizontal,
  PackageOpen,
  Pencil,
  Play,
  Share2,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { useI18n } from "@/i18n";
import {
  createInstanceShortcut,
  type Instance,
} from "@/lib/instances";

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
  onOpen?: (instance: Instance) => void;
  onPlay: (instance: Instance) => void;
  onOpenFolder: (instance: Instance) => void;
  onDuplicate: (instance: Instance) => void;
  onRename: (instance: Instance) => void;
  onMoveToGroup: (instance: Instance, group: string | null) => void;
  onExport: (instance: Instance, kind: "mrpack" | "zip") => void;
  onSettings: (instance: Instance) => void;
  onDelete: (instance: Instance) => void;
  /** Shows the Logs tab when this instance has a log to read. */
  onShowLog?: (instance: Instance) => void;
  /** Whether this instance has collected logs. */
  hasLog?: boolean;
  /** Trigger button size ("icon-sm" for list rows, "icon" for cards). */
  triggerSize?: "icon-sm" | "icon";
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
  onOpen,
  onPlay,
  onOpenFolder,
  onDuplicate,
  onRename,
  onMoveToGroup,
  onExport,
  onSettings,
  onDelete,
  onShowLog,
  hasLog = false,
  triggerSize = "icon-sm",
}: InstanceActionsMenuProps) {
  const { t } = useI18n();
  const [creatingShortcut, setCreatingShortcut] = useState(false);

  /** Writes a shortcut for this instance to the desktop. */
  async function handleCreateShortcut() {
    if (creatingShortcut) return;
    setCreatingShortcut(true);
    try {
      await createInstanceShortcut(instance.id);
      toast.success(t("instances.shortcutAdded"));
    } catch (error: unknown) {
      toast.error(t("instances.shortcutFailed"), {
        description: String(error),
      });
    } finally {
      setCreatingShortcut(false);
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={triggerSize}
              aria-label={`Actions for ${instance.name}`}
              disabled={busy}
              onClick={(event) => event.stopPropagation()}
            >
              {busy ? (
                <LoaderCircle className="animate-spin" strokeWidth={1.75} />
              ) : (
                <MoreHorizontal strokeWidth={1.75} />
              )}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">More actions</TooltipContent>
      </Tooltip>

      <DropdownMenuContent
        align="end"
        className="min-w-52"
        onClick={(event) => event.stopPropagation()}
      >
        {onOpen && (
          <DropdownMenuItem onSelect={() => onOpen(instance)} disabled={busy}>
            <ArrowUpRight />
            Open
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={() => onPlay(instance)}
          disabled={running || !installed || busy}
        >
          <Play />
          Play
        </DropdownMenuItem>
        {onShowLog && (running || hasLog) && (
          <DropdownMenuItem onSelect={() => onShowLog(instance)} disabled={busy}>
            <FileText />
            Show logs
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => onOpenFolder(instance)} disabled={busy}>
          <Folder />
          Open folder
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <FolderInput />
            Move to group
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-44">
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
          <DropdownMenuSubContent className="min-w-48">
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

        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <MoreHorizontal />
            More
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-52">
            <DropdownMenuItem onSelect={() => onRename(instance)} disabled={busy}>
              <Pencil />
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onDuplicate(instance)} disabled={busy}>
              <Copy />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => void handleCreateShortcut()}
              disabled={busy || creatingShortcut}
            >
              {creatingShortcut ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <MonitorUp />
              )}
              {t("instances.createShortcut")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onSettings(instance)} disabled={busy}>
              <SlidersHorizontal />
              Settings
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>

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
