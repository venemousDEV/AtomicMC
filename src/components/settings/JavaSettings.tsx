// Settings → Java: the Java runtimes found on this computer (with a Detect
// button) and the default memory / extra JVM arguments every new instance
// starts with. Memory and arguments are edited as a draft and saved with the
// bar at the bottom of the page.

import { useCallback, useEffect, useState } from "react";
import { Coffee, LoaderCircle, RefreshCw } from "lucide-react";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { SettingsRow } from "@/components/instances/SettingsRow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n } from "@/i18n";
import { listJava, type JavaRuntime } from "@/lib/java";

/** Slider range and step for the memory defaults, in megabytes. */
const MEMORY_MIN_MB = 256;
const MEMORY_MAX_MB = 16384;
const MEMORY_STEP_MB = 256;

interface JavaSettingsProps {
  /** Default minimum heap for new instances, in MB. */
  memoryMin: number;
  /** Default maximum heap for new instances, in MB. */
  memoryMax: number;
  /** Default extra JVM arguments for new instances. */
  jvmArgs: string;
  /** Updates the draft config. */
  onUpdate: (patch: { memoryMin?: number; memoryMax?: number; jvmArgs?: string }) => void;
}

/** Formats a memory amount in megabytes for the value box. */
function formatMemory(megabytes: number): string {
  return `${megabytes} MB`;
}

/** Java section of the Settings page. */
export function JavaSettings({ memoryMin, memoryMax, jvmArgs, onUpdate }: JavaSettingsProps) {
  const { t } = useI18n();
  const [runtimes, setRuntimes] = useState<JavaRuntime[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);

  const showRuntimeSkeleton = useDelayedLoading(detecting && runtimes === null);

  /** Asks the backend to scan the computer for Java installations. */
  const detect = useCallback(async () => {
    setDetecting(true);
    setDetectError(null);
    try {
      setRuntimes(await listJava());
    } catch (err: unknown) {
      setDetectError(String(err));
    } finally {
      setDetecting(false);
    }
  }, []);

  // Detect once when the section first opens; the Detect button repeats it.
  useEffect(() => {
    void detect();
  }, [detect]);

  return (
    <section aria-labelledby="settings-java-title" className="flex flex-col">
      <h2 id="settings-java-title" className="text-title font-medium text-foreground">
        {t("settings.sections.java")}
      </h2>

      <div className="settings-list mt-2 flex flex-col">
        <SettingsRow
          label={t("settings.java.runtimes")}
          help={t("settings.java.runtimesDescription")}
        >
          <div className="flex w-full justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void detect()}
              disabled={detecting}
            >
              {detecting ? (
                <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
              ) : (
                <RefreshCw strokeWidth={1.75} aria-hidden />
              )}
              {detecting ? t("settings.java.detecting") : t("settings.java.detect")}
            </Button>
          </div>
        </SettingsRow>

        {/* Detected runtimes, or the loading, empty and error states. */}
        <div className="border-t border-border py-4">
          {detectError !== null ? (
            <ErrorState
              message={t("settings.java.detectFailed")}
              details={detectError}
              onRetry={() => void detect()}
              retryLabel={t("settings.java.detect")}
              className="p-4"
            />
          ) : runtimes === null ? (
            showRuntimeSkeleton ? (
              <RuntimeListSkeleton />
            ) : (
              <div aria-busy="true" className="min-h-16" />
            )
          ) : runtimes.length === 0 ? (
            <EmptyState
              title={t("settings.java.noRuntimes")}
              description="Install Java 21 or newer, then detect again."
              action={{
                label: t("settings.java.detect"),
                onClick: () => void detect(),
                variant: "secondary",
              }}
              className="rounded-lg border border-border bg-card py-8"
            />
          ) : (
            <ul
              aria-label={t("settings.java.runtimes")}
              className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card"
            >
              {runtimes.map((runtime) => (
                <li key={runtime.path} className="flex items-center gap-3 px-3 py-3">
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-primary"
                    aria-hidden
                  >
                    <Coffee className="size-4" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-medium text-foreground">
                      {runtime.vendor} — Java {runtime.version}
                    </p>
                    <p className="truncate font-mono text-meta text-muted-foreground">
                      {runtime.path}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0">
                    {runtime.source}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Default memory for new instances: minimum and maximum sliders. */}
        <SettingsRow
          label="Default memory"
          help="Used by new instances that do not set their own."
          wide
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-secondary text-muted-foreground">Minimum</span>
                <span className="rounded-md border border-border bg-card px-2 py-1 font-mono text-meta tabular-nums text-foreground">
                  {formatMemory(memoryMin)}
                </span>
              </div>
              <Slider
                aria-label="Default minimum memory"
                min={MEMORY_MIN_MB}
                max={MEMORY_MAX_MB}
                step={MEMORY_STEP_MB}
                value={[memoryMin]}
                onValueChange={([value]) => onUpdate({ memoryMin: value })}
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-secondary text-muted-foreground">Maximum</span>
                <span className="rounded-md border border-border bg-card px-2 py-1 font-mono text-meta tabular-nums text-foreground">
                  {formatMemory(memoryMax)}
                </span>
              </div>
              <Slider
                aria-label="Default maximum memory"
                min={MEMORY_MIN_MB}
                max={MEMORY_MAX_MB}
                step={MEMORY_STEP_MB}
                value={[memoryMax]}
                onValueChange={([value]) => onUpdate({ memoryMax: value })}
              />
            </div>
          </div>
        </SettingsRow>

        {/* Default extra JVM arguments. */}
        <SettingsRow
          label={t("settings.defaults.jvmArgs")}
          help="Extra options passed to Java when starting new instances."
          htmlFor="default-jvm-args"
        >
          <Input
            id="default-jvm-args"
            value={jvmArgs}
            onChange={(event) => onUpdate({ jvmArgs: event.target.value })}
            placeholder="-XX:+UseG1GC"
          />
        </SettingsRow>
      </div>
    </section>
  );
}

/** Skeleton rows for the runtime list while detection is still running. */
function RuntimeListSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card"
    >
      <span className="sr-only">Detecting Java runtimes</span>
      {Array.from({ length: 2 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 px-3 py-3" aria-hidden>
          <div className="skeleton size-8 shrink-0 rounded-md" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="skeleton h-3.5 w-40 max-w-full rounded" />
            <div className="skeleton h-2.5 w-56 max-w-full rounded" />
          </div>
          <div className="skeleton h-5 w-16 shrink-0 rounded-sm" />
        </div>
      ))}
    </div>
  );
}
