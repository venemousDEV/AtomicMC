// Small reusable virtual list. Only the rows visible in the scroll area are
// mounted, so long version, mod and log lists stay fast.

import {
  forwardRef,
  useImperativeHandle,
  useRef,
  type Key,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";

/** How a virtual row should be aligned when it is scrolled into view. */
export type VirtualScrollAlignment = "auto" | "start" | "center" | "end";

/** Imperative methods exposed by a virtual list. */
export interface VirtualListHandle {
  /** Scrolls one item into view. */
  scrollToIndex: (index: number, align?: VirtualScrollAlignment) => void;
}

interface VirtualListProps<T> {
  /** Items shown by the list. */
  items: readonly T[];
  /** Stable key for one item; keys keep React from reusing the wrong row. */
  getItemKey: (item: T, index: number) => Key;
  /** Expected row height in pixels. */
  estimateSize: (item: T, index: number) => number;
  /** Content of one row. */
  children: (item: T, index: number) => ReactNode;
  /** Classes for the scrollable outer element. */
  className?: string;
  /** Classes for each positioned row. */
  rowClassName?: string;
  /** Extra rows rendered above and below the visible area. */
  overscan?: number;
  /** Whether row heights should be measured after rendering. */
  measure?: boolean;
  /** Accessible name for the list. */
  ariaLabel?: string;
}

/** Renders only the visible part of a long list. */
export const VirtualList = forwardRef<VirtualListHandle, VirtualListProps<unknown>>(
  function VirtualList(
    {
      items,
      getItemKey,
      estimateSize,
      children,
      className,
      rowClassName,
      overscan = 8,
      measure = false,
      ariaLabel,
    },
    ref,
  ) {
    const parentRef = useRef<HTMLDivElement>(null);
    const virtualizer = useVirtualizer({
      count: items.length,
      getScrollElement: () => parentRef.current,
      estimateSize: (index) => estimateSize(items[index], index),
      getItemKey: (index) => getItemKey(items[index], index),
      overscan,
    });

    useImperativeHandle(
      ref,
      () => ({
        scrollToIndex: (index, align = "end") => {
          virtualizer.scrollToIndex(index, { align });
        },
      }),
      [virtualizer],
    );

    return (
      <div
        ref={parentRef}
        className={cn("overflow-auto", className)}
        role="list"
        aria-label={ariaLabel}
        tabIndex={0}
      >
        <div
          className="relative w-full"
          style={{ height: `${virtualizer.getTotalSize()}px` }}
        >
          {virtualizer.getVirtualItems().map((virtualRow) => (
            <div
              key={virtualRow.key}
              ref={measure ? virtualizer.measureElement : undefined}
              data-index={virtualRow.index}
              className={cn("absolute top-0 left-0 w-full", rowClassName)}
              style={{ transform: `translateY(${virtualRow.start}px)` }}
              role="listitem"
            >
              {children(items[virtualRow.index], virtualRow.index)}
            </div>
          ))}
        </div>
      </div>
    );
  },
) as <T>(
  props: VirtualListProps<T> & { ref?: Ref<VirtualListHandle> },
) => ReactElement;
