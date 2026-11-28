// Framed list view for instances. All groups share one table; collapsible
// group headers sit inside it and remain drop targets for drag and drop.

import { InstanceGroupHeader } from "@/components/instances/InstanceGroupHeader";
import { InstanceListRow } from "@/components/instances/InstanceListRow";
import type { Instance } from "@/lib/instances";

/** One group section rendered by the list. */
export interface InstanceSection {
  key: string;
  name: string | null;
  instances: Instance[];
}

interface InstanceListViewProps {
  /** Group sections in display order. */
  sections: InstanceSection[];
  /** Whether group headers should be shown. */
  showGroupHeaders: boolean;
  /** Section keys that are currently collapsed. */
  collapsed: string[];
  /** All group names available in the move-to-group menu. */
  groups: string[];
  /** True while an instance is being dragged on the page. */
  dragActive: boolean;
  /** Id of the row currently being dragged. */
  draggingId: string | null;
  /** Version id → whether its client files are installed. */
  installedVersions: Record<string, boolean>;
  /** Ids of instances whose games are running. */
  runningIds: string[];
  /** Id of the instance currently being started. */
  launchingId: string | null;
  /** Id of the instance whose menu action is running. */
  busyId: string | null;
  /** Id of the instance whose name is being renamed. */
  renamingId: string | null;
  onToggleGroup: (key: string) => void;
  onDropInstance: (group: string | null) => void;
  onRenameGroup: (name: string) => void;
  onDeleteGroup: (name: string) => void;
  onSettings: (instance: Instance) => void;
  onDelete: (instance: Instance) => void;
  onDuplicate: (instance: Instance) => void;
  onRename: (instance: Instance) => void;
  onOpenFolder: (instance: Instance) => void;
  onMoveToGroup: (instance: Instance, group: string | null) => void;
  onExport: (instance: Instance, kind: "mrpack" | "zip") => void;
  onInstall: (instance: Instance) => void;
  onPlay: (instance: Instance) => void;
  onKill: (instance: Instance) => void;
  onDragStart: (instance: Instance) => void;
  onDragEnd: () => void;
  onRenameStart: (instance: Instance) => void;
  onRenameCancel: () => void;
  onRenameSave: (instance: Instance, name: string) => Promise<boolean>;
}

/** One framed table containing every instance, grouped by collapsible headers. */
export function InstanceListView({
  sections,
  showGroupHeaders,
  collapsed,
  groups,
  dragActive,
  draggingId,
  installedVersions,
  runningIds,
  launchingId,
  busyId,
  renamingId,
  onToggleGroup,
  onDropInstance,
  onRenameGroup,
  onDeleteGroup,
  onSettings,
  onDelete,
  onDuplicate,
  onRename,
  onOpenFolder,
  onMoveToGroup,
  onExport,
  onInstall,
  onPlay,
  onKill,
  onDragStart,
  onDragEnd,
  onRenameStart,
  onRenameCancel,
  onRenameSave,
}: InstanceListViewProps) {
  return (
    <div className="min-w-0 overflow-hidden rounded-md border border-border bg-surface-container">
      <div className="grid grid-cols-[36px_minmax(110px,1fr)_76px_64px_92px_112px] items-center gap-2 border-b border-border bg-surface-variant px-4 py-2.5 text-[12px] font-bold tracking-[0.2px] text-muted-foreground uppercase">
        <span aria-hidden />
        <span>Name</span>
        <span>Version</span>
        <span>Loader</span>
        <span>Last played</span>
        <span className="text-right">Actions</span>
      </div>

      {sections.map((section) => {
        const isCollapsed = collapsed.includes(section.key);

        return (
          <section key={section.key} className="min-w-0">
            {showGroupHeaders && (
              <div className="border-b border-outline-variant bg-surface-variant/60 px-3 py-1">
                <InstanceGroupHeader
                  name={section.name}
                  count={section.instances.length}
                  collapsed={isCollapsed}
                  dragActive={dragActive}
                  onToggle={() => onToggleGroup(section.key)}
                  onDropInstance={onDropInstance}
                  onRename={
                    section.name === null ? undefined : () => onRenameGroup(section.name!)
                  }
                  onDelete={
                    section.name === null ? undefined : () => onDeleteGroup(section.name!)
                  }
                />
              </div>
            )}

            {!isCollapsed &&
              (section.instances.length === 0 ? (
                <p className="border-t border-outline-variant px-4 py-6 text-center text-[12px] text-muted-foreground">
                  No instances in this group
                </p>
              ) : (
                section.instances.map((instance) => (
                  <InstanceListRow
                    key={instance.id}
                    instance={instance}
                    groups={groups}
                    installed={installedVersions[instance.mcVersion] === true}
                    running={runningIds.includes(instance.id)}
                    launching={launchingId === instance.id}
                    busy={busyId === instance.id}
                    dragging={draggingId === instance.id}
                    renaming={renamingId === instance.id}
                    onDragStart={onDragStart}
                    onDragEnd={onDragEnd}
                    onSettings={onSettings}
                    onDelete={onDelete}
                    onDuplicate={onDuplicate}
                    onRename={onRename}
                    onOpenFolder={onOpenFolder}
                    onMoveToGroup={onMoveToGroup}
                    onExport={onExport}
                    onInstall={onInstall}
                    onPlay={onPlay}
                    onKill={onKill}
                    onRenameStart={onRenameStart}
                    onRenameCancel={onRenameCancel}
                    onRenameSave={onRenameSave}
                  />
                ))
              ))}
          </section>
        );
      })}
    </div>
  );
}
