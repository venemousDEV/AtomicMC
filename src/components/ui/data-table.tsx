// Shared data-table primitives used by Mods, Resource packs, Worlds and other
// file/text lists (DESIGN.md "Table"). The frame, sticky header, rows,
// hover/focus checkbox slot, toolbar/bulk crossfade slot and polite footer
// live here so every table shares the same motion and responsive rules.

import type { CSSProperties, ComponentProps, ReactNode, Ref } from "react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

/** Hairline frame (12px radius, surface) around a table. */
export function DataTableFrame({
  hasSelection = false,
  className,
  children,
}: {
  hasSelection?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("data-table-frame flex min-h-0 flex-1 flex-col", className)}
      data-has-selection={hasSelection ? "true" : undefined}
    >
      {children}
    </div>
  );
}

/** Sticky muted header row; pass the shared grid column classes. */
export function DataTableHead({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="row"
      className={cn(
        "dt-head dt-head-grid border-b border-border bg-card text-meta font-medium text-muted-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** One row; `enterIndex` staggers the first load only (opacity + 4px rise). */
export function DataTableRow({
  className,
  selected = false,
  removing = false,
  enterIndex,
  children,
  ref,
  ...props
}: Omit<ComponentProps<"div">, "children"> & {
  selected?: boolean;
  removing?: boolean;
  enterIndex?: number;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  const style = {
    ...(enterIndex === undefined
      ? undefined
      : ({ "--stagger-index": Math.min(enterIndex, 7) } as CSSProperties)),
    ...(props.style ?? {}),
  };

  return (
    <div
      {...props}
      ref={ref}
      role="row"
      data-selected={selected ? "true" : undefined}
      data-removing={removing ? "true" : undefined}
      style={Object.keys(style).length > 0 ? style : undefined}
      className={cn(
        "dt-row",
        enterIndex !== undefined && "item-enter",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Row checkbox that stays hidden until hover, focus or any selection. */
export function RowCheckbox({
  checked,
  onCheckedChange,
  ariaLabel,
  disabled,
  className,
}: {
  checked: boolean | "indeterminate";
  onCheckedChange: (checked: boolean | "indeterminate") => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Checkbox
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      disabled={disabled}
      className={cn("row-check -my-2 shrink-0", className)}
    />
  );
}

/**
 * Fixed 40px slot that crossfades the toolbar and the bulk bar in 150ms with
 * no layout jump. Inactive layer is `inert` so it cannot be focused.
 */
export function DataTableToolbarSlot({
  showBulk,
  toolbar,
  bulk,
}: {
  showBulk: boolean;
  toolbar: ReactNode;
  bulk: ReactNode;
}) {
  return (
    <div className="dt-toolbar-slot">
      <div
        className="dt-toolbar-layer"
        data-active={!showBulk}
        aria-hidden={showBulk || undefined}
        inert={showBulk || undefined}
      >
        {toolbar}
      </div>
      <div
        className="dt-toolbar-layer"
        data-active={showBulk}
        aria-hidden={!showBulk || undefined}
        inert={!showBulk || undefined}
      >
        {bulk}
      </div>
    </div>
  );
}

/** Bulk-selection bar: "N selected", caller actions, Clear selection. */
export function DataTableBulkBar({
  count,
  onClear,
  children,
  className,
}: {
  count: number;
  onClear: () => void;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-10 w-full items-center gap-2", className)}>
      <span
        role="status"
        aria-live="polite"
        className="text-body font-medium text-foreground"
      >
        {count} selected
      </span>
      <div className="ml-auto flex items-center gap-2">{children}</div>
      <Button variant="ghost" size="sm" onClick={onClear}>
        Clear selection
      </Button>
    </div>
  );
}

/** Polite footer line: "Showing X to Y of Z items". */
export function DataTableFooter({
  from,
  to,
  total,
  label = "items",
  className,
}: {
  from: number;
  to: number;
  total: number;
  label?: string;
  className?: string;
}) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn("dt-footer", className)}
    >
      Showing {from} to {to} of {total} {label}
    </p>
  );
}

/** Shared row icon tile (36px) used before a name in table rows. */
export function DataTableIcon({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
