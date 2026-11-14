// One group section on the Instances page: a collapsible header with the
// group's name and instance count, a "..." menu with Rename/Delete (real
// groups only — the built-in "ungrouped" section has none), and the card
// grid below it. The whole section is a drop target so instance cards can
// be dragged into (or out of, when dropped on "ungrouped") the group.

import { useState, type ReactNode } from "react";
import { ChevronRight, MoreVertical, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface InstanceGroupSectionProps {
  /** Group name, or null for the built-in "ungrouped" section. */
  name: string | null;
  /** How many instances the section contains (shown in the header). */
  count: number;
  /** Whether the section is currently collapsed. */
  collapsed: boolean;
  /** True while a card is being dragged anywhere on the page. */
  dragActive: boolean;
  /** Called when the header is clicked to fold/unfold the section. */
  onToggle: () => void;
  /** Called with the group name (null = ungrouped) when a card is dropped. */
  onDropInstance: (group: string | null) => void;
  /** Called when the user picks "Rename"; omitted for "ungrouped". */
  onRename?: () => void;
  /** Called when the user picks "Delete"; omitted for "ungrouped". */
  onDelete?: () => void;
  /** The card grid; only rendered while the section is open. */
  children: ReactNode;
}

/** Collapsible, droppable group section with its instance cards inside. */
export function InstanceGroupSection({
  name,
  count,
  collapsed,
  dragActive,
  onToggle,
  onDropInstance,
  onRename,
  onDelete,
  children,
}: InstanceGroupSectionProps) {
  // Local highlight while a dragged card hovers over this section.
  const [hovered, setHovered] = useState(false);

  return (
    <section
      onDragOver={(event) => {
        if (!dragActive) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setHovered(true);
      }}
      onDragLeave={() => setHovered(false)}
      onDrop={(event) => {
        event.preventDefault();
        setHovered(false);
        onDropInstance(name);
      }}
      className={
        hovered
          ? "rounded-lg border border-dashed border-primary/60 bg-primary/5 p-2"
          : "rounded-lg border border-transparent p-2"
      }
    >
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="flex items-center gap-1 rounded-md px-1 py-0.5 font-medium text-sm hover:text-accent-foreground"
        >
          <ChevronRight
            className={
              collapsed ? "size-4 text-muted-foreground" : "size-4 rotate-90 text-muted-foreground"
            }
          />
          {name ?? "Ungrouped"}
          <span className="font-normal text-muted-foreground text-xs">({count})</span>
        </button>

        {name !== null && (onRename || onDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for group ${name}`}>
                <MoreVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onRename && (
                <DropdownMenuItem onClick={onRename}>
                  <Pencil />
                  Rename
                </DropdownMenuItem>
              )}
              {onDelete && (
                <DropdownMenuItem variant="destructive" onClick={onDelete}>
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {!collapsed && children}
    </section>
  );
}
