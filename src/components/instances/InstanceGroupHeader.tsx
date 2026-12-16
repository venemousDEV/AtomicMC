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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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
  const label = name ?? "Ungrouped";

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
        "flex min-h-10 items-center justify-between gap-2 rounded-md border border-transparent px-1 transition-state",
        dragActive && "border-dashed border-border",
        hovered && "border-input bg-muted",
        className,
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="group/toggle flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left"
      >
        <ChevronRight
          className="group-chevron size-4 shrink-0 text-muted-foreground"
          data-open={!collapsed ? "true" : "false"}
          strokeWidth={1.75}
          aria-hidden
        />
        <span className="truncate text-body font-medium text-muted-foreground group-hover/toggle:text-foreground">
          {label}
        </span>
        <span className="shrink-0 text-meta text-muted-foreground tabular-nums">
          {count}
        </span>
      </button>

      {name !== null && (onRename || onDelete) && (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Actions for group ${name}`}
                >
                  <MoreVertical strokeWidth={1.75} />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom">Group actions</TooltipContent>
          </Tooltip>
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
