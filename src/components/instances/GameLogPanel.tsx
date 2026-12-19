// Live game-log console shown in the instance page's Logs tab. The store in
// useGameLogs keeps the newest 5000 lines and batches event updates so long
// Minecraft sessions do not slow down the UI.

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, LoaderCircle, Play, Trash2 } from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { DataTableFrame } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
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
/** A leading timestamp such as "14:22:01" or "[14:22:01]". */
const TIMESTAMP_PATTERN = /^\[?(\d{2}:\d{2}:\d{2})\]?\s*/;

/** Finds the level marker Minecraft puts in a log line, when there is one. */
function getLogLevel(entry: GameLogLine): LogLevel {
  if (ERROR_LEVEL_PATTERN.test(entry.line)) return "error";
  if (WARN_LEVEL_PATTERN.test(entry.line)) return "warn";
  // Java stack traces and other process errors are written to stderr.
  return entry.stream === "stderr" ? "error" : "info";
}

/** Splits an optional leading timestamp from the rest of the line. */
function splitTimestamp(line: string): { time: string | null; text: string } {
  const match = TIMESTAMP_PATTERN.exec(line);
  if (match === null) return { time: null, text: line };
  return { time: match[1], text: line.slice(match[0].length) };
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
          icon: starting ? (
            <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
          ) : undefined,
        }
      : {
          label: "Play",
          onClick: onPlay,
          icon: <Play strokeWidth={1.75} aria-hidden />,
        };

  const footerText = !hasLines
    ? "0 lines"
    : visibleLines.length === 0
      ? `0 of ${lines.length.toLocaleString("en-US")} lines`
      : `Showing the last ${visibleLines.length.toLocaleString("en-US")} of ${lines.length.toLocaleString("en-US")} lines`;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
      <h2 className="shrink-0 text-title font-medium text-foreground">Logs</h2>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="log lines"
          disabled={!hasLines}
          className="min-w-48 flex-1"
        />

        <SegmentedControl<LogLevelFilter>
          value={levelFilter}
          ariaLabel="Log level"
          onValueChange={setLevelFilter}
          options={[
            { value: "all", label: "All" },
            { value: "info", label: "Info" },
            { value: "warn", label: "Warn" },
            { value: "error", label: "Error" },
          ]}
          className={cn(!hasLines && "pointer-events-none opacity-50")}
        />

        <label
          htmlFor="game-log-auto-scroll"
          className="flex min-h-10 cursor-pointer items-center gap-2 text-secondary text-muted-foreground"
        >
          Auto-scroll
          <Switch
            id="game-log-auto-scroll"
            checked={autoScroll}
            onCheckedChange={setAutoScroll}
            disabled={!hasLines}
            aria-label="Auto-scroll logs"
          />
        </label>

        <Button
          type="button"
          variant="secondary"
          className="px-3"
          onClick={() => void copyLog()}
          disabled={!hasLines}
        >
          <Copy strokeWidth={1.75} aria-hidden />
          Copy log
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="px-3"
          onClick={clearLog}
          disabled={!hasLines}
        >
          <Trash2 strokeWidth={1.75} aria-hidden />
          Clear
        </Button>
      </div>

      <DataTableFrame className="log-frame min-h-0 flex-1">
        {!hasLines ? (
          <EmptyState
            title="Logs appear here when the game runs."
            action={emptyAction}
            className="flex-1"
          />
        ) : visibleLines.length === 0 ? (
          <EmptyState
            title="No log lines match the current filters"
            description="Try a different level or clear the search."
            action={{
              label: "Clear filters",
              onClick: clearFilters,
              variant: "secondary",
            }}
            className="flex-1"
          />
        ) : (
          <VirtualList
            ref={listRef}
            items={visibleLines}
            getItemKey={(entry) => entry.id}
            estimateSize={() => 22}
            className="min-h-0 flex-1 p-2 font-mono text-meta"
            measure
            overscan={24}
            ariaLabel="Minecraft game log"
          >
            {(entry) => {
              const level = getLogLevel(entry);
              const { time, text } = splitTimestamp(entry.line);
              return (
                <div
                  className={cn(
                    "log-line flex items-start gap-2 rounded-sm border-l-2 border-transparent px-2 py-0.5 transition-state hover:bg-muted",
                    level === "warn" && "border-warning",
                    level === "error" && "border-danger",
                  )}
                >
                  {time !== null && (
                    <span className="log-time shrink-0 text-muted-foreground select-none">
                      {time}
                    </span>
                  )}
                  <span
                    className={cn(
                      "log-level shrink-0 font-medium select-none",
                      level === "error"
                        ? "text-danger"
                        : level === "warn"
                          ? "text-warning"
                          : "text-muted-foreground",
                    )}
                  >
                    {level.toUpperCase()}
                  </span>
                  <span className="min-w-0 whitespace-pre-wrap break-words text-foreground">
                    {text}
                  </span>
                </div>
              );
            }}
          </VirtualList>
        )}
      </DataTableFrame>

      <p
        role="status"
        aria-live="polite"
        className="shrink-0 text-meta text-muted-foreground"
      >
        {footerText}
      </p>
    </div>
  );
}
