// Toast store and host. Built on the React Bits SwipeToast: toasts stack
// bottom-center as inverted token cards, dismiss with a downward swipe,
// Escape or their timer, and carry a short timer bar along the bottom edge.
//
// A toast may also carry an `undo` action. Its toast stays up for the undo
// window and shows a React Bits FuseButton counting down along its own fuse:
// pressing it before the fuse ends runs the undo, and when the fuse ends (or
// the toast is swiped away) the pending change is committed.
//
// Call sites keep the familiar `toast.success(...)` / `toast.error(...)` API.

import { useSyncExternalStore, type ReactNode } from "react";
import {
  CircleCheck,
  Info,
  OctagonX,
  TriangleAlert,
} from "lucide-react";

import FuseButton from "@/components/reactbits/FuseButton";
import SwipeToast, {
  type SwipeToastCloseReason,
} from "@/components/reactbits/SwipeToast";

export type ToastKind = "info" | "success" | "error" | "warning";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

/** A pending change shown as an Undo toast. */
export interface ToastUndo {
  /** Calls the undo when the countdown button is pressed. */
  onUndo: () => void;
  /** Runs the pending change when the undo window ends or the toast closes. */
  onCommit?: () => void | Promise<void>;
  /** Window length in milliseconds (default 5000). */
  window?: number;
}

export interface ToastOptions {
  /** Reuses the same toast slot while it is still on screen. */
  id?: string | number;
  description?: ReactNode;
  action?: ToastAction;
  undo?: ToastUndo;
  /** Auto-dismiss time in milliseconds (default 4000). */
  duration?: number;
}

interface ToastItem {
  id: number;
  key?: string | number;
  kind: ToastKind;
  title: ReactNode;
  description?: ReactNode;
  action?: ToastAction;
  undo?: ToastUndo;
  duration: number;
}

const DEFAULT_DURATION = 4000;
const UNDO_WINDOW = 5000;
const MAX_VISIBLE = 4;

let nextId = 1;
let items: ToastItem[] = [];
const listeners = new Set<() => void>();
/** Ids already settled, so an undo toast commits or undoes exactly once. */
const settled = new Set<number>();

function emit() {
  for (const listener of listeners) listener();
}

/** Drops old settled ids once the set grows, keeping recent ones for dedupe. */
function pruneSettled() {
  if (settled.size <= 200) return;
  const ids = [...settled].sort((a, b) => a - b);
  for (const id of ids.slice(0, settled.size - 100)) settled.delete(id);
}

/**
 * Runs a pending undo's commit exactly once. Used when a toast is evicted or
 * replaced, when the window closes, and when the FuseButton's fuse ends.
 */
function commitNow(item: ToastItem): void | Promise<void> {
  if (settled.has(item.id)) return;
  settled.add(item.id);
  pruneSettled();
  return item.undo?.onCommit?.();
}

/** True while an undo toast is still waiting for its fuse or the user. */
export function hasPendingUndo(): boolean {
  return items.some((item) => item.undo && !settled.has(item.id));
}

/**
 * Commits every pending undo right away and waits for the commits to finish.
 * Called when the window is closing, so a pending delete is not left parked.
 */
