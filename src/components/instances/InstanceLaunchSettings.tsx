// Launch and environment settings section for one Minecraft instance.

import type { UpdateInstanceSettings } from "@/components/instances/instanceSettingsDraft";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

/** Shows the environment and lifecycle command fields. */
export function InstanceLaunchSettings({
  envVars,
  preLaunchCommand,
  postExitCommand,
  onUpdate,
}: InstanceLaunchSettingsProps) {
  return (
    <div className="flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="settings-env-vars">Environment variables</Label>
          <span className="font-mono text-[11px] leading-4 text-muted-foreground">
            KEY=VALUE
          </span>
        </div>
        <Textarea
          id="settings-env-vars"
          value={envVars}
          onChange={(event) => onUpdate("envVars", event.target.value)}
          placeholder={"KEY=value\nOTHER_KEY=other_value"}
          rows={4}
          className="resize-none font-mono text-xs"
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          One definition per line. Variables will be exported to the game subprocess.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="settings-pre-launch">Pre-launch command</Label>
          <span className="text-[11px] leading-4 text-muted-foreground">Optional hook</span>
        </div>
        <Input
          id="settings-pre-launch"
          value={preLaunchCommand}
          onChange={(event) => onUpdate("preLaunchCommand", event.target.value)}
          placeholder="backup-save.bat"
          className="font-mono text-xs"
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          Runs before the game. A failed command halts the launch.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="settings-post-exit">Post-exit command</Label>
          <span className="text-[11px] leading-4 text-muted-foreground">Optional hook</span>
        </div>
        <Input
          id="settings-post-exit"
          value={postExitCommand}
          onChange={(event) => onUpdate("postExitCommand", event.target.value)}
          placeholder="cleanup.bat"
          className="font-mono text-xs"
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          Runs after the game closes. Failures are only logged.
        </p>
      </div>
    </div>
  );
}
