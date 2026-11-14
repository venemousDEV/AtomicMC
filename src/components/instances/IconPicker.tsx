// Icon picker: a grid of built-in icons plus, for saved instances, an
// "Upload image" button that opens the OS file dialog and copies the picked
// image into the instance folder (the backend command does the copying).
// `value` mirrors `instance.icon`: "", a built-in key or "custom".

import { useState } from "react";
import { Blocks, ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import {
  BUILT_IN_ICONS,
  invalidateCustomIconCache,
  useCustomIconUrl,
} from "@/components/instances/InstanceIcon";
import {
  CUSTOM_ICON,
  clearInstanceIcon,
  setInstanceIcon,
} from "@/lib/instances";

/** Image filters for the upload dialog. */
const IMAGE_FILTERS = [
  { name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp"] },
];

interface IconPickerProps {
  /** Current value of `instance.icon`. */
  value: string;
  /** Called with the new value ("", a built-in key or "custom"). */
  onChange: (value: string) => void;
  /**
   * Instance id — required for uploading a custom image (the backend needs
   * to know where to store it). Omit for not-yet-created instances.
   */
  instanceId?: string;
}

/** The icon grid shared by the create dialog and the settings dialog. */
export function IconPicker({ value, onChange, instanceId }: IconPickerProps) {
  // Shown while the picked image is being copied by the backend.
  const [uploading, setUploading] = useState(false);
  const customUrl = useCustomIconUrl(instanceId ?? "", value === CUSTOM_ICON && !!instanceId);

  /** Opens the file dialog, sends the path to the backend, reports back. */
  async function handleUpload() {
    if (!instanceId || uploading) return;
    try {
      const picked = await open({
        multiple: false,
        directory: false,
        filters: IMAGE_FILTERS,
        title: "Choose an instance icon",
      });
      // null means the user closed the dialog without choosing.
      if (picked === null) return;
      setUploading(true);
      await setInstanceIcon(instanceId, picked);
      invalidateCustomIconCache(instanceId);
      onChange(CUSTOM_ICON);
    } catch (err: unknown) {
      toast.error("Could not use that image", { description: String(err) });
    } finally {
      setUploading(false);
    }
  }

  /** Removes a custom icon; the instance goes back to the default. */
  async function handleRemoveCustom() {
    if (!instanceId || uploading) return;
    try {
      setUploading(true);
      await clearInstanceIcon(instanceId);
      invalidateCustomIconCache(instanceId);
      onChange("");
    } catch (err: unknown) {
      toast.error("Could not remove the icon", { description: String(err) });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-start gap-1.5">
        {/* The "no icon" tile: the grey placeholder everyone starts with. */}
        <IconTile
          selected={value === ""}
          title="Default"
          onClick={() => onChange("")}
          preview={
            <div className="flex size-9 items-center justify-center rounded bg-muted text-muted-foreground">
              <Blocks className="size-5" />
            </div>
          }
        />

        {BUILT_IN_ICONS.map((builtIn) => (
          <IconTile
            key={builtIn.key}
            selected={value === builtIn.key}
            title={builtIn.name}
            onClick={() => onChange(builtIn.key)}
            preview={
              <div className="flex size-9 items-center justify-center rounded bg-muted">
                <builtIn.Icon className={cn("size-5", builtIn.color)} />
              </div>
            }
          />
        ))}

        {/* Custom upload — only for instances that already exist. */}
        {instanceId && (
          <IconTile
            selected={value === CUSTOM_ICON}
            title={customUrl !== null ? "Custom image" : "Upload an image"}
            onClick={() => (customUrl !== null ? onChange(CUSTOM_ICON) : void handleUpload())}
            preview={
              customUrl !== null ? (
                <img
                  src={customUrl}
                  alt="Custom icon"
                  className="size-9 rounded object-cover"
                />
              ) : (
                <div className="flex size-9 items-center justify-center rounded border border-dashed text-muted-foreground">
                  {uploading ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <ImagePlus className="size-5" />
                  )}
                </div>
              )
            }
          />
        )}
      </div>

      {/* Remove button + explanation for custom icons. */}
      {instanceId && value === CUSTOM_ICON && (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void handleRemoveCustom()}
            disabled={uploading}
          >
            <Trash2 />
            Remove image
          </Button>
          <p className="text-muted-foreground text-xs">
            Pick the "Upload an image" tile again to replace it.
          </p>
        </div>
      )}
    </div>
  );
}

/** One clickable preview tile in the picker grid. */
function IconTile({
  selected,
  title,
  onClick,
  preview,
}: {
  selected: boolean;
  title: string;
  onClick: () => void;
  preview: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn(
        "rounded-md border p-0.5 transition-colors hover:bg-accent/50",
        selected ? "border-foreground" : "border-transparent",
      )}
    >
      {preview}
    </button>
  );
}
