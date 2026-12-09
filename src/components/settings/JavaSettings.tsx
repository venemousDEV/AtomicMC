// Settings → Java: the Java runtimes found on this computer (with a Detect
// button) and the default memory / extra JVM arguments every new instance
// starts with. Memory and arguments are edited as a draft and saved with the
// bar at the bottom of the page.

import { useCallback, useEffect, useState } from "react";
import { Coffee, LoaderCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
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

/** Java section of the Settings page. */
export function JavaSettings({ memoryMin, memoryMax, jvmArgs, onUpdate }: JavaSettingsProps) {
  const { t } = useI18n();
  const [runtimes, setRuntimes] = useState<JavaRuntime[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);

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
    <section aria-labelledby="settings-java-title" className="flex flex-col gap-5">
      <div>
        <h1
          id="settings-java-title"
          className="text-[32px] font-bold leading-10 tracking-[-0.2px] text-foreground"
        >
          {t("settings.java.title")}
        </h1>
        <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
          {t("settings.java.description")}
        </p>
      </div>

      <div className="flex max-w-2xl flex-col gap-5 rounded-md border border-border bg-surface-variant p-5">
        {/* Detected Java runtimes. */}
        <div>
          <div className="mb-2.5 flex items-start justify-between gap-4">
            <div>
              <p className="text-[13px] font-bold leading-[18px] text-foreground">
                {t("settings.java.runtimes")}
              </p>
              <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                {t("settings.java.runtimesDescription")}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void detect()}
              disabled={detecting}
              className="shrink-0"
            >
              <RefreshCw className={detecting ? "animate-spin" : undefined} />
              {detecting ? t("settings.java.detecting") : t("settings.java.detect")}
            </Button>
          </div>

          {detectError !== null && (
            <p className="rounded-md border border-border bg-background px-3 py-2 text-[12px] text-destructive-text">
              {t("settings.java.detectFailed")}: {detectError}
            </p>
          )}

          {runtimes !== null && runtimes.length === 0 && (
            <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-[12px] text-muted-foreground">
              {t("settings.java.noRuntimes")}
            </p>
          )}

          {runtimes !== null && runtimes.length > 0 && (
            <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-background">
              {runtimes.map((runtime) => (
                <li key={runtime.path} className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded bg-surface-container text-accent-foreground">
                    <Coffee className="size-4" strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold leading-[18px] text-foreground">
                      {runtime.vendor} — Java {runtime.version}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] leading-4 text-muted-foreground">
                      {runtime.path}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {runtimes === null && detecting && (
            <div className="flex items-center justify-center gap-2 rounded-md border border-dashed border-border py-4 text-[12px] text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
              {t("settings.java.detecting")}
            </div>
          )}
        </div>

        <div className="h-px bg-border" />

        {/* Default memory for new instances. */}
        <div className="flex flex-col gap-2">
          <Label>{t("settings.defaults.minMemory", { value: memoryMin })}</Label>
          <Slider
            min={MEMORY_MIN_MB}
            max={MEMORY_MAX_MB}
            step={MEMORY_STEP_MB}
            value={[memoryMin]}
            onValueChange={([value]) => onUpdate({ memoryMin: value })}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label>{t("settings.defaults.maxMemory", { value: memoryMax })}</Label>
          <Slider
            min={MEMORY_MIN_MB}
            max={MEMORY_MAX_MB}
            step={MEMORY_STEP_MB}
            value={[memoryMax]}
            onValueChange={([value]) => onUpdate({ memoryMax: value })}
          />
        </div>

        <div className="h-px bg-border" />

        {/* Default extra JVM arguments. */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="default-jvm-args">{t("settings.defaults.jvmArgs")}</Label>
          <Input
            id="default-jvm-args"
            value={jvmArgs}
            onChange={(event) => onUpdate({ jvmArgs: event.target.value })}
            placeholder="-XX:+UseG1GC"
          />
        </div>
      </div>
    </section>
  );
}
