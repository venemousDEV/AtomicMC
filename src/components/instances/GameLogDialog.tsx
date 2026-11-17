// Live log console for one instance's game: every "game-log" line in a
// scrolling, auto-following window, plus a "Copy log" button.

import { useEffect, useRef } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  VirtualList,
  type VirtualListHandle,
} from "@/components/ui/virtual-list";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useGameLogLines } from "@/hooks/useGameLogs";

interface GameLogDialogProps {
  /** Controlled open state. */
  open: boolean;
  /** Instance name shown in the title. */
  instanceName: string;
  /** Instance whose log is shown; null while the dialog is closed. */
  instanceId: string | null;
  onClose: () => void;
}

/** Shows the game output, scrolling to the newest line automatically. */
export function GameLogDialog({ open, instanceName, instanceId, onClose }: GameLogDialogProps) {
  const lines = useGameLogLines(open ? instanceId : null);
  const listRef = useRef<VirtualListHandle>(null);

  // Follow the output: pin the virtual list to the newest line whenever more
  // lines arrive or the dialog opens.
  useEffect(() => {
    if (!open || lines.length === 0) return;
    const frame = window.requestAnimationFrame(() => {
      listRef.current?.scrollToIndex(lines.length - 1, "end");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [lines, open]);

  /** Puts the plain text of the whole log on the clipboard. */
  async function copyLog() {
    try {
      await navigator.clipboard.writeText(lines.map((entry) => entry.line).join("\n"));
      toast.success("Log copied to the clipboard");
    } catch {
      toast.error("Could not copy the log");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-3xl" showCloseButton>
        <DialogHeader>
          <DialogTitle>Minecraft log — {instanceName}</DialogTitle>
          <DialogDescription>
            Live output from the game. {lines.length} line{lines.length === 1 ? "" : "s"}.
          </DialogDescription>
        </DialogHeader>

        {lines.length === 0 ? (
          <div className="h-80 overflow-auto rounded-md border bg-black/40 p-3 font-mono text-xs leading-relaxed">
            <p className="text-muted-foreground">Waiting for output…</p>
          </div>
        ) : (
          <VirtualList
            ref={listRef}
            items={lines}
            getItemKey={(entry) => entry.id}
            estimateSize={() => 20}
            className="h-80 rounded-md border bg-black/40 font-mono text-xs leading-relaxed"
            measure
            overscan={24}
            ariaLabel="Minecraft game log"
          >
            {(entry) => (
              <p
                className={
                  entry.stream === "stderr"
                    ? "whitespace-pre-wrap break-all px-3 text-red-400"
                    : "whitespace-pre-wrap break-all px-3 text-muted-foreground"
                }
              >
                {entry.line}
              </p>
            )}
          </VirtualList>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => void copyLog()} disabled={lines.length === 0}>
            <Copy />
            Copy log
          </Button>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
