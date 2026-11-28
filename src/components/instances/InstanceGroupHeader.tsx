import { useState } from "react";
import { ChevronDown, ChevronRight, MoreVertical, Pencil, Trash2 } from "lucide-react";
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
        "flex min-h-8 items-center justify-between gap-2 rounded-sm px-1 transition-state",
        hovered && "bg-selected/40 ring-1 ring-ring/50",
        className,
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="flex min-h-8 min-w-0 items-center gap-2 rounded-sm px-1 text-left transition-state hover:text-foreground"
      >
        {collapsed ? (
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="size-4 shrink-0 text-link" />
        )}
        <span className="truncate text-[12px] font-bold tracking-[0.2px] text-muted-foreground uppercase">
          {name ?? "Ungrouped"}
        </span>
        <span className="text-[12px] text-muted-foreground tabular-nums">({count})</span>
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
              <MoreVertical />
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
