// Source picker for the new-instance page. Only sources supported by the
// backend can be selected.

import { FileUp, Flame, PlusCircle } from "lucide-react";

import { cn } from "cn";

/** A source that can create an instance. */
export type NewInstanceSource = "scratch" | "import";

interface NewInstanceSourceListProps {
  /** The currently selected source. */
  source: NewInstanceSource;
  /** Called when another working source is selected. */
  onSourceChange: (source: NewInstanceSource) => void;
  /** Prevents switching sources while a long import is running. */
  disabled?: boolean;
}

/** Vertical list of the available instance sources. */
export function NewInstanceSourceList({
  source,
  onSourceChange,
  disabled = false,
}: NewInstanceSourceListProps) {
  return (
    <nav
      aria-label="Instance source"
      className="flex w-[230px] min-w-[230px] shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-border p-4"
    >
      <span className="mb-1 px-2 text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase">
        Source
      </span>

      <button
        type="button"
        aria-pressed={source === "scratch"}
        onClick={() => onSourceChange("scratch")}
        disabled={disabled}
        className={cn(
          "relative flex min-h-9 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-[12px] font-bold leading-4",
          "transition-state",
          source === "scratch"
            ? "bg-selected text-selected-foreground"
            : "text-muted-foreground hover:bg-surface-container hover:text-foreground",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        {source === "scratch" && (
          <span
            aria-hidden
            className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-[2px] bg-indicator"
          />
        )}
        <PlusCircle className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        <span>From scratch</span>
      </button>

      <button
        type="button"
        aria-pressed={source === "import"}
        onClick={() => onSourceChange("import")}
        disabled={disabled}
        className={cn(
          "relative flex min-h-9 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-[12px] font-bold leading-4",
          "transition-state",
          source === "import"
            ? "bg-selected text-selected-foreground"
            : "text-muted-foreground hover:bg-surface-container hover:text-foreground",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        {source === "import" && (
          <span
            aria-hidden
            className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-[2px] bg-indicator"
          />
        )}
        <FileUp className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        <span>Import file</span>
      </button>

      <div
        aria-disabled="true"
        className="flex min-h-9 w-full cursor-not-allowed items-center justify-between gap-2 rounded-md px-3 py-2 text-[12px] font-bold leading-4 text-muted-foreground opacity-50"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Flame className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          <span className="truncate">CurseForge modpack</span>
        </div>
        <span className="shrink-0 rounded-full border border-border bg-surface-container px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">
          Coming soon
        </span>
      </div>
    </nav>
  );
}
