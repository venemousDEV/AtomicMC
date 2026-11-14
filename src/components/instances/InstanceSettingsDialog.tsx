// Instance settings dialog with tabs: General (name, icon, group, loader),
// Java (auto/manual path, Detect, memory sliders, JVM args), Launch
// (environment variables, pre-launch and post-exit commands), Mods
// (installed mods + Modrinth browsing), Worlds, Screenshots, Servers and
// Resource/Shader packs. Saving the General/Java/Launch tabs goes through
// the update_instance command; the content tabs write the game folder
// directly through their own commands.

import { useEffect, useState } from "react";
import { LoaderCircle, Search } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { updateInstance, type Instance } from "@/lib/instances";
import { listJava, type JavaRuntime } from "@/lib/java";
import { LOADERS, type Loader } from "@/lib/loaders";
import { formatPlayTime } from "@/components/instances/InstanceCard";
import { IconPicker } from "@/components/instances/IconPicker";
import { LoaderPicker } from "@/components/instances/LoaderPicker";
import { ModsPanel } from "@/components/instances/ModsPanel";
import { PacksPanel } from "@/components/instances/PacksPanel";
import { ScreenshotsPanel } from "@/components/instances/ScreenshotsPanel";
import { ServersPanel } from "@/components/instances/ServersPanel";
import { WorldsPanel } from "@/components/instances/WorldsPanel";

interface InstanceSettingsDialogProps {
  /** The instance being edited; null while the dialog is closed. */
  instance: Instance | null;
  /** Parent clears `instance` here when the dialog should close. */
  onClose: () => void;
  /** Called with the saved instance so the page can refresh its list. */
  onSaved: (instance: Instance) => void;
}

/** Slider range and step for the memory settings, in megabytes. */
const MEMORY_MIN_MB = 256;
const MEMORY_MAX_MB = 16384;
const MEMORY_STEP_MB = 256;

/** A local, editable copy of the instance while the dialog is open. */
interface Draft {
  name: string;
  icon: string;
  group: string;
  notes: string;
  loader: Loader;
  loaderVersion: string;
  autoJava: boolean;
  javaPath: string;
  memoryMin: number;
  memoryMax: number;
  jvmArgs: string;
  envVars: string;
  preLaunchCommand: string;
  postExitCommand: string;
}

/** Copies an instance into the editable draft shape. */
function toDraft(instance: Instance): Draft {
  return {
    name: instance.name,
    icon: instance.icon,
    group: instance.group ?? "",
    notes: instance.notes,
    loader: (LOADERS as readonly string[]).includes(instance.loader)
      ? (instance.loader as Loader)
      : "none",
    loaderVersion: instance.loaderVersion ?? "",
    autoJava: (instance.javaPath ?? "").trim() === "",
    javaPath: instance.javaPath ?? "",
    memoryMin: instance.memoryMin,
    memoryMax: instance.memoryMax,
    jvmArgs: instance.jvmArgs,
    envVars: instance.envVars,
    preLaunchCommand: instance.preLaunchCommand,
    postExitCommand: instance.postExitCommand,
  };
}

/** Builds the storable instance back from the draft. */
function toInstance(instance: Instance, draft: Draft): Instance {
  return {
    ...instance,
    name: draft.name.trim(),
    icon: draft.icon.trim(),
    group: draft.group.trim() === "" ? null : draft.group.trim(),
    notes: draft.notes,
    loader: draft.loader,
    loaderVersion: draft.loader === "none" ? null : draft.loaderVersion || null,
    javaPath: draft.autoJava ? null : draft.javaPath.trim() || null,
    memoryMin: draft.memoryMin,
    memoryMax: draft.memoryMax,
    jvmArgs: draft.jvmArgs.trim(),
    envVars: draft.envVars,
    preLaunchCommand: draft.preLaunchCommand.trim(),
    postExitCommand: draft.postExitCommand.trim(),
  };
}

