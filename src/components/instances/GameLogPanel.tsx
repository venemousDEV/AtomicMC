// Live game-log console shown in the instance page's Logs tab. The store in
// useGameLogs keeps the newest 5000 lines and batches event updates so long
// Minecraft sessions do not slow down the UI.

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, LoaderCircle, Play, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";

import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VirtualList, type VirtualListHandle } from "@/components/ui/virtual-list";
import { clearGameLogs, useGameLogLines } from "@/hooks/useGameLogs";
import type { GameLogLine } from "@/lib/launch";

/** The log levels shown by the level filter. */
type LogLevel = "info" | "warn" | "error";
/** The level filter values, including the unfiltered option. */
type LogLevelFilter = "all" | LogLevel;

interface GameLogPanelProps {
  /** Instance whose output is shown. */
  instanceId: string;
  /** Whether this instance's game is running. */
  running: boolean;
  /** Whether this instance is currently starting. */
  starting: boolean;
  /** Starts the game from the empty state. */
  onPlay: () => void;
}

/** Explicit error labels used by Minecraft and the Java runtime. */
const ERROR_LEVEL_PATTERN = /(?:^|\/)\s*\[?(?:ERROR|FATAL|SEVERE)\]?(?::|\s|$)/i;
/** Explicit warning labels used by Minecraft and the Java runtime. */
const WARN_LEVEL_PATTERN = /(?:^|\/)\s*\[?(?:WARN|WARNING)\]?(?::|\s|$)/i;

/** Finds the level marker Minecraft puts in a log line, when there is one. */
function getLogLevel(entry: GameLogLine): LogLevel {
  if (ERROR_LEVEL_PATTERN.test(entry.line)) return "error";
  if (WARN_LEVEL_PATTERN.test(entry.line)) return "warn";
  // Java stack traces and other process errors are written to stderr.
  return entry.stream === "stderr" ? "error" : "info";
}

/** The visible text color for one log level. */
function logTextClass(level: LogLevel): string {
  if (level === "error") return "text-destructive-text";
  if (level === "warn") return "text-link";
  return "text-foreground";
}

/** The visible label color for one log level. */
function logLabelClass(level: LogLevel): string {
  if (level === "error") return "text-destructive-text";
  if (level === "warn") return "text-link";
  return "text-muted-foreground";
}

