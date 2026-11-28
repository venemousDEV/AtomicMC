// One collapsible group section in grid view. The header is a drop target,
// so instance cards can be moved between groups by dragging them onto it.

import { useState, type ReactNode } from "react";
import { cn } from "cn";

import { InstanceGroupHeader } from "@/components/instances/InstanceGroupHeader";

interface InstanceGroupSectionProps {
  /** Group name, or null for the built-in "ungrouped" section. */
  name: string | null;
  /** How many instances the section contains. */
  count: number;
  /** Whether the section is currently collapsed. */
  collapsed: boolean;
  /** True while an instance is being dragged anywhere on the page. */
  dragActive: boolean;
  /** Called when the header is clicked to fold/unfold the section. */
  onToggle: () => void;
  /** Called with the group name (null = ungrouped) when an instance is dropped. */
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
  // The whole section stays a drop target, matching the old drag behavior.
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
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-md transition-state",
        hovered && "bg-selected/20 ring-1 ring-ring/40",
      )}
    >
      <InstanceGroupHeader
        name={name}
        count={count}
        collapsed={collapsed}
        dragActive={dragActive}
        onToggle={onToggle}
        onDropInstance={onDropInstance}
        onRename={onRename}
        onDelete={onDelete}
      />
      {!collapsed && children}
    </section>
  );
}
