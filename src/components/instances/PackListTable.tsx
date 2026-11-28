// The shared table of the "Resource packs" and "Shader packs" tabs. Both tabs
// show the same kind of list (installed packs with an on/off switch and a
// Remove action), so they share this one component.

import { MoreHorizontal, Palette, Sparkles, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { VirtualList } from "@/components/ui/virtual-list";
import { cn } from "cn";

import { formatModSize } from "@/lib/mods";
import type { GamePack } from "@/lib/instancePacks";

/** The column template shared by the header and every row. */
export const PACK_TABLE_COLUMNS = "grid-cols-[36px_minmax(0,1fr)_100px_64px_36px]";

/** The header cells of the pack table (the name depends on the pack kind). */
export function packTableHeaders(kind: "resource" | "shader") {
  return [
    { label: "" },
    { label: kind === "resource" ? "Resource pack" : "Shader pack" },
    { label: "Size" },
    { label: "State", className: "text-center" },
    { label: "" },
  ];
}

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

/** The rows of the pack table (the framed table itself is drawn by the tab). */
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
      estimateSize={() => 60}
      className="min-h-0 flex-1"
      rowClassName="border-b border-outline-variant last:border-b-0"
      measure
      ariaLabel={`Installed ${label.toLowerCase()}s`}
    >
      {(pack) => (
        <div
          className={cn(
            "grid items-center px-4 py-2.5 transition-state hover:bg-surface-container-high/40",
            !pack.enabled && "bg-surface-variant/20 opacity-60 hover:opacity-100",
            PACK_TABLE_COLUMNS,
          )}
        >
          <div
            className={cn(
              "flex size-6 items-center justify-center rounded-sm border border-border bg-surface-variant",
              pack.enabled ? "text-link" : "text-muted-foreground",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
          </div>

          <div className="min-w-0 pr-3">
            <div className="flex min-w-0 items-center gap-2">
              <p
                className={cn(
                  "truncate text-[13px] font-bold leading-[18px]",
                  pack.enabled ? "text-foreground" : "text-muted-foreground line-through",
                )}
              >
                {packName(pack.filename)}
              </p>
              {!pack.enabled && (
                <span className="shrink-0 text-[11px] leading-4 text-muted-foreground">
                  (Disabled)
                </span>
              )}
            </div>
            <p
              className="truncate font-mono text-[11px] leading-4 text-muted-foreground"
              title={pack.filename}
            >
              {pack.filename}
            </p>
          </div>

          <span className="truncate pr-2 text-[12px] leading-4 text-muted-foreground tabular-nums">
            {formatModSize(pack.size)}
          </span>

          <div className="flex justify-center">
            <Switch
              checked={pack.enabled}
              onCheckedChange={() => onToggle(pack)}
              disabled={busyFile === pack.filename}
              aria-label={
                pack.enabled ? `Disable ${pack.filename}` : `Enable ${pack.filename}`
              }
              // Invisible 32px-tall hit area around the small track.
              className="relative after:absolute after:-inset-1.5 after:content-['']"
            />
          </div>

          <div className="flex justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`${pack.filename} options`}
                  title={`${pack.filename} options`}
                  disabled={busyFile === pack.filename}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => onRemove(pack)}
                >
                  <Trash2 />
                  Remove
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}
    </VirtualList>
  );
}