/** The tabbed settings dialog, opened from an instance card's menu. */
export function InstanceSettingsDialog({
  instance,
  onClose,
  onSaved,
}: InstanceSettingsDialogProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);

  // Fresh draft for every instance that is opened.
  useEffect(() => {
    setDraft(instance !== null ? toDraft(instance) : null);
  }, [instance]);

  if (instance === null || draft === null) {
    return (
      <Dialog open={false} onOpenChange={() => undefined}>
        <span />
      </Dialog>
    );
  }

  /** Updates one draft field (typed via the key). */
  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => (current === null ? current : { ...current, [key]: value }));
  }

  /** Runs the Java detection and fills the manual path with the newest hit. */
  async function handleDetect() {
    setDetecting(true);
    try {
      const runtimes: JavaRuntime[] = await listJava();
      if (runtimes.length === 0) {
        toast.error("No Java found on this computer");
        return;
      }
      const best = runtimes[0];
      update("autoJava", false);
      update("javaPath", best.path);
      toast.success(`Found Java ${best.majorVersion} (${best.vendor})`, {
        description: best.path,
      });
    } catch (err: unknown) {
      toast.error("Java detection failed", { description: String(err) });
    } finally {
      setDetecting(false);
    }
  }

  async function handleSave() {
    if (instance === null || draft === null || saving) return;
    if (draft.name.trim() === "") {
      toast.error("The instance name cannot be empty");
      return;
    }
    if (draft.memoryMin > draft.memoryMax) {
      toast.error("Minimum memory cannot be larger than maximum memory");
      return;
    }
    if (draft.loader !== "none" && draft.loaderVersion === "") {
      toast.error("Choose a loader version, or switch the loader back to none");
      return;
    }
    if (!draft.autoJava && draft.javaPath.trim() === "") {
      toast.error("Enter a Java path, or switch back to automatic");
      return;
    }
    setSaving(true);
    try {
      const saved = await updateInstance(toInstance(instance, draft));
      toast.success(`Saved settings for “${saved.name}”`);
      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      toast.error("Failed to save the settings", { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      // Read-only derived state: open exactly while an instance was chosen.
      open={instance !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* `grid-cols-1` keeps the children inside the dialog box (see the
          comment in ModrinthBrowseDialog for why this is needed). */}
      <DialogContent className="grid-cols-1 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Instance settings</DialogTitle>
          <DialogDescription>Settings for “{instance.name}”.</DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="general">
          {/* `h-auto flex-wrap` lets the nine tabs wrap to two rows. */}
          <TabsList className="h-auto flex-wrap w-full">
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="worlds">Worlds</TabsTrigger>
            <TabsTrigger value="screenshots">Screenshots</TabsTrigger>
            <TabsTrigger value="servers">Servers</TabsTrigger>
            <TabsTrigger value="mods">Mods</TabsTrigger>
            <TabsTrigger value="resourcepacks">Resource packs</TabsTrigger>
            <TabsTrigger value="shaderpacks">Shader packs</TabsTrigger>
            <TabsTrigger value="java">Java</TabsTrigger>
            <TabsTrigger value="launch">Launch</TabsTrigger>
          </TabsList>

          <TabsContent value="worlds" className="pt-2">
            <WorldsPanel instance={instance} />
          </TabsContent>

          <TabsContent value="screenshots" className="pt-2">
            <ScreenshotsPanel instance={instance} />
          </TabsContent>

          <TabsContent value="servers" className="pt-2">
            <ServersPanel instance={instance} />
          </TabsContent>

          <TabsContent value="mods" className="pt-2">
            <ModsPanel instance={instance} />
          </TabsContent>

          <TabsContent value="resourcepacks" className="pt-2">
            <PacksPanel instance={instance} kind="resource" />
          </TabsContent>

          <TabsContent value="shaderpacks" className="pt-2">
            <PacksPanel instance={instance} kind="shader" />
          </TabsContent>

          <TabsContent value="general" className="flex flex-col gap-4 pt-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-name">Name</Label>
              <Input
                id="settings-name"
                value={draft.name}
                onChange={(event) => update("name", event.target.value)}
                maxLength={100}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Icon</Label>
              <IconPicker
                value={draft.icon}
                instanceId={instance.id}
                onChange={(icon) => update("icon", icon)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-group">Group (optional)</Label>
              <Input
                id="settings-group"
                value={draft.group}
                onChange={(event) => update("group", event.target.value)}
                maxLength={50}
                placeholder="Survival"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-notes">Notes (shown on the card)</Label>
              <Textarea
                id="settings-notes"
                value={draft.notes}
                onChange={(event) => update("notes", event.target.value)}
                placeholder="What this instance is for, seed, to-do…"
                maxLength={2000}
              />
            </div>
            {/* Read-only play stats; only the launcher writes them. */}
            {instance.playTime > 0 && (
              <p className="text-muted-foreground text-xs">
                Total play time: {formatPlayTime(instance.playTime)}
              </p>
            )}
            <LoaderPicker
              loader={draft.loader}
              loaderVersion={draft.loaderVersion}
              mcVersion={instance.mcVersion}
              onLoaderChange={(loader) => update("loader", loader)}
              onVersionChange={(version) => update("loaderVersion", version)}
            />
          </TabsContent>

          <TabsContent value="java" className="flex flex-col gap-4 pt-2">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={draft.autoJava ? "default" : "outline"}
                onClick={() => update("autoJava", true)}
              >
                Automatic
              </Button>
              <Button
                type="button"
                size="sm"
                variant={draft.autoJava ? "outline" : "default"}
                onClick={() => update("autoJava", false)}
              >
                Manual path
              </Button>
            </div>

            {!draft.autoJava && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="settings-java-path">Java executable</Label>
                <div className="flex gap-2">
                  <Input
                    id="settings-java-path"
                    value={draft.javaPath}
                    onChange={(event) => update("javaPath", event.target.value)}
                    placeholder="C:\Program Files\Eclipse Adoptium\bin\javaw.exe"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleDetect()}
                    disabled={detecting}
                  >
                    {detecting ? <LoaderCircle className="animate-spin" /> : <Search />}
                    Detect
                  </Button>
                </div>
              </div>
            )}
            {draft.autoJava && (
              <p className="text-muted-foreground text-xs">
                The launcher picks a suitable Java automatically — installed ones
                first, and downloads a matching runtime when none is found.
              </p>
            )}

            <div className="flex flex-col gap-2">
              <Label>
                Minimum memory: <span className="font-mono">{draft.memoryMin} MB</span>
              </Label>
              <Slider
                min={MEMORY_MIN_MB}
                max={MEMORY_MAX_MB}
                step={MEMORY_STEP_MB}
                value={[draft.memoryMin]}
                onValueChange={([value]) => update("memoryMin", value)}
              />
              <Label>
                Maximum memory: <span className="font-mono">{draft.memoryMax} MB</span>
              </Label>
              <Slider
                min={MEMORY_MIN_MB}
                max={MEMORY_MAX_MB}
                step={MEMORY_STEP_MB}
                value={[draft.memoryMax]}
                onValueChange={([value]) => update("memoryMax", value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-jvm-args">Extra JVM arguments (space-separated)</Label>
              <Input
                id="settings-jvm-args"
                value={draft.jvmArgs}
                onChange={(event) => update("jvmArgs", event.target.value)}
                placeholder="-XX:+UseG1GC"
              />
            </div>
          </TabsContent>

          <TabsContent value="launch" className="flex flex-col gap-4 pt-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-env-vars">Environment variables (one KEY=VALUE per line)</Label>
              <Textarea
                id="settings-env-vars"
                value={draft.envVars}
                onChange={(event) => update("envVars", event.target.value)}
                placeholder={"KEY=value\nOTHER_KEY=other_value"}
                className="font-mono text-xs"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-pre-launch">Pre-launch command (runs before the game)</Label>
              <Input
                id="settings-pre-launch"
                value={draft.preLaunchCommand}
                onChange={(event) => update("preLaunchCommand", event.target.value)}
                placeholder="backup-save.bat"
                className="font-mono text-xs"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="settings-post-exit">Post-exit command (runs after the game closes)</Label>
              <Input
                id="settings-post-exit"
                value={draft.postExitCommand}
                onChange={(event) => update("postExitCommand", event.target.value)}
                placeholder="cleanup.bat"
                className="font-mono text-xs"
              />
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? (
              <>
                <LoaderCircle className="animate-spin" />
                Saving…
              </>
            ) : (
              "Save"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
