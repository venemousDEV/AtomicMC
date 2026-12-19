// Instance icon picker. The "Change icon" button opens a slide-over with the
// built-in icons and the custom-image upload used by the backend.

import { useState } from "react";
import {
  Blocks,
  Check,
  ImagePlus,
  Trash2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { SlideOver } from "@/components/SlideOver";
import { Button } from "@/components/ui/button";
import {
  BUILT_IN_ICONS,
  useCustomIconUrl,
} from "@/components/instances/InstanceIcon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { CUSTOM_ICON } from "@/lib/instances";

/** Image types accepted by the backend icon command. */
const IMAGE_FILTERS = [
  { name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp"] },
];

interface IconPickerProps {
  /** Current value of `instance.icon`. */
  value: string;
  /** Called with the new value ("", a built-in key or "custom"). */
  onChange: (value: string) => void;
  /** Instance id, required for uploading a custom image. */
  instanceId: string;
  /** Local path of an image picked but not saved yet. */
  uploadPath: string | null;
  /** Called when the picked image path changes. */
  onUploadPathChange: (path: string | null) => void;
}

/** Opens the icon slide-over from the General settings section. */
export function IconPicker({
  value,
  onChange,
  instanceId,
  uploadPath = null,
  onUploadPathChange,
}: IconPickerProps) {
  const [openPicker, setOpenPicker] = useState(false);
  const [pendingIcon, setPendingIcon] = useState(value);
  const [pendingUploadPath, setPendingUploadPath] = useState(uploadPath);
  const customUrl = useCustomIconUrl(instanceId, value === CUSTOM_ICON);

  /** Opens the picker with the currently saved icon selected. */
  function showPicker() {
    setPendingIcon(value);
    setPendingUploadPath(uploadPath);
    setOpenPicker(true);
  }

  /** Opens the file dialog and keeps the picked image for the Save action. */
  async function handleUpload() {
    try {
      const picked = await open({
        multiple: false,
        directory: false,
        filters: IMAGE_FILTERS,
        title: "Choose an instance icon",
      });
      if (picked === null) return;
      setPendingUploadPath(picked);
      setPendingIcon(CUSTOM_ICON);
    } catch (err: unknown) {
      toast.error("Could not choose that image", { description: String(err) });
    }
  }

  /**
   * Removes the custom image. The launcher falls back to the default icon,
   * so the picker never points at an image that is not stored.
   */
  function handleRemoveCustom() {
    setPendingUploadPath(null);
    setPendingIcon("");
  }

  /** Applies the selected icon and closes the slide-over. */
  function useSelectedIcon() {
    onChange(pendingIcon);
    onUploadPathChange(pendingUploadPath);
    setOpenPicker(false);
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={showPicker}
        aria-haspopup="dialog"
      >
        Change icon
      </Button>

      <SlideOver
        open={openPicker}
        onOpenChange={setOpenPicker}
        title="Choose icon"
        description="Select a built-in icon or upload a custom image."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOpenPicker(false)}
            >
              Cancel
            </Button>
            <Button type="button" onClick={useSelectedIcon}>
              <Check strokeWidth={1.75} aria-hidden />
              Use icon
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <span className="text-body font-medium text-foreground">
              Custom image
            </span>
            <Button
              type="button"
              variant="secondary"
              className="h-auto min-h-12 w-full justify-center whitespace-normal border-dashed py-3"
              onClick={() => void handleUpload()}
            >
              <Upload strokeWidth={1.75} aria-hidden />
              Upload custom image
            </Button>
            <p className="text-center text-meta text-muted-foreground">
              PNG, JPG/JPEG, GIF or WebP up to 2 MB. A 128x128 px square works best.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-meta font-medium text-muted-foreground">
              Built-in icons
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <div className="grid grid-cols-5 gap-3">
            <IconTile
              label="Default"
              selected={pendingIcon === ""}
              onClick={() => {
                setPendingUploadPath(null);
                setPendingIcon("");
              }}
              Icon={Blocks}
            />
            {BUILT_IN_ICONS.map((builtIn) => (
              <IconTile
                key={builtIn.key}
                label={builtIn.name}
                selected={pendingIcon === builtIn.key}
                onClick={() => {
                  setPendingUploadPath(null);
                  setPendingIcon(builtIn.key);
                }}
                Icon={builtIn.Icon}
                iconClassName={builtIn.color}
              />
            ))}
          </div>

          {(pendingUploadPath !== null ||
            (pendingIcon === CUSTOM_ICON && customUrl !== null)) && (
            <div className="flex items-center gap-3 rounded-md border border-border bg-card p-3">
              <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                {pendingUploadPath !== null ? (
                  <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
                ) : customUrl !== null ? (
                  <img src={customUrl} alt="Custom icon" className="size-full object-cover" />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-secondary font-medium text-foreground">
                  {pendingUploadPath !== null
                    ? "New custom image selected"
                    : "Custom image selected"}
                </p>
                <p className="truncate text-meta text-muted-foreground">
                  {pendingUploadPath !== null
                    ? "The image will be saved with this instance."
                    : "The image is stored with this instance."}
                </p>
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={handleRemoveCustom}
                    aria-label="Remove custom image"
                  >
                    <Trash2 strokeWidth={1.75} aria-hidden />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Remove custom image</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </SlideOver>
    </>
  );
}

/** One built-in icon in the selection grid. */
function IconTile({
  label,
  selected,
  onClick,
  Icon,
  iconClassName,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  Icon: LucideIcon;
  iconClassName?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "relative flex aspect-square min-h-12 items-center justify-center rounded-md border",
        "transition-state outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "border-input bg-muted"
          : "border-border bg-card hover:bg-muted",
      )}
    >
      {selected && (
        <span
          aria-hidden
          className="absolute inset-y-1.5 left-0 w-1 rounded-sm bg-primary"
        />
      )}
      <Icon
        className={cn(
          "size-6",
          selected ? "text-foreground" : (iconClassName ?? "text-primary"),
        )}
        strokeWidth={1.5}
        aria-hidden
      />
      {selected && (
        <span className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-2.5" strokeWidth={2.5} aria-hidden />
        </span>
      )}
    </button>
  );
}
