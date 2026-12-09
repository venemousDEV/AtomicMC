// One collapsible group section in grid view. Uses grid-template-rows (0fr to
// 1fr) so expanding and collapsing never animates height or margin.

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
  /** The card grid shown inside the collapsible body. */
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
        "flex min-w-0 flex-col rounded-md border border-transparent p-1 -m-1 transition-state",
        hovered && "border-link/50 bg-selected/15",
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

      <div
        className="collapse-grid"
        data-collapsed={collapsed ? "true" : "false"}
        aria-hidden={collapsed}
        inert={collapsed}
      >
        <div className="collapse-inner">
          <div className="pt-3">{children}</div>
        </div>
      </div>
    </section>
  );
}
