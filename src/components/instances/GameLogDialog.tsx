// Live log console for one instance's game: every "game-log" line in a
// scrolling, auto-following window, plus a "Copy log" button.

import { useEffect, useRef } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { GameLogLine } from "@/lib/launch";

interface GameLogDialogProps {
  /** Controlled open state. */
  open: boolean;
  /** Instance name shown in the title. */
  instanceName: string;
  /** All lines collected so far, oldest first. */
  lines: GameLogLine[];
  onClose: () => void;
}

/** Shows the game output, scrolling to the newest line automatically. */
export function GameLogDialog({ open, instanceName, lines, onClose }: GameLogDialogProps) {
  const boxRef = useRef<HTMLDivElement>(null);

  // Follow the output: pin the scroll position to the newest line whenever
  // more lines arrive or the dialog opens.
  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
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

        <div
          ref={boxRef}
          className="h-80 overflow-auto rounded-md border bg-black/40 p-3 font-mono text-xs leading-relaxed"
        >
          {lines.length === 0 ? (
            <p className="text-muted-foreground">Waiting for output…</p>
          ) : (
            lines.map((entry, index) => (
              <p
                key={index}
                className={
                  entry.stream === "stderr" ? "whitespace-pre-wrap break-all text-red-400" : "whitespace-pre-wrap break-all text-muted-foreground"
                }
              >
                {entry.line}
              </p>
            ))
          )}
        </div>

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
