// The full-size viewer for one screenshot: the picture in the middle with
// Previous / Next buttons (the left and right arrow keys work too), the file
// name, and the actions to copy or delete the picture.

import { useEffect, useMemo, useRef, useState } from "react";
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

import Carousel from "@/components/reactbits/Carousel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { copyImageToClipboard } from "@/lib/clipboard";
import { readScreenshotCached, type Screenshot } from "@/lib/screenshots";

type ArrowKey = "ArrowLeft" | "ArrowRight";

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
  /** The picture data URLs, loaded for the shown picture and its neighbours. */
  const [dataUrls, setDataUrls] = useState<Record<string, string>>({});
  /** The files a picture has already been requested for. */
  const requestedRef = useRef(new Set<string>());
  /** The wrapper around the carousel, so the arrow keys can reach it. */
  const carouselHostRef = useRef<HTMLDivElement>(null);
  const [copying, setCopying] = useState(false);

  // Load the shown picture and the ones next to it, so paging is instant. The
  // data is cached, so the pictures are usually already there from the gallery.
  useEffect(() => {
    const wanted: string[] = [];
    for (const offset of [0, 1, -1]) {
      const shot = screenshots[index + offset];
      if (shot !== undefined) wanted.push(shot.name);
    }
    for (const name of wanted) {
      if (requestedRef.current.has(name)) continue;
      requestedRef.current.add(name);
      readScreenshotCached(instanceId, name)
        .then((url) => {
          setDataUrls((current) => ({ ...current, [name]: url }));
        })
        .catch(() => {
          // A picture that cannot be read keeps the spinner; moving on and
          // back tries again.
          requestedRef.current.delete(name);
        });
    }
  }, [screenshots, index, instanceId]);

  // Put the focus on the carousel, so the arrow keys page right away.
  useEffect(() => {
    const root = carouselHostRef.current?.querySelector<HTMLElement>(
      '[role="region"]',
    );
    root?.focus({ preventScroll: true });
  }, []);

  const items = useMemo(
    () =>
      screenshots.map((shot) => ({
        id: shot.name,
        image: dataUrls[shot.name],
        alt: shot.name,
      })),
    [screenshots, dataUrls],
  );

  if (current === undefined) return null;

  const dataUrl = dataUrls[current.name];

  /** Sends a paging key to the carousel (the carousel owns the animation). */
  function sendKey(key: ArrowKey) {
    const root = carouselHostRef.current?.querySelector<HTMLElement>(
      '[role="region"]',
    );
    if (root === null || root === undefined) return;
    root.focus({ preventScroll: true });
    root.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  }

  const isFirst = index <= 0;
  const isLast = index >= screenshots.length - 1;

  /** Puts the picture on the system clipboard. */
  async function handleCopy() {
    if (dataUrl === undefined) return;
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
          // The left and right arrow keys page through the pictures. When the
          // focus is inside the carousel, it already handled the key.
          if (event.defaultPrevented) return;
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            sendKey("ArrowLeft");
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            sendKey("ArrowRight");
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
              disabled={copying || dataUrl === undefined}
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
                onClick={() => sendKey("ArrowLeft")}
                disabled={isFirst}
                aria-label="Previous screenshot"
                className="shrink-0 rounded-full"
              >
                <ChevronLeft strokeWidth={1.75} aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Previous screenshot</TooltipContent>
          </Tooltip>

          {/* React Bits Carousel: pages through the screenshots with a fade. */}
          <div
            ref={carouselHostRef}
            className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center"
          >
            <Carousel
              items={items}
              baseWidth="100%"
              aspectRatio={16 / 9}
              radius={8}
              frame={false}
              effect="fade"
              indicator="none"
              arrows={false}
              autoplay={false}
              loop={false}
              draggable
              initialIndex={index}
              onChange={onIndexChange}
              className="min-w-0"
            />
            {dataUrl === undefined && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <LoaderCircle
                  className="size-5 animate-spin text-muted-foreground"
                  aria-hidden
                />
              </div>
            )}
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="icon-lg"
                onClick={() => sendKey("ArrowRight")}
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
