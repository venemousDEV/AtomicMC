// Collects live game output in small batches. Minecraft can print thousands
// of lines while starting, so updating React once per line would make the
// whole launcher sluggish.
//
// The store is deliberately separate from the Instances page: only the open
// log panel subscribes to changing line arrays. The page subscribes to a
// separate "has any log" snapshot, which changes only when the first line
// arrives. This keeps the instance-card grid still while a game is running.

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { onGameLog, type GameLogLine } from "@/lib/launch";

/** Keep at most this many log lines per instance. */
const MAX_LOG_LINES = 5000;
/** How often buffered log lines are copied into the store. */
const FLUSH_INTERVAL_MS = 50;
/** First delay before retrying a failed game-log subscription. */
const SUBSCRIPTION_RETRY_BASE_MS = 1000;
/** Longest delay between game-log subscription retries. */
const SUBSCRIPTION_RETRY_MAX_MS = 30_000;
/** Shared empty value, so `useSyncExternalStore` sees a stable snapshot. */
const EMPTY_LINES: GameLogLine[] = [];

const listeners = new Set<() => void>();
const logs = new Map<string, GameLogLine[]>();
let pending = new Map<string, GameLogLine[]>();
let hasLogIds: ReadonlySet<string> = new Set();
let flushTimer: number | null = null;
let subscriptionStarted = false;
let subscriptionRetryAttempt = 0;
let subscriptionRetryTimer: number | null = null;
let nextLineId = 1;

/** Tells every hook that one of the snapshots changed. */
function notifyListeners(): void {
  for (const listener of listeners) listener();
}

/** Adds a listener and returns the function that removes it. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The stable set of instances that have received at least one line. */
function getHasLogIds(): ReadonlySet<string> {
  return hasLogIds;
}

/** The stable line array for one instance. */
function getGameLogLines(instanceId: string | null): GameLogLine[] {
  if (instanceId === null) return EMPTY_LINES;
  return logs.get(instanceId) ?? EMPTY_LINES;
}

/** Copies buffered lines into the store in one batch. */
function flushPending(): void {
  flushTimer = null;
  if (pending.size === 0) return;

  const batch = pending;
  pending = new Map();
  let membershipChanged = false;
  for (const [instanceId, lines] of batch) {
    const current = logs.get(instanceId) ?? EMPTY_LINES;
    const combined = current.concat(lines);
    const next =
      combined.length > MAX_LOG_LINES
        ? combined.slice(combined.length - MAX_LOG_LINES)
        : combined;
    logs.set(instanceId, next);

    if (current.length === 0 && next.length > 0) {
      membershipChanged = true;
    }
  }
  if (membershipChanged) {
    const nextIds = new Set(hasLogIds);
    for (const [instanceId, lines] of batch) {
      if (lines.length > 0) nextIds.add(instanceId);
    }
    hasLogIds = nextIds;
  }
  notifyListeners();
}

/** Starts the one app-wide game-log subscription. */
function ensureSubscription(): void {
  if (subscriptionStarted) return;
  subscriptionStarted = true;
  void onGameLog((event) => {
    const lines = pending.get(event.instanceId) ?? [];
    lines.push({ id: nextLineId++, stream: event.stream, line: event.line });
    if (lines.length > MAX_LOG_LINES) {
      lines.splice(0, lines.length - MAX_LOG_LINES);
    }
    pending.set(event.instanceId, lines);
    if (flushTimer === null) {
      flushTimer = window.setTimeout(flushPending, FLUSH_INTERVAL_MS);
    }
  })
    .then(() => {
      subscriptionRetryAttempt = 0;
      if (subscriptionRetryTimer !== null) {
        window.clearTimeout(subscriptionRetryTimer);
        subscriptionRetryTimer = null;
      }
    })
    .catch((error: unknown) => {
      subscriptionStarted = false;
      console.error("Could not subscribe to game output", error);
      if (subscriptionRetryTimer !== null) return;

      const delay = Math.min(
        SUBSCRIPTION_RETRY_BASE_MS * 2 ** subscriptionRetryAttempt,
        SUBSCRIPTION_RETRY_MAX_MS,
      );
      subscriptionRetryAttempt = Math.min(subscriptionRetryAttempt + 1, 10);
      subscriptionRetryTimer = window.setTimeout(() => {
        subscriptionRetryTimer = null;
        ensureSubscription();
      }, delay);
    });
}

/** Removes the old log for one instance, ready for a fresh game session. */
export function clearGameLogs(instanceId: string): void {
  pending.delete(instanceId);
  const hadLines = (logs.get(instanceId)?.length ?? 0) > 0;
  if (hadLines) {
    logs.set(instanceId, EMPTY_LINES);
    const nextIds = new Set(hasLogIds);
    nextIds.delete(instanceId);
    hasLogIds = nextIds;
    notifyListeners();
  }
}

/** Returns which instances currently have a log, without line-level updates. */
export function useHasGameLogs(): ReadonlySet<string> {
  useEffect(() => {
    ensureSubscription();
  }, []);
  return useSyncExternalStore(subscribe, getHasLogIds, getHasLogIds);
}

/** Subscribes to one instance's changing log lines. */
export function useGameLogLines(instanceId: string | null): GameLogLine[] {
  // The Logs tab can be opened directly, so make sure the app-wide event
  // subscription is running even when the Instances page is not mounted.
  useEffect(() => {
    ensureSubscription();
  }, []);

  const getSnapshot = useCallback(
    () => getGameLogLines(instanceId),
    [instanceId],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
