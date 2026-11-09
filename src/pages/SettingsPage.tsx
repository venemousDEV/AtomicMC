// Settings page: the global defaults every new instance starts with
// (memory, extra JVM arguments). Per-instance settings live in the
// instance settings dialog on the Instances page.

import { useEffect, useState } from "react";
import { LoaderCircle, RotateCw, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { getConfig, saveConfig, type LauncherConfig } from "@/lib/config";

/** Slider range and step for the memory defaults, in megabytes. */
const MEMORY_MIN_MB = 256;
const MEMORY_MAX_MB = 16384;
const MEMORY_STEP_MB = 256;

/** Shows and edits the global default settings. */
export default function SettingsPage() {
  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      setConfig(await getConfig());
    } catch (err: unknown) {
      setLoadError(String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div>
        <h1 className="mb-6 text-xl font-semibold">Settings</h1>
        <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed py-24 text-muted-foreground text-sm">
          <LoaderCircle className="size-4 animate-spin" />
          Loading settings…
        </div>
      </div>
    );
  }

  if (loadError || config === null) {
    return (
      <div>
        <h1 className="mb-6 text-xl font-semibold">Settings</h1>
        <div className="rounded-lg border border-dashed p-6 text-center">
          <p className="text-destructive text-sm">Could not load the settings: {loadError}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
            <RotateCw />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  /** Updates one field of the draft config. */
  function update(patch: Partial<LauncherConfig>) {
    setConfig((current) => (current === null ? current : { ...current, ...patch }));
  }

  async function handleSave() {
    if (config === null || saving) return;
    if (config.memoryMin > config.memoryMax) {
      toast.error("Minimum memory cannot be larger than maximum memory");
      return;
    }
    setSaving(true);
    try {
      await saveConfig(config);
      toast.success("Settings saved");
    } catch (err: unknown) {
      toast.error("Could not save the settings", { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">Settings</h1>

      <section className="flex max-w-xl flex-col gap-4 rounded-lg border p-4">
        <div>
          <h2 className="text-sm font-medium">Default instance settings</h2>
          <p className="text-muted-foreground text-xs">
            New instances start with these values. Existing instances keep their
            own settings (edit them via the card menu on the Instances page).
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Label>
            Default minimum memory: <span className="font-mono">{config.memoryMin} MB</span>
          </Label>
          <Slider
            min={MEMORY_MIN_MB}
            max={MEMORY_MAX_MB}
            step={MEMORY_STEP_MB}
            value={[config.memoryMin]}
            onValueChange={([value]) => update({ memoryMin: value })}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label>
            Default maximum memory: <span className="font-mono">{config.memoryMax} MB</span>
          </Label>
          <Slider
            min={MEMORY_MIN_MB}
            max={MEMORY_MAX_MB}
            step={MEMORY_STEP_MB}
            value={[config.memoryMax]}
            onValueChange={([value]) => update({ memoryMax: value })}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="default-jvm-args">Default extra JVM arguments (space-separated)</Label>
          <Input
            id="default-jvm-args"
            value={config.jvmArgs}
            onChange={(event) => update({ jvmArgs: event.target.value })}
            placeholder="-XX:+UseG1GC"
          />
        </div>

        <div>
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? (
              <>
                <LoaderCircle className="animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <Save />
                Save settings
              </>
            )}
          </Button>
        </div>
      </section>
    </div>
  );
}
