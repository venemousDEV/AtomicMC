// Shared table shell used by the instance tabs (Mods, Resource packs, Shader
// packs, Worlds): one hairline frame with a sticky muted header row and a
// scrollable body. The caller decides what the body shows.

import type { ReactNode } from "react";
import { cn } from "cn";

/** One header cell of a framed table. */
export interface FramedTableHeader {
  /** The header text; an empty label renders an empty cell (icon columns). */
  label: string;
  /** Extra classes for this cell, e.g. "text-right". */
  className?: string;
}

interface FramedTableProps {
  /** Tailwind grid column classes shared by the header row and every body row. */
  template: string;
  /** The header cells, in order. */
  headers: FramedTableHeader[];
  /** The table body: rows, a skeleton, an error or an empty state. */
  children: ReactNode;
  className?: string;
}

export function FramedTable({
  template,
  headers,
  children,
  className,
}: FramedTableProps) {
  return (
    <div
      className={cn(
        "data-table-frame flex min-h-0 flex-1 flex-col",
        className,
      )}
    >
      <div
        className={cn(
          "dt-head dt-head-grid border-b border-border bg-card text-meta font-medium text-muted-foreground",
          template,
        )}
      >
        {headers.map((header, index) => (
          <span key={index} className={cn("truncate", header.className)}>
            {header.label}
          </span>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
