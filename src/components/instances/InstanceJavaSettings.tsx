// Java and memory settings rows for one Minecraft instance.

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, LoaderCircle, Search } from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { SettingsRow } from "@/components/instances/SettingsRow";
import type { UpdateInstanceSettings } from "@/components/instances/instanceSettingsDraft";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { listJava, type JavaRuntime } from "@/lib/java";

/** Slider range and step for the memory settings, in megabytes. */
const MEMORY_MIN_MB = 256;
const MEMORY_MAX_MB = 16384;
const MEMORY_STEP_MB = 256;

interface InstanceJavaSettingsProps {
  /** Whether this section is currently visible. */
  active: boolean;
  /** Whether the launcher chooses Java automatically. */
  autoJava: boolean;
  /** Manual path to java.exe. */
  javaPath: string;
  /** Minimum heap size in megabytes. */
  memoryMin: number;
  /** Maximum heap size in megabytes. */
  memoryMax: number;
  /** Extra JVM arguments. */
  jvmArgs: string;
  /** Validation messages for the fields that need attention. */
  errors?: {
    javaPath?: string;
    memory?: string;
  };
  /** Updates one editable value. */
  onUpdate: UpdateInstanceSettings;
}

/** Formats a memory value for the slider readouts. */
function formatMemory(megabytes: number): string {
  const gigabytes = (megabytes / 1024).toFixed(1);
  return `${megabytes.toLocaleString("en-US")} MB (${gigabytes} GB)`;
}

