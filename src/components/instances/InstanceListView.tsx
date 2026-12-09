// Framed list view for instances. All groups share one table; collapsible
// group headers expand/collapse via grid-template-rows and remain drop targets.

import type { InstanceInlineProgress } from "@/components/instances/InstanceCard";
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
  /** Currently selected instance id, if any. */
  selectedId: string | null;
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
  /** Instance id and live progress if a job is active. */
  activeJob: { instanceId: string; progress: InstanceInlineProgress } | null;
  /** Instance ids that have collected logs. */
  hasLogs: ReadonlySet<string>;
  /** Id of the instance whose menu action is running. */
  busyId: string | null;
  /** Id of the instance whose name is being renamed. */
  renamingId: string | null;
  /** FLIP element registration callback by instance id. */
  registerFlipItem: (id: string) => (node: HTMLElement | null) => void;
  onToggleGroup: (key: string) => void;
  onDropInstance: (group: string | null) => void;
  onRenameGroup: (name: string) => void;
  onDeleteGroup: (name: string) => void;
  onSelect: (instance: Instance) => void;
  onOpen: (instance: Instance) => void;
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
  onShowLog: (instance: Instance) => void;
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
  selectedId,
  dragActive,
  draggingId,
  installedVersions,
  runningIds,
  launchingId,
  activeJob,
  hasLogs,
  busyId,
  renamingId,
  registerFlipItem,
  onToggleGroup,
  onDropInstance,
  onRenameGroup,
  onDeleteGroup,
  onSelect,
  onOpen,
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
  onShowLog,
  onDragStart,
  onDragEnd,
  onRenameStart,
  onRenameCancel,
  onRenameSave,
}: InstanceListViewProps) {
  let rowIndex = 0;

  return (
    <div className="min-w-0 overflow-hidden rounded-md border border-border bg-surface-container">
      <div className="grid grid-cols-[44px_minmax(100px,1fr)_72px_68px_92px_132px] items-center gap-2 border-b border-border bg-surface-variant px-4 py-2.5 text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase">
        <span aria-hidden />
        <span>Name</span>
        <span>Version</span>
        <span>Loader</span>
        <span>Last played</span>
        <span className="text-right">Actions</span>
      </div>

      {sections.map((section) => {
        const isCollapsed = showGroupHeaders && collapsed.includes(section.key);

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

            <div
              className="collapse-grid"
              data-collapsed={isCollapsed ? "true" : "false"}
              aria-hidden={isCollapsed}
              inert={isCollapsed}
            >
              <div className="collapse-inner">
                {section.instances.length === 0 ? (
                  <p className="border-t border-outline-variant px-4 py-6 text-center text-[12px] text-muted-foreground">
                    No instances in this group
                  </p>
                ) : (
                  section.instances.map((instance) => {
                    const staggerIndex = rowIndex++;
                    const inlineProgress =
                      activeJob !== null && activeJob.instanceId === instance.id
                        ? activeJob.progress
                        : null;

                    return (
                      <InstanceListRow
                        key={instance.id}
                        instance={instance}
                        groups={groups}
                        selected={selectedId === instance.id}
                        installed={installedVersions[instance.mcVersion] === true}
                        running={runningIds.includes(instance.id)}
                        launching={launchingId === instance.id}
                        installProgress={inlineProgress}
                        hasLog={hasLogs.has(instance.id)}
                        busy={busyId === instance.id}
                        dragging={draggingId === instance.id}
                        renaming={renamingId === instance.id}
                        flipRef={registerFlipItem(instance.id)}
                        staggerIndex={staggerIndex}
                        onSelect={onSelect}
                        onOpen={onOpen}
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
                        onShowLog={onShowLog}
                        onRenameStart={onRenameStart}
                        onRenameCancel={onRenameCancel}
                        onRenameSave={onRenameSave}
                      />
                    );
                  })
                )}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
