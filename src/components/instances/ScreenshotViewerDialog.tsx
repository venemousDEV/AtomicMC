// The full-size viewer for one screenshot: the picture in the middle with
// Previous / Next buttons (the left and right arrow keys work too), the file
// name, and the actions to copy or delete the picture.

import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Image as ImageIcon,
  LoaderCircle,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { copyImageToClipboard } from "@/lib/clipboard";
import { readScreenshotCached, type Screenshot } from "@/lib/screenshots";

interface ScreenshotViewerDialogProps {
  /** The screenshots to page through, newest first. */
  screenshots: Screenshot[];
  /** Index of the picture that is shown. */
  index: number;
  /** The instance the screenshot belongs to. */
  instanceId: string;
  /** Called when the shown picture changes. */
  onIndexChange: (index: number) => void;
  /** Called when the viewer closes. */
  onClose: () => void;
  /** Called when the Delete button is pressed. */
  onDelete: (screenshot: Screenshot) => void;
}

/** The full-size screenshot viewer. */
export function ScreenshotViewerDialog({
  screenshots,
  index,
  instanceId,
  onIndexChange,
  onClose,
  onDelete,
}: ScreenshotViewerDialogProps) {
  const current = screenshots[index];
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);

  // Load the picture of the shown screenshot. The data is cached, so the
  // picture is usually already there from the gallery.
  useEffect(() => {
    if (current === undefined) return;
    let cancelled = false;
    setDataUrl(null);
    readScreenshotCached(instanceId, current.name)
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [current, instanceId]);

  if (current === undefined) return null;

  const isFirst = index <= 0;
  const isLast = index >= screenshots.length - 1;

  /** Shows the previous screenshot. */
  function showPrevious() {
    if (isFirst) return;
    onIndexChange(index - 1);
  }

  /** Shows the next screenshot. */
  function showNext() {
    if (isLast) return;
    onIndexChange(index + 1);
  }

  /** Puts the picture on the system clipboard. */
  async function handleCopy() {
    if (dataUrl === null) return;
    setCopying(true);
    try {
      await copyImageToClipboard(dataUrl);
      toast.success(`Copied “${current.name}” to the clipboard`);
    } catch (err: unknown) {
      toast.error("The picture could not be copied", {
        description: `${String(err)}. Open the screenshots folder and copy the file there.`,
      });
    } finally {
      setCopying(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        // The viewer has no separate description text, so the dialog does not
        // announce one.
        aria-describedby={undefined}
        className="flex h-[90vh] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl"
        onKeyDown={(event) => {
          // The left and right arrow keys page through the pictures.
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            showPrevious();
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            showNext();
          }
        }}
      >
        {/* Top bar: the file name, the counter and the actions. */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-5 py-3">
          <DialogTitle className="flex min-w-0 items-center gap-3 text-body font-medium">
            <ImageIcon className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="truncate text-foreground">{current.name}</span>
            <span className="shrink-0 text-meta font-normal text-muted-foreground tabular-nums">
              ({index + 1} of {screenshots.length})
            </span>
          </DialogTitle>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCopy()}
              disabled={copying || dataUrl === null}
            >
              {copying ? (
                <LoaderCircle className="animate-spin" aria-hidden />
              ) : (
                <Copy strokeWidth={1.75} aria-hidden />
              )}
              Copy image
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-muted"
              onClick={() => onDelete(current)}
            >
              <Trash2 strokeWidth={1.75} aria-hidden />
              Delete
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onClose}
                  aria-label="Close viewer"
                >
                  <X strokeWidth={1.75} aria-hidden />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Close viewer</TooltipContent>
            </Tooltip>
          </div>
        </header>

        {/* The picture with the Previous and Next buttons around it. */}
        <div className="flex min-h-0 flex-1 items-center justify-between gap-4 bg-background p-4">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="icon-lg"
                onClick={showPrevious}
                disabled={isFirst}
                aria-label="Previous screenshot"
                className="shrink-0 rounded-full"
              >
                <ChevronLeft strokeWidth={1.75} aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Previous screenshot</TooltipContent>
          </Tooltip>

          <div className="flex min-h-0 flex-1 items-center justify-center">
            {dataUrl !== null ? (
              <img
                src={dataUrl}
                alt={current.name}
                className="max-h-full max-w-full rounded-md border border-border object-contain"
              />
            ) : (
              <LoaderCircle
                className="size-5 animate-spin text-muted-foreground"
                aria-hidden
              />
            )}
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="icon-lg"
                onClick={showNext}
                disabled={isLast}
                aria-label="Next screenshot"
                className="shrink-0 rounded-full"
              >
                <ChevronRight strokeWidth={1.75} aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">Next screenshot</TooltipContent>
          </Tooltip>
        </div>
      </DialogContent>
    </Dialog>
  );
}
