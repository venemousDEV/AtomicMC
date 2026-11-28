// Java and memory settings section for one Minecraft instance.

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, LoaderCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";

import type { UpdateInstanceSettings } from "@/components/instances/instanceSettingsDraft";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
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
    <div className="flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <Label>Java runtime</Label>
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={() => void detectRuntimes(!autoJava, true)}
            disabled={detecting}
          >
            {detecting ? <LoaderCircle className="animate-spin" /> : <Search />}
            Detect
          </Button>
        </div>

        <div
          role="group"
          aria-label="Java runtime selection"
          className="inline-flex w-fit items-center rounded-md border border-control-border bg-surface-container p-0.5"
        >
          <SegmentButton
            selected={autoJava}
            onClick={() => onUpdate("autoJava", true)}
          >
            Automatic
          </SegmentButton>
          <SegmentButton
            selected={!autoJava}
            onClick={() => onUpdate("autoJava", false)}
          >
            Manual
          </SegmentButton>
        </div>

        {autoJava ? (
          <p className="text-[12px] leading-4 text-muted-foreground">
            The launcher picks a suitable Java automatically, then downloads a
            matching runtime when none is installed.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="settings-java-path">Java executable</Label>
            <Input
              id="settings-java-path"
              value={javaPath}
              onChange={(event) => onUpdate("javaPath", event.target.value)}
              placeholder="C:\Program Files\Eclipse Adoptium\bin\javaw.exe"
              className="font-mono text-xs"
              aria-invalid={errors?.javaPath !== undefined}
              aria-describedby={
                errors?.javaPath !== undefined ? "settings-java-path-error" : undefined
              }
            />
            {errors?.javaPath !== undefined && (
              <p
                id="settings-java-path-error"
                role="alert"
                className="text-[12px] leading-4 text-destructive-text"
              >
                {errors.javaPath}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Detected runtimes</Label>
        <div className="overflow-hidden rounded-md border border-border bg-surface-variant">
          {detectionError !== null ? (
            <div className="flex flex-col items-start gap-2 px-3 py-4">
              <p className="text-[12px] leading-4 text-destructive-text">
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
            <div className="flex items-center gap-2 px-3 py-4 text-[12px] text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Detecting Java runtimes…
            </div>
          ) : runtimes !== null && runtimes.length === 0 ? (
            <div className="flex flex-col items-start gap-2 px-3 py-4">
              <p className="text-[13px] font-bold text-foreground">
                No Java runtimes detected
              </p>
              <p className="text-[12px] leading-4 text-muted-foreground">
                Install Java or run Detect again.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {runtimes?.map((runtime) => {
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
                      "relative flex min-h-16 w-full items-center justify-between gap-3 px-3 py-2.5 text-left",
                      "transition-state hover:bg-surface-container",
                      selected && "bg-selected",
                    )}
                  >
                    {selected && (
                      <span
                        aria-hidden
                        className="absolute inset-y-1.5 left-0 w-[3px] rounded-[2px] bg-indicator"
                      />
                    )}
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-[13px] font-bold leading-[18px] text-foreground">
                        <span className="truncate">
                          Java {runtime.version} ({runtime.vendor})
                        </span>
                        <span className="shrink-0 rounded-full border border-border bg-surface-container px-2 py-0.5 text-[10px] leading-3 text-muted-foreground">
                          Java {runtime.majorVersion}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] leading-4 text-muted-foreground">
                        {runtime.path}
                      </span>
                      <span className="block text-[11px] leading-4 text-muted-foreground">
                        {runtime.source}
                      </span>
                    </span>
                    {selected && (
                      <Check
                        className="size-4 shrink-0 text-selected-foreground"
                        aria-hidden
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 pt-2">
        <Label>Memory allocation</Label>
        {/* The app has no total-RAM API yet, so the high-allocation warning
            is intentionally omitted until one is available. */}

        <div className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-variant p-3">
          <div className="flex items-center justify-between gap-3 text-[12px] leading-4">
            <span className="font-bold text-muted-foreground">
              Minimum memory (<code className="font-mono text-foreground">-Xms</code>)
            </span>
            <span className="font-mono font-bold tabular-nums text-foreground">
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

        <div className="flex flex-col gap-1.5 rounded-md border border-border bg-surface-variant p-3">
          <div className="flex items-center justify-between gap-3 text-[12px] leading-4">
            <span className="font-bold text-muted-foreground">
              Maximum memory (<code className="font-mono text-foreground">-Xmx</code>)
            </span>
            <span className="font-mono font-bold tabular-nums text-link">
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

        {errors?.memory !== undefined && (
          <p
            id="settings-memory-error"
            role="alert"
            className="text-[12px] leading-4 text-destructive-text"
          >
            {errors.memory}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="settings-jvm-args">JVM arguments</Label>
          <span className="text-[11px] leading-4 text-muted-foreground">Advanced</span>
        </div>
        <Textarea
          id="settings-jvm-args"
          value={jvmArgs}
          onChange={(event) => onUpdate("jvmArgs", event.target.value)}
          placeholder="-XX:+UseG1GC"
          rows={3}
          className="resize-none font-mono text-xs"
        />
        <p className="text-[11px] leading-4 text-muted-foreground">
          Space-separated flags appended to the Java invocation command.
        </p>
      </div>
    </div>
  );
}

/** One button in the Automatic/Manual segmented control. */
function SegmentButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-8 items-center gap-1.5 rounded-sm px-3 text-[12px] font-bold leading-4",
        "transition-state outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "bg-selected text-selected-foreground shadow-sm"
          : "text-muted-foreground hover:bg-surface-container-high hover:text-foreground",
      )}
    >
      {selected && <Check className="size-3.5" aria-hidden />}
      {children}
    </button>
  );
}
