// First-run step 4: check the detected Java runtime and choose the default
// memory for new instances. Java detection and config loading each have their
// own loading, error and retry states; Continue saves the memory first.

import { useEffect, useRef, useState } from "react";
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { cn } from "cn";

import { ErrorState } from "@/components/ErrorState";
import { SetupNav } from "@/components/setup/SetupNav";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import ScrubField from "@/components/reactbits/ScrubField";
import WakeSlider from "@/components/reactbits/WakeSlider";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { getConfig, saveConfig, type LauncherConfig } from "@/lib/config";
import { listJava, type JavaRuntime } from "@/lib/java";

/** Allowed range for the game memory input, in megabytes. */
const MEMORY_MIN_MB = 512;
const MEMORY_MAX_MB = 32768;

interface SetupJavaStepProps {
  onBack: () => void;
  onNext: () => void;
}

/** "Check Java and memory" step of the first-run setup. */
export function SetupJavaStep({ onBack, onNext }: SetupJavaStepProps) {
  const [runtimes, setRuntimes] = useState<JavaRuntime[] | null>(null);
  const [javaLoading, setJavaLoading] = useState(true);
  const [javaError, setJavaError] = useState<string | null>(null);

  const [config, setConfig] = useState<LauncherConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);

  const [memoryText, setMemoryText] = useState("4096");
  const [memoryTouched, setMemoryTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const started = useRef(false);

  const showJavaSkeleton = useDelayedLoading(javaLoading && runtimes === null);
  const showConfigSkeleton = useDelayedLoading(configLoading && config === null);

  /** Scans the computer for Java installations. */
  async function detectJava() {
    setJavaLoading(true);
    setJavaError(null);
    try {
      setRuntimes(await listJava());
    } catch (err: unknown) {
      setJavaError(String(err));
    } finally {
      setJavaLoading(false);
    }
  }

  /** Loads the current defaults, keeping the existing min memory and args. */
  async function loadConfig() {
    setConfigLoading(true);
    setConfigError(null);
    try {
      const loaded = await getConfig();
      setConfig(loaded);
      setMemoryText(String(loaded.memoryMax));
    } catch (err: unknown) {
      setConfigError(String(err));
    } finally {
      setConfigLoading(false);
    }
  }

  // Detect Java and load the config once when this step opens.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void detectJava();
    void loadConfig();
  }, []);

  const memoryValue = Number(memoryText);
  const memorySafe = Number.isFinite(memoryValue) ? memoryValue : 4096;

  /** Updates the memory default from the slider or the scrub field. */
  function changeMemory(next: number) {
    setMemoryText(String(next));
    setMemoryTouched(true);
    setSaveError(null);
  }
  const memoryValid =
    memoryText.trim() !== "" &&
    Number.isInteger(memoryValue) &&
    memoryValue >= MEMORY_MIN_MB &&
    memoryValue <= MEMORY_MAX_MB;
  const memoryError = memoryTouched && !memoryValid;
  const memoryMessage = `Enter a memory size between ${MEMORY_MIN_MB} and ${MEMORY_MAX_MB} MB.`;

  /** Validates and saves the memory default before moving to Done. */
  async function handleContinue() {
    if (saving) return;
    setMemoryTouched(true);
    setSaveError(null);
    if (!memoryValid) return;
    if (config === null) return;

    setSaving(true);
    try {
      await saveConfig({
        ...config,
        memoryMax: memoryValue,
        memoryMin: Math.min(config.memoryMin, memoryValue),
      });
      onNext();
    } catch (err: unknown) {
      setSaveError(String(err));
    } finally {
      setSaving(false);
    }
  }

  const newest = runtimes !== null && runtimes.length > 0 ? runtimes[0] : null;
  const javaReady = newest !== null && newest.majorVersion >= 21;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header>
        <h1
          data-setup-heading
          tabIndex={-1}
          className="text-page-title font-medium text-foreground outline-none"
        >
          Check Java and memory
        </h1>
        <p className="mt-1 text-secondary text-muted-foreground">
          Minecraft 1.21 needs Java 21.
        </p>
      </header>

      {/* Detected Java runtime, or its loading / error / empty states. */}
      <div className="flex flex-col gap-2" aria-live="polite">
        <span className="text-body font-medium text-foreground">Java</span>
        {javaError !== null ? (
          <ErrorState
            message="Couldn't check Java on this computer. You can continue and set it up later."
            details={javaError}
            onRetry={() => void detectJava()}
            retryLabel="Check again"
            className="p-4"
          />
        ) : javaLoading && runtimes === null ? (
          showJavaSkeleton ? (
            <div
              aria-busy="true"
              className="flex min-h-12 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
            >
              <span className="sr-only">Checking Java</span>
              <div className="skeleton size-4 shrink-0 rounded-full" aria-hidden />
              <div className="skeleton h-3.5 w-36 rounded" aria-hidden />
              <div className="skeleton ml-auto h-5 w-16 shrink-0 rounded-sm" aria-hidden />
            </div>
          ) : (
            <div aria-busy="true" className="min-h-12" />
          )
        ) : newest !== null ? (
          <>
            <div className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
              <span className="flex min-w-0 items-center gap-3 text-body text-foreground">
                <CircleCheck
                  className={cn(
                    "size-4 shrink-0",
                    javaReady ? "text-primary" : "text-muted-foreground",
                  )}
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span className="truncate">
                  Java {newest.majorVersion} detected
                </span>
              </span>
              <StatusBadge
                status={javaReady ? "active" : "inactive"}
                label={javaReady ? "Ready" : "Java 21 needed"}
              />
            </div>
            {!javaReady && (
              <p className="text-meta text-muted-foreground">
                Minecraft 1.21 needs Java 21. You can install a newer Java later
                in Settings.
              </p>
            )}
          </>
        ) : (
          <>
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
              <span className="flex min-w-0 items-center gap-3 text-body text-foreground">
                <CircleAlert
                  className="size-4 shrink-0 text-muted-foreground"
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span className="truncate">No Java found</span>
              </span>
              <div className="flex items-center gap-2">
                <StatusBadge status="inactive" label="Not installed" />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void detectJava()}
                  disabled={javaLoading}
                >
                  {javaLoading ? (
                    <LoaderCircle
                      className="animate-spin"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                  ) : (
                    <RefreshCw strokeWidth={1.75} aria-hidden />
                  )}
                  Check again
                </Button>
              </div>
            </div>
            <p className="text-meta text-muted-foreground">
              You can install Java 21 later and still create instances.
            </p>
          </>
        )}
      </div>

      {/* Default game memory, loaded from the launcher config. */}
      <div className="flex flex-col gap-2">
        <span className="text-body font-medium text-foreground">
          Memory for the game (MB)
        </span>
        {configError !== null ? (
          <ErrorState
            message="Couldn't load the memory defaults. Try again in a moment."
            details={configError}
            onRetry={() => void loadConfig()}
            retryLabel="Try again"
            className="p-4"
          />
        ) : configLoading && config === null ? (
          showConfigSkeleton ? (
            <div
              aria-busy="true"
              aria-live="polite"
              className="flex min-h-10 items-center"
            >
              <span className="sr-only">Loading memory default</span>
              <div
                className="skeleton h-10 w-full max-w-52 rounded-md"
                aria-hidden
              />
            </div>
          ) : (
            <div aria-busy="true" className="min-h-10" />
          )
        ) : (
          <>
            {/* React Bits WakeSlider + ScrubField: the memory slider and its MB value. */}
            <div className="flex max-w-md flex-col gap-3">
              <WakeSlider
                value={memorySafe}
                min={MEMORY_MIN_MB}
                max={MEMORY_MAX_MB}
                step={256}
                bars={26}
                height={44}
                restHeight={10}
                fillColor="var(--primary)"
                trackColor="var(--muted)"
                showValue
                formatValue={(value) => `${(value / 1024).toFixed(1)} GB`}
                onChange={changeMemory}
                ariaLabel="Memory for the game"
              />
              <ScrubField
                label="Memory"
                suffix="MB"
                value={memorySafe}
                min={MEMORY_MIN_MB}
                max={MEMORY_MAX_MB}
                step={256}
                size="lg"
                accent="var(--primary)"
                chipColor="var(--muted)"
                onChange={changeMemory}
                onCommit={changeMemory}
              />
            </div>
            <p
              id="setup-memory-help"
              role={memoryError ? "alert" : undefined}
              className={cn(
                "flex items-start gap-1.5 text-meta",
                memoryError ? "text-danger" : "text-muted-foreground",
              )}
            >
              {memoryError && (
                <CircleAlert
                  className="mt-0.5 size-3.5 shrink-0"
                  aria-hidden
                />
              )}
              <span>
                {memoryError
                  ? memoryMessage
                  : "Most packs run well with 4 to 6 GB. Instances can override this."}
              </span>
            </p>
          </>
        )}

        {saveError !== null && (
          <p
            role="alert"
            className="rounded-md border border-border bg-card p-3 text-secondary break-words text-danger"
          >
            Couldn't save the memory default. {saveError}
          </p>
        )}
      </div>

      <SetupNav
        onBack={onBack}
        onNext={() => void handleContinue()}
        nextLabel="Continue"
        busy={saving}
        busyLabel="Saving…"
        nextDisabled={config === null || configLoading}
      />
    </div>
  );
}
