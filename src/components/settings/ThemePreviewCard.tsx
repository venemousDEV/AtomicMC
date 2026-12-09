// One selectable theme card for the Appearance section. The small window
// inside the card is drawn with theme tokens only, so it previews the real
// colours of the light or dark palette.

import { Check } from "lucide-react";
import { cn } from "cn";

import type { Theme } from "@/lib/theme";

interface ThemePreviewCardProps {
  /** Theme this card chooses. */
  value: Theme;
  /** Title under the preview, e.g. "Dark". */
  label: string;
  /** One short supporting line. */
  hint: string;
  /** Whether this theme is the current choice. */
  selected: boolean;
  /** Called when the card is clicked. */
  onSelect: (theme: Theme) => void;
}

/** A tiny mock of the launcher window using one palette. */
function MiniWindow({ tone }: { tone: "light" | "dark" }) {
  return (
    <div
      aria-hidden
      className={cn(
        "flex h-full flex-col overflow-hidden bg-background",
        tone === "light" ? "light" : "dark",
      )}
    >
      {/* Fake title bar with a few window marks. */}
      <div className="flex h-3.5 shrink-0 items-center justify-between border-b border-border bg-surface-container px-1.5">
        <div className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-indicator" />
          <span className="h-1 w-6 rounded-full bg-border" />
        </div>
        <div className="flex gap-0.5">
          <span className="size-1 rounded-full bg-border" />
          <span className="size-1 rounded-full bg-border" />
        </div>
      </div>

      {/* Fake sidebar and content card. */}
      <div className="flex min-h-0 flex-1 gap-1.5 p-1.5">
        <div className="flex w-7 shrink-0 flex-col gap-1 rounded bg-sidebar p-1">
          <span className="h-1.5 w-full rounded-sm bg-sidebar-indicator" />
          <span className="h-1.5 w-full rounded-sm bg-sidebar-muted/40" />
          <span className="h-1.5 w-full rounded-sm bg-sidebar-muted/40" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="h-1.5 w-10 rounded-sm bg-foreground/80" />
          <div className="flex flex-1 items-center gap-1 rounded border border-border bg-card p-1">
            <span className="size-4 shrink-0 rounded-sm bg-indicator/30" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="h-1 w-8 rounded-sm bg-foreground/80" />
              <span className="h-0.5 w-5 rounded-sm bg-muted-foreground/60" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Draws the preview: one palette, or both for the System choice. */
function ThemePreview({ theme }: { theme: Theme }) {
  if (theme === "system") {
    return (
      <div className="flex h-full" aria-hidden>
        <div className="w-1/2 border-r border-border">
          <MiniWindow tone="light" />
        </div>
        <div className="w-1/2">
          <MiniWindow tone="dark" />
        </div>
      </div>
    );
  }
  return <MiniWindow tone={theme} />;
}

/** Selectable card with a live preview of one theme. */
export function ThemePreviewCard({
  value,
  label,
  hint,
  selected,
  onSelect,
}: ThemePreviewCardProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(value)}
      className={cn(
        "group relative flex flex-col gap-2.5 rounded-md border p-3 text-left",
        "transition-state outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "border-indicator bg-selected/40"
          : "border-border bg-surface-variant hover:border-control-border",
      )}
    >
      {/* A check as well as the border shows the selected card. */}
      {selected && (
        <span
          aria-hidden
          className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-indicator text-background"
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      )}

      <div className="h-24 w-full overflow-hidden rounded border border-border">
        <ThemePreview theme={value} />
      </div>

      <div>
        <span className="block text-[13px] font-bold leading-[18px] text-foreground">
          {label}
        </span>
        <span className="block text-[11px] leading-4 text-muted-foreground">{hint}</span>
      </div>
    </button>
  );
}
