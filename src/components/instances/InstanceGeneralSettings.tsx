// General settings section for one Minecraft instance.

import { IconPicker } from "@/components/instances/IconPicker";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import { LoaderPicker } from "@/components/instances/LoaderPicker";
import { formatPlayTime } from "@/components/instances/instanceFormat";
import type {
  InstanceSettingsDraft,
  UpdateInstanceSettings,
} from "@/components/instances/instanceSettingsDraft";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Instance } from "@/lib/instances";

interface InstanceGeneralSettingsProps {
  /** The instance being edited. */
  instance: Instance;
  /** Current editable values. */
  draft: Pick<
    InstanceSettingsDraft,
    | "name"
    | "icon"
    | "iconUploadPath"
    | "group"
    | "notes"
    | "loader"
    | "loaderVersion"
  >;
  /** Validation messages for the fields that need attention. */
  errors?: {
    name?: string;
    loaderVersion?: string;
  };
  /** Updates one editable value. */
  onUpdate: UpdateInstanceSettings;
}

/** Shows the identity, organization and loader fields. */
export function InstanceGeneralSettings({
  instance,
  draft,
  errors,
  onUpdate,
}: InstanceGeneralSettingsProps) {
  return (
    <div className="flex max-w-xl flex-col gap-5">
      <div className="flex items-start gap-4">
        <div className="flex flex-col gap-1.5">
          <Label>Icon</Label>
          <div className="flex items-center gap-2.5">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-md border border-border bg-surface-container">
              <InstanceIcon
                key={`${draft.icon}:${draft.iconUploadPath ?? ""}`}
                icon={draft.icon}
                instanceId={instance.id}
                boxClassName="size-14"
                glyphClassName="size-7"
              />
            </div>
            <IconPicker
              key={`${draft.icon}:${draft.iconUploadPath ?? ""}`}
              value={draft.icon}
              instanceId={instance.id}
              uploadPath={draft.iconUploadPath}
              onChange={(icon) => onUpdate("icon", icon)}
              onUploadPathChange={(path) => onUpdate("iconUploadPath", path)}
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label htmlFor="settings-name">Instance name</Label>
          <Input
            id="settings-name"
            value={draft.name}
            onChange={(event) => onUpdate("name", event.target.value)}
            maxLength={100}
            aria-invalid={errors?.name !== undefined}
            aria-describedby={
              errors?.name !== undefined ? "settings-name-error" : undefined
            }
          />
          {errors?.name !== undefined ? (
            <p
              id="settings-name-error"
              role="alert"
              className="text-[12px] leading-4 text-destructive-text"
            >
              {errors.name}
            </p>
          ) : (
            <p className="text-[11px] leading-4 text-muted-foreground">
              Displayed in launcher grids and sidebar.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="settings-group">Group</Label>
        <Input
          id="settings-group"
          value={draft.group}
          onChange={(event) => onUpdate("group", event.target.value)}
          maxLength={50}
          placeholder="Survival"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="settings-notes">Notes (shown on the card)</Label>
        <Textarea
          id="settings-notes"
          value={draft.notes}
          onChange={(event) => onUpdate("notes", event.target.value)}
          placeholder="What this instance is for, seed, to-do…"
          maxLength={2000}
        />
      </div>

      {instance.playTime > 0 && (
        <p className="text-[12px] leading-4 text-muted-foreground">
          Total play time: {formatPlayTime(instance.playTime)}
        </p>
      )}

      <div className="my-1 h-px bg-border" />

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="settings-minecraft-version">Minecraft version</Label>
          <span className="text-[11px] leading-4 text-muted-foreground">
            Fixed for this instance
          </span>
        </div>
        <div className="flex items-center justify-between rounded-md border border-border bg-surface-variant px-3 py-2">
          <span className="font-mono text-[13px] font-bold text-foreground">
            {instance.mcVersion}
          </span>
          <span className="rounded border border-border bg-surface-container px-2 py-0.5 text-[11px] leading-4 text-muted-foreground">
            Read only
          </span>
        </div>
      </div>

      <LoaderPicker
        layout="inline"
        loader={draft.loader}
        loaderVersion={draft.loaderVersion}
        mcVersion={instance.mcVersion}
        versionError={errors?.loaderVersion}
        onLoaderChange={(loader) => onUpdate("loader", loader)}
        onVersionChange={(version) => onUpdate("loaderVersion", version)}
      />
    </div>
  );
}
