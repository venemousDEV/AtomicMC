// Launch and environment settings rows for one Minecraft instance.

import { SettingsRow } from "@/components/instances/SettingsRow";
import type { UpdateInstanceSettings } from "@/components/instances/instanceSettingsDraft";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface InstanceLaunchSettingsProps {
  /** Environment variables, one KEY=VALUE pair per line. */
  envVars: string;
  /** Command run before the game starts. */
  preLaunchCommand: string;
  /** Command run after the game exits. */
  postExitCommand: string;
  /** Updates one editable value. */
  onUpdate: UpdateInstanceSettings;
}

/** Shows the environment and lifecycle command rows. */
export function InstanceLaunchSettings({
  envVars,
  preLaunchCommand,
  postExitCommand,
  onUpdate,
}: InstanceLaunchSettingsProps) {
  return (
    <div className="flex flex-col border-t border-border pt-4">
      <SettingsRow
        label="Environment variables"
        help="One KEY=VALUE pair per line, passed to the game process."
        htmlFor="settings-env-vars"
        wide
      >
        <Textarea
          id="settings-env-vars"
          value={envVars}
          onChange={(event) => onUpdate("envVars", event.target.value)}
          placeholder={"KEY=value\nOTHER_KEY=other_value"}
          rows={4}
          className="resize-none font-mono text-meta"
        />
      </SettingsRow>

      <SettingsRow
        label="Pre-launch command"
        help="Runs before the game. A failed command halts the launch."
        htmlFor="settings-pre-launch"
        wide
      >
        <Input
          id="settings-pre-launch"
          value={preLaunchCommand}
          onChange={(event) => onUpdate("preLaunchCommand", event.target.value)}
          placeholder="backup-save.bat"
          className="font-mono text-meta"
        />
      </SettingsRow>

      <SettingsRow
        label="Post-exit command"
        help="Runs after the game closes. Failures are only logged."
        htmlFor="settings-post-exit"
        wide
      >
        <Input
          id="settings-post-exit"
          value={postExitCommand}
          onChange={(event) => onUpdate("postExitCommand", event.target.value)}
          placeholder="cleanup.bat"
          className="font-mono text-meta"
        />
      </SettingsRow>
    </div>
  );
}