/** Shows the game output with search, filtering and copy controls. */
export function GameLogPanel({
  instanceId,
  running,
  starting,
  onPlay,
}: GameLogPanelProps) {
  const lines = useGameLogLines(instanceId);
  const listRef = useRef<VirtualListHandle>(null);
  const [query, setQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<LogLevelFilter>("all");
  const [autoScroll, setAutoScroll] = useState(true);

  const levelCounts = useMemo(() => {
    const counts: Record<LogLevel, number> = { info: 0, warn: 0, error: 0 };
    for (const entry of lines) counts[getLogLevel(entry)] += 1;
    return counts;
  }, [lines]);

  const visibleLines = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return lines.filter((entry) => {
      if (levelFilter !== "all" && getLogLevel(entry) !== levelFilter) return false;
      return needle === "" || entry.line.toLowerCase().includes(needle);
    });
  }, [levelFilter, lines, query]);

  // Follow the output when auto-scroll is on. The filtered list is used so the
  // newest matching line stays visible as well.
  useEffect(() => {
    if (!autoScroll || visibleLines.length === 0) return;
    const frame = window.requestAnimationFrame(() => {
      listRef.current?.scrollToIndex(visibleLines.length - 1, "end");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [autoScroll, visibleLines]);

  /** Puts the plain text of the whole log on the clipboard. */
  async function copyLog() {
    try {
      await navigator.clipboard.writeText(lines.map((entry) => entry.line).join("\n"));
      toast.success("Log copied to the clipboard");
    } catch {
      toast.error("Could not copy the log");
    }
  }

  /** Removes the lines currently held in memory. */
  function clearLog() {
    clearGameLogs(instanceId);
  }

  /** Resets the search and level filter. */
  function clearFilters() {
    setQuery("");
    setLevelFilter("all");
  }

  const hasLines = lines.length > 0;
  const emptyAction =
    running || starting
      ? {
          label: running ? "Game running" : "Starting…",
          onClick: onPlay,
          disabled: true,
          icon: starting ? <LoaderCircle className="animate-spin" /> : undefined,
        }
      : { label: "Play", onClick: onPlay, icon: <Play /> };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <form role="search" onSubmit={(event) => event.preventDefault()}>
            <div className="relative w-48 max-w-full">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search logs..."
                aria-label="Search logs"
                className="h-8 pl-8"
                disabled={!hasLines}
              />
            </div>
          </form>

          <Tabs
            value={levelFilter}
            onValueChange={(value) => {
              if (value === "all" || value === "info" || value === "warn" || value === "error") {
                setLevelFilter(value);
              }
            }}
            className="block"
          >
            <TabsList aria-label="Log level">
              <TabsTrigger value="all" disabled={!hasLines}>
                All <span className="tabular-nums">({lines.length})</span>
              </TabsTrigger>
              <TabsTrigger value="info" disabled={!hasLines}>
                Info <span className="tabular-nums">({levelCounts.info})</span>
              </TabsTrigger>
              <TabsTrigger value="warn" disabled={!hasLines}>
                Warn <span className="tabular-nums">({levelCounts.warn})</span>
              </TabsTrigger>
              <TabsTrigger value="error" disabled={!hasLines}>
                Error <span className="tabular-nums">({levelCounts.error})</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <label
            htmlFor="game-log-auto-scroll"
            className="flex min-h-8 cursor-pointer items-center gap-2 text-[12px] font-bold leading-4 text-muted-foreground"
          >
            Auto-scroll
            <Switch
              id="game-log-auto-scroll"
              checked={autoScroll}
              onCheckedChange={setAutoScroll}
              disabled={!hasLines}
              aria-label="Auto-scroll logs"
              // Invisible 32px-tall hit area around the small track.
              className="relative after:absolute after:-inset-1.5 after:content-['']"
            />
          </label>

          <span className="h-5 w-px bg-border" aria-hidden />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void copyLog()}
            disabled={!hasLines}
          >
            <Copy />
            Copy log
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearLog}
            disabled={!hasLines}
          >
            <Trash2 />
            Clear
          </Button>
        </div>
      </div>

      <div className="flex min-h-[320px] flex-1 overflow-hidden rounded-md border border-border bg-surface-container">
        {!hasLines ? (
          <EmptyState
            title="Logs appear here when the game runs."
            action={emptyAction}
            className="flex-1 border-0 font-sans"
          />
        ) : visibleLines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center font-sans">
            <p className="text-[13px] leading-[18px] text-muted-foreground">
              No log lines match the current filters.
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          </div>
        ) : (
          <VirtualList
            ref={listRef}
            items={visibleLines}
            getItemKey={(entry) => entry.id}
            estimateSize={() => 22}
            className="min-h-0 flex-1 font-mono text-[11px] leading-[18px]"
            measure
            overscan={24}
            ariaLabel="Minecraft game log"
          >
            {(entry) => {
              const level = getLogLevel(entry);
              return (
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-sm px-2 py-0.5 transition-state hover:bg-surface-variant/40",
                    level === "warn" && "border-l-2 border-link bg-link/5",
                    level === "error" && "border-l-2 border-destructive-text bg-destructive/10",
                  )}
                >
                  <span
                    className={cn("shrink-0 font-bold select-none", logLabelClass(level))}
                  >
                    [{level.toUpperCase()}]
                  </span>
                  <span className={cn("min-w-0 whitespace-pre-wrap break-words", logTextClass(level))}>
                    {entry.line}
                  </span>
                </div>
              );
            }}
          </VirtualList>
        )}
      </div>
    </div>
  );
}