export async function flushPendingUndo(): Promise<void> {
  const open = items;
  const pending = open.filter((item) => item.undo && !settled.has(item.id));
  if (pending.length === 0) return;
  items = open.filter((item) => !item.undo || settled.has(item.id));
  emit();
  await Promise.all(pending.map((item) => commitNow(item)));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot() {
  return items;
}

const EMPTY: ToastItem[] = [];

function remove(id: number) {
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

function push(
  kind: ToastKind,
  title: ReactNode,
  options: ToastOptions = {},
): number {
  const id = nextId++;
  const undoWindow = options.undo ? (options.undo.window ?? UNDO_WINDOW) : 0;
  const duration =
    options.duration ??
    (options.undo ? undoWindow + 600 : DEFAULT_DURATION);
  const existing =
    options.id === undefined
      ? undefined
      : items.find((entry) => entry.key === options.id);
  if (existing) {
    // Replacing a pending undo with a different (or no) undo must not lose it.
    if (existing.undo && existing.undo !== options.undo) commitNow(existing);
    items = items.map((entry) =>
      entry.id === existing.id
        ? {
            ...entry,
            kind,
            title,
            description: options.description,
            action: options.action,
            undo: options.undo,
            duration,
          }
        : entry,
    );
    emit();
    return existing.id;
  }
  const item: ToastItem = {
    id,
    key: options.id,
    kind,
    title,
    description: options.description,
    action: options.action,
    undo: options.undo,
    duration,
  };
  // Undo toasts are never evicted: their FuseButton settles them, and a burst
  // of unrelated toasts must not strand a pending change. Only plain toasts
  // count against the visible cap.
  let next = [...items, item];
  const plain = next.filter((entry) => !entry.undo);
  if (plain.length > MAX_VISIBLE) {
    const evict = new Set(
      plain.slice(0, plain.length - MAX_VISIBLE).map((entry) => entry.id),
    );
    next = next.filter((entry) => !evict.has(entry.id));
  }
  items = next;
  emit();
  return id;
}

/** Settles an undo toast once and removes it from the stack. */
function settle(item: ToastItem, undone: boolean) {
  if (settled.has(item.id)) return;
  settled.add(item.id);
  items = items.filter((entry) => entry.id !== item.id);
  emit();
  if (!item.undo) return;
  if (undone) item.undo.onUndo();
  else item.undo.onCommit?.();
}

interface ToastFn {
  (title: ReactNode, options?: ToastOptions): number;
  success: (title: ReactNode, options?: ToastOptions) => number;
  error: (title: ReactNode, options?: ToastOptions) => number;
  info: (title: ReactNode, options?: ToastOptions) => number;
  warning: (title: ReactNode, options?: ToastOptions) => number;
  dismiss: (id?: number) => void;
}

function dismiss(id?: number) {
  if (id === undefined) {
    const open = items;
    items = [];
    emit();
    for (const item of open) {
      if (item.undo) commitNow(item);
    }
    return;
  }
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  if (item.undo) settle(item, false);
  else remove(id);
}

/** Shows a toast. Use `toast.success` / `.error` / `.info` / `.warning` for kinds. */
export const toast: ToastFn = Object.assign(
  (title: ReactNode, options?: ToastOptions) => push("info", title, options),
  {
    success: (title: ReactNode, options?: ToastOptions) =>
      push("success", title, options),
    error: (title: ReactNode, options?: ToastOptions) =>
      push("error", title, options),
    info: (title: ReactNode, options?: ToastOptions) =>
      push("info", title, options),
    warning: (title: ReactNode, options?: ToastOptions) =>
      push("warning", title, options),
    dismiss,
  },
);

const ICONS: Record<ToastKind, ReactNode> = {
  success: <CircleCheck className="size-4" aria-hidden />,
  info: <Info className="size-4" aria-hidden />,
  warning: <TriangleAlert className="size-4" aria-hidden />,
  error: <OctagonX className="size-4" aria-hidden />,
};

/** Fuse and icon accent per kind, always a design token. */
const ACCENTS: Record<ToastKind, string> = {
  success: "var(--primary)",
  info: "var(--muted-foreground)",
  warning: "var(--warning)",
  error: "var(--danger)",
};

/** Bottom-center stack of SwipeToast cards. Mount once at the app root. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, snapshot, () => EMPTY);

  if (list.length === 0) return null;

  function handleClose(item: ToastItem, _reason: SwipeToastCloseReason) {
    // A swipe, Escape or other dismissal closes the undo window: commit.
    if (item.undo) settle(item, false);
    else remove(item.id);
  }

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[calc(24px+env(safe-area-inset-bottom,0px))] z-[9999] flex flex-col items-center px-4"
      role="region"
      aria-label="Notifications"
    >
      {list.map((item) => (
        <div
          key={item.id}
          className="pointer-events-auto w-full max-w-[360px]"
        >
          <SwipeToast
            inline
            open
            title={item.title}
            description={item.description}
            icon={ICONS[item.kind]}
            background="var(--foreground)"
            color="var(--background)"
            fuseColor={ACCENTS[item.kind]}
            radius={12}
            slideMs={200}
            duration={item.undo ? 0 : item.duration}
            fuse={item.undo ? "none" : "bottom"}
            pauseOnHover
            closeButton={false}
            actionLabel={item.action?.label}
            onAction={item.action?.onClick}
            onClose={(reason) => handleClose(item, reason)}
          >
            {item.undo ? (
              <FuseButton
                autoArm
                size="sm"
                radius={8}
                label="Undo"
                undoLabel="Undo"
                doneLabel="Removed"
                fuse="bottom"
                fuseThickness={2}
                undoWindow={item.undo.window ?? UNDO_WINDOW}
                commitOn="fuseEnd"
                settle="stay"
                pauseOnHover={false}
                background="var(--background)"
                color="var(--foreground)"
                fuseColor="var(--primary)"
                onUndo={() => settle(item, true)}
                onCommit={() => settle(item, false)}
              />
            ) : null}
          </SwipeToast>
        </div>
      ))}
    </div>
  );
}