/** Shows Java runtime selection, memory sliders and JVM arguments. */
export function InstanceJavaSettings({
  active,
  autoJava,
  javaPath,
  memoryMin,
  memoryMax,
  jvmArgs,
  errors,
  onUpdate,
}: InstanceJavaSettingsProps) {
  const [runtimes, setRuntimes] = useState<JavaRuntime[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectionError, setDetectionError] = useState<string | null>(null);
  const initialDetectionStarted = useRef(false);

  /** Detects Java runtimes and optionally selects the newest one. */
  const detectRuntimes = useCallback(
    async (selectNewest: boolean, announce: boolean) => {
      if (detecting) return;
      setDetecting(true);
      setDetectionError(null);
      try {
        const found = await listJava();
        setRuntimes(found);
        if (selectNewest && found.length > 0) {
          const newest = found[0];
          onUpdate("autoJava", false);
          onUpdate("javaPath", newest.path);
          toast.success(`Found Java ${newest.majorVersion} (${newest.vendor})`, {
            description: newest.path,
          });
        } else if (announce && found.length > 0) {
          toast.success(
            `Found ${found.length} Java runtime${found.length === 1 ? "" : "s"}`,
          );
        } else if (announce && found.length === 0) {
          toast.error("No Java found on this computer");
        }
      } catch (err: unknown) {
        const message = String(err);
        setDetectionError(message);
        if (announce) toast.error("Java detection failed", { description: message });
      } finally {
        setDetecting(false);
      }
    },
    [detecting, onUpdate],
  );

  // Fill the list when the Java section is opened. The ref keeps React's
  // development-mode double effect from scanning the computer twice.
  useEffect(() => {
    if (!active || initialDetectionStarted.current) return;
    initialDetectionStarted.current = true;
    void detectRuntimes(false, false);
  }, [active, detectRuntimes]);

  return (
    <div className="flex flex-col border-t border-border pt-4">
      <SettingsRow
        label="Maximum memory"
        help="Used by the game. 4096 MB works for most packs."
        wide
        error={errors?.memory}
        errorId="settings-memory-error"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-secondary text-muted-foreground">
                Maximum memory{" "}
                <code className="font-mono text-foreground">-Xmx</code>
              </span>
              <span className="font-mono text-meta font-medium tabular-nums text-foreground">
                {formatMemory(memoryMax)}
              </span>
            </div>
            <Slider
              id="settings-memory-max"
              aria-label="Maximum memory"
              aria-invalid={errors?.memory !== undefined}
              aria-describedby={
                errors?.memory !== undefined ? "settings-memory-error" : undefined
              }
              min={MEMORY_MIN_MB}
              max={MEMORY_MAX_MB}
              step={MEMORY_STEP_MB}
              value={[memoryMax]}
              onValueChange={([value]) => onUpdate("memoryMax", value)}
            />
          </div>

          <div className="flex flex-col gap-2 rounded-md border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-secondary text-muted-foreground">
                Minimum memory{" "}
                <code className="font-mono text-foreground">-Xms</code>
              </span>
              <span className="font-mono text-meta font-medium tabular-nums text-foreground">
                {formatMemory(memoryMin)}
              </span>
            </div>
            <Slider
              id="settings-memory-min"
              aria-label="Minimum memory"
              aria-invalid={errors?.memory !== undefined}
              aria-describedby={
                errors?.memory !== undefined ? "settings-memory-error" : undefined
              }
              min={MEMORY_MIN_MB}
              max={MEMORY_MAX_MB}
              step={MEMORY_STEP_MB}
              value={[memoryMin]}
              onValueChange={([value]) => onUpdate("memoryMin", value)}
            />
          </div>
        </div>
      </SettingsRow>

      <SettingsRow
        label="Use a different Java"
        help="Overrides the Java chosen in Settings."
        htmlFor="settings-java-manual"
      >
        <Switch
          id="settings-java-manual"
          checked={!autoJava}
          onCheckedChange={(checked) => onUpdate("autoJava", !checked)}
          aria-label="Use a different Java"
        />
      </SettingsRow>

      {!autoJava && (
        <SettingsRow
          label="Java executable"
          help="Path to the javaw.exe to launch this instance with."
          htmlFor="settings-java-path"
          error={errors?.javaPath}
          errorId="settings-java-path-error"
          wide
        >
          <Input
            id="settings-java-path"
            value={javaPath}
            onChange={(event) => onUpdate("javaPath", event.target.value)}
            placeholder="C:\Program Files\Eclipse Adoptium\bin\javaw.exe"
            className="font-mono text-meta"
            aria-invalid={errors?.javaPath !== undefined}
            aria-describedby={
              errors?.javaPath !== undefined ? "settings-java-path-error" : undefined
            }
          />
        </SettingsRow>
      )}

      <SettingsRow
        label="Java runtimes"
        help="Runtimes detected on this computer."
        wide
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-meta text-muted-foreground">
              {autoJava
                ? "Automatic picks a matching runtime at launch."
                : "Pick a runtime or enter a path above."}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void detectRuntimes(!autoJava, true)}
              disabled={detecting}
            >
              {detecting ? (
                <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
              ) : (
                <Search strokeWidth={1.75} aria-hidden />
              )}
              Detect
            </Button>
          </div>

          <div className="overflow-hidden rounded-md border border-border bg-card">
            {detectionError !== null ? (
              <div className="flex flex-col items-start gap-2 px-3 py-4">
                <p className="text-secondary text-danger">
                  Could not detect Java runtimes. Run Detect to try again.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void detectRuntimes(false, true)}
                >
                  Retry
                </Button>
              </div>
            ) : runtimes === null ? (
              <div className="flex items-center gap-2 px-3 py-4 text-secondary text-muted-foreground">
                <LoaderCircle
                  className="size-4 animate-spin"
                  strokeWidth={1.75}
                  aria-hidden
                />
                Detecting Java runtimes…
              </div>
            ) : runtimes.length === 0 ? (
              <div className="flex flex-col items-start gap-1 px-3 py-4">
                <p className="text-secondary font-medium text-foreground">
                  No Java runtimes detected
                </p>
                <p className="text-meta text-muted-foreground">
                  Install Java or run Detect again.
                </p>
              </div>
            ) : (
              <div className="flex flex-col">
                {runtimes.map((runtime) => {
                  const selected = !autoJava && javaPath.trim() === runtime.path;
                  return (
                    <button
                      key={runtime.path}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        onUpdate("autoJava", false);
                        onUpdate("javaPath", runtime.path);
                      }}
                      className={cn(
                        "relative flex min-h-14 w-full items-center justify-between gap-3 border-t border-border px-3 py-2.5 text-left first:border-t-0",
                        "transition-state outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                        selected && "bg-muted",
                      )}
                    >
                      {selected && (
                        <span
                          aria-hidden
                          className="absolute inset-y-1.5 left-0 w-1 rounded-sm bg-primary"
                        />
                      )}
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 text-secondary font-medium text-foreground">
                          <span className="truncate">
                            Java {runtime.version} ({runtime.vendor})
                          </span>
                          <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-meta font-normal text-muted-foreground">
                            Java {runtime.majorVersion}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-meta text-muted-foreground">
                          {runtime.path}
                        </span>
                        <span className="block text-meta text-muted-foreground">
                          {runtime.source}
                        </span>
                      </span>
                      {selected && (
                        <Check className="size-4 shrink-0 text-primary" aria-hidden />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </SettingsRow>

      <SettingsRow
        label="JVM arguments"
        help="Space-separated flags appended to the Java command."
        htmlFor="settings-jvm-args"
        wide
      >
        <Textarea
          id="settings-jvm-args"
          value={jvmArgs}
          onChange={(event) => onUpdate("jvmArgs", event.target.value)}
          placeholder="-XX:+UseG1GC"
          rows={3}
          className="resize-none font-mono text-meta"
        />
      </SettingsRow>
    </div>
  );
}
