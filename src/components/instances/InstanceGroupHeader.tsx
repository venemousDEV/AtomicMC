import { useState } from "react";
import { ChevronRight, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface InstanceGroupHeaderProps {
  /** Group name, or null for the built-in "ungrouped" section. */
  name: string | null;
  /** Number of instances shown in this group. */
  count: number;
  /** Whether the group is collapsed. */
  collapsed: boolean;
  /** True while an instance is being dragged on the page. */
  dragActive: boolean;
  /** Called when the group is expanded or collapsed. */
  onToggle: () => void;
  /** Called with the group name when an instance is dropped on it. */
  onDropInstance: (group: string | null) => void;
  /** Called when the user chooses "Rename". */
  onRename?: () => void;
  /** Called when the user chooses "Delete". */
  onDelete?: () => void;
  /** Extra classes for the header row. */
  className?: string;
}

/** Collapsible group header that is also a drop target for instances. */
export function InstanceGroupHeader({
  name,
  count,
  collapsed,
  dragActive,
  onToggle,
  onDropInstance,
  onRename,
  onDelete,
  className,
}: InstanceGroupHeaderProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onDragOver={(event) => {
        if (!dragActive) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setHovered(true);
      }}
      onDragLeave={() => setHovered(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setHovered(false);
        onDropInstance(name);
      }}
      className={cn(
        "flex min-h-8 items-center justify-between gap-2 rounded-sm border border-transparent px-1 transition-state",
        dragActive && "border-dashed border-border/70",
        hovered && "border-link/60 bg-selected/35",
        className,
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className={cn(
          "group/toggle flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-sm px-1.5 text-left transition-state",
          "hover:text-foreground active:scale-[0.995]",
        )}
      >
        <ChevronRight
          className={cn(
            "size-4 shrink-0 transition-state",
            collapsed ? "rotate-0 text-muted-foreground" : "rotate-90 text-link",
          )}
          strokeWidth={1.75}
          aria-hidden
        />
        <span className="truncate text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase transition-state group-hover/toggle:text-foreground">
          {name ?? "Ungrouped"}
        </span>
        <span className="text-[12px] font-bold leading-none text-muted-foreground tabular-nums">
          {count}
        </span>
      </button>

      {name !== null && (onRename || onDelete) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for group ${name}`}
            >
              <MoreVertical strokeWidth={1.75} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {onRename && (
              <DropdownMenuItem onSelect={onRename}>
                <Pencil />
                Rename
              </DropdownMenuItem>
            )}
            {onDelete && (
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 />
                Delete
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
