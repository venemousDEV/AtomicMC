// Rows of the "Packs" tab (resource packs and shaders share this list).
// Each row has an enable/disable switch, the pack name and file name, and a
// menu with Remove.

import { EllipsisVertical, Palette, Sparkles, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataTableRow } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { VirtualList } from "@/components/ui/virtual-list";
import type { GamePack } from "@/lib/instancePacks";
import { cn } from "cn";

/** The column template shared by the pack header and every row. */
export const PACK_TABLE_COLUMNS = "packs-grid dt-row-grid";

/** A friendly name for a pack file, e.g. "Bare_Bones_1.21.x.zip" → "Bare Bones 1.21.x". */
function packName(filename: string): string {
  const withoutExtension = filename.replace(/\.zip$/i, "");
  return withoutExtension.replace(/_/g, " ");
}

interface PackListTableProps {
  /** The packs to show. */
  packs: GamePack[];
  /** Which kind of pack this table shows (icon and wording). */
  kind: "resource" | "shader";
  /** The file whose switch is currently being saved. */
  busyFile: string | null;
  /** Called when the user flips a pack's on/off switch. */
  onToggle: (pack: GamePack) => void;
  /** Called when the user picks Remove in a row's menu. */
  onRemove: (pack: GamePack) => void;
}

/** The rows of the pack table. */
export function PackListTable({
  packs,
  kind,
  busyFile,
  onToggle,
  onRemove,
}: PackListTableProps) {
  const Icon = kind === "resource" ? Palette : Sparkles;
  const label = kind === "resource" ? "Resource pack" : "Shader pack";

  return (
    <VirtualList
      items={packs}
      getItemKey={(pack) => pack.filename}
      estimateSize={() => 64}
      className="min-h-0 flex-1"
      ariaLabel={`Installed ${label.toLowerCase()}s`}
    >
      {(pack) => {
        const busy = busyFile === pack.filename;
        return (
          <DataTableRow className={PACK_TABLE_COLUMNS}>
            <div className="flex items-center">
              <Switch
                checked={pack.enabled}
                onCheckedChange={() => onToggle(pack)}
                disabled={busy}
                aria-label={
                  pack.enabled ? `Disable ${pack.filename}` : `Enable ${pack.filename}`
                }
              />
            </div>

            <div className="flex min-w-0 items-center gap-3">
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-md bg-muted",
                  pack.enabled ? "text-primary" : "text-muted-foreground",
                )}
                aria-hidden
              >
                <Icon className="size-4" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <p
                  className={cn(
                    "truncate text-body font-medium",
                    pack.enabled ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {packName(pack.filename)}
                </p>
                <p className="dt-secondary truncate font-mono text-meta text-muted-foreground">
                  {pack.filename}
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${pack.filename} actions`}
                        disabled={busy}
                      >
                        <EllipsisVertical strokeWidth={1.75} aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">More actions</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" className="min-w-40">
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onRemove(pack)}
                  >
                    <Trash2 strokeWidth={1.75} aria-hidden />
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </DataTableRow>
        );
      }}
    </VirtualList>
  );
}
