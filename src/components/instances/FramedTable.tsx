// The shared "framed table" shell used by the instance tabs (Mods, Resource
// packs, Shader packs, Worlds): one bordered box with a muted uppercase
// header row and a scrollable body. The caller decides what the body shows
// (a list, a skeleton, an error or an empty state).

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
  /** The grid template shared by the header row and every body row. */
  template: string;
  /** The header cells, in order. */
  headers: FramedTableHeader[];
  /** The table body: rows, a skeleton, an error or an empty state. */
  children: ReactNode;
}

export function FramedTable({ template, headers, children }: FramedTableProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border bg-surface-container">
      <div
        className={cn(
          "grid items-center border-b border-outline-variant bg-surface-variant/70 px-4 py-2",
          "text-[12px] font-bold tracking-[0.2px] text-muted-foreground uppercase",
          template,
        )}
      >
        {headers.map((header, index) => (
          <span key={index} className={header.className}>
            {header.label}
          </span>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
