// General settings rows for one Minecraft instance: identity, organization,
// notes and the mod loader.

import { IconPicker } from "@/components/instances/IconPicker";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import { LoaderPicker } from "@/components/instances/LoaderPicker";
import { SettingsRow } from "@/components/instances/SettingsRow";
import type {
  InstanceSettingsDraft,
  UpdateInstanceSettings,
} from "@/components/instances/instanceSettingsDraft";
import { Input } from "@/components/ui/input";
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

/** Shows the identity, organization and loader rows. */
export function InstanceGeneralSettings({
  instance,
  draft,
  errors,
  onUpdate,
}: InstanceGeneralSettingsProps) {
  return (
    <div className="flex flex-col border-t border-border pt-4 first:border-t-0 first:pt-0">
      <SettingsRow
        label="Name"
        help="Shown in your instance list."
        htmlFor="settings-name"
        error={errors?.name}
        errorId="settings-name-error"
        required
      >
        <Input
          id="settings-name"
          value={draft.name}
          onChange={(event) => onUpdate("name", event.target.value)}
          maxLength={100}
          aria-required="true"
          aria-invalid={errors?.name !== undefined}
          aria-describedby={
            errors?.name !== undefined ? "settings-name-error" : undefined
          }
        />
      </SettingsRow>

      <SettingsRow label="Icon" help="A built-in icon or a custom image.">
        <div className="flex items-center gap-3">
          <InstanceIcon
            key={`${draft.icon}:${draft.iconUploadPath ?? ""}`}
            icon={draft.icon}
            instanceId={instance.id}
            boxClassName="size-10"
            glyphClassName="size-5"
          />
          <IconPicker
            key={`${draft.icon}:${draft.iconUploadPath ?? ""}`}
            value={draft.icon}
            instanceId={instance.id}
            uploadPath={draft.iconUploadPath}
            onChange={(icon) => onUpdate("icon", icon)}
            onUploadPathChange={(path) => onUpdate("iconUploadPath", path)}
          />
        </div>
      </SettingsRow>

      <SettingsRow
        label="Group"
        help="Keeps related instances together."
        htmlFor="settings-group"
      >
        <Input
          id="settings-group"
          value={draft.group}
          onChange={(event) => onUpdate("group", event.target.value)}
          maxLength={50}
          placeholder="No group"
        />
      </SettingsRow>

      <SettingsRow
        label="Minecraft version"
        help="Fixed for this instance."
        htmlFor="settings-minecraft-version"
      >
        <div
          id="settings-minecraft-version"
          className="flex h-10 items-center justify-between rounded-md border border-border bg-muted px-3"
        >
          <span className="font-mono text-secondary text-foreground">
            {instance.mcVersion}
          </span>
          <span className="text-meta text-muted-foreground">Read only</span>
        </div>
      </SettingsRow>

      <SettingsRow
        label="Mod loader"
        help="Fabric or Quilt can be changed without reinstalling saves."
        wide
      >
        <LoaderPicker
          layout="inline"
          loader={draft.loader}
          loaderVersion={draft.loaderVersion}
          mcVersion={instance.mcVersion}
          versionError={errors?.loaderVersion}
          onLoaderChange={(loader) => onUpdate("loader", loader)}
          onVersionChange={(version) => onUpdate("loaderVersion", version)}
        />
      </SettingsRow>

      <SettingsRow
        label="Notes (optional)"
        help="Only you can see them. Shown on the Overview page."
        htmlFor="settings-notes"
        wide
      >
        <Textarea
          id="settings-notes"
          value={draft.notes}
          onChange={(event) => onUpdate("notes", event.target.value)}
          placeholder="What this instance is for, seed, to-do…"
          maxLength={2000}
          className="min-h-24 resize-y"
        />
      </SettingsRow>
    </div>
  );
}
