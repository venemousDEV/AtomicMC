// Crash Doctor panel shown at the top of an instance's Logs tab. It asks the
// backend to read the last run's log and crash report, explains each problem
// in plain words and offers one button for each fix it can apply.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Copy,
  History,
  LoaderCircle,
  RefreshCw,
  Stethoscope,
  TriangleAlert,
} from "lucide-react";
import { toast } from "@/components/ui/toaster";
import { cn } from "cn";

import { ErrorState } from "@/components/ErrorState";
import { Button } from "@/components/ui/button";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n } from "@/i18n";
import { diagnoseLastRun, type Finding, type Fix } from "@/lib/crashDoctor";
import { updateInstance, type Instance } from "@/lib/instances";
import { listJava } from "@/lib/java";
import { setModEnabled } from "@/lib/mods";

interface CrashDoctorPanelProps {
  /** The instance whose last run is checked. */
  instance: Instance;
  /** Called with the saved instance after a fix changes it. */
  onInstanceUpdated: (instance: Instance) => void;
  /** Opens the Browse mods page with the given project searched. */
  onOpenMods: (query: string) => void;
  /** Opens the instance's Java settings. */
  onOpenJavaSettings: () => void;
  /** Opens the instance's Time Machine tab to undo a recent change. */
  onOpenTimeMachine: () => void;
}

/** Reads the last run's logs and shows plain-English findings with fixes. */
export function CrashDoctorPanel({
  instance,
  onInstanceUpdated,
  onOpenMods,
  onOpenJavaSettings,
  onOpenTimeMachine,
}: CrashDoctorPanelProps) {
  const { t } = useI18n();
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  /** The finding whose fix is currently running. */
  const [busyFix, setBusyFix] = useState<string | null>(null);
  /** Findings whose fix was applied during this visit. */
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  /** Identifies the newest diagnosis so slower old replies are ignored. */
  const requestId = useRef(0);

  const showSkeleton = useDelayedLoading(loading);

  /** Runs the backend diagnosis for this instance. */
  const runDiagnosis = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const found = await diagnoseLastRun(instance.id);
      if (request !== requestId.current) return;
      setFindings(found);
      setResolved(new Set());
      setExpandedId(null);
    } catch (err: unknown) {
      if (request !== requestId.current) return;
      setError(String(err));
      setFindings(null);
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [instance.id]);

  useEffect(() => {
    void runDiagnosis();
    return () => {
      requestId.current += 1;
    };
  }, [runDiagnosis]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  /** Copies a short description of the clean result to the clipboard. */
  async function copyDetails() {
    try {
      await navigator.clipboard.writeText(
        t("crashDoctor.noDetails", { name: instance.name }),
      );
      setCopied(true);
    } catch {
      toast.error(t("crashDoctor.copyFailed"));
    }
  }

  /** Marks one finding's fix as applied. */
  function markResolved(id: string) {
    setResolved((current) => new Set(current).add(id));
  }

  /** Applies one finding's fix and reports the result. */
  async function applyFix(finding: Finding, fix: Fix) {
    if (busyFix !== null) return;
    setBusyFix(finding.id);
    try {
      switch (fix.kind) {
        case "raiseMemory": {
          const updated = await updateInstance({ ...instance, memoryMax: fix.toMb });
          onInstanceUpdated(updated);
          markResolved(finding.id);
          toast.success(t("crashDoctor.memoryUpdated", { mb: fix.toMb }));
          break;
        }
        case "disableMod": {
          await setModEnabled(instance.id, "mod", fix.fileName, false);
          markResolved(finding.id);
          toast.success(t("crashDoctor.modDisabled", { file: fix.fileName }));
          break;
        }
        case "installMod": {
          onOpenMods(fix.project);
          break;
        }
        case "useJava": {
          const runtimes = await listJava();
          const match = runtimes.find(
            (runtime) => runtime.majorVersion === fix.major,
          );
          if (match === undefined) {
            toast.error(t("crashDoctor.javaMissing", { major: fix.major }));
            onOpenJavaSettings();
            break;
          }
          const updated = await updateInstance({ ...instance, javaPath: match.path });
          onInstanceUpdated(updated);
          markResolved(finding.id);
          toast.success(t("crashDoctor.javaSet", { major: fix.major }));
          break;
        }
        case "openJavaSettings": {
          onOpenJavaSettings();
          break;
        }
      }
    } catch (err: unknown) {
      toast.error(t("crashDoctor.fixFailed"), { description: String(err) });
    } finally {
      setBusyFix(null);
    }
  }

  /** Button label for one fix. */
  function fixLabel(fix: Fix): string {
    switch (fix.kind) {
      case "raiseMemory":
        return t("crashDoctor.fix.raiseMemory", { mb: fix.toMb });
      case "useJava":
        return t("crashDoctor.fix.useJava", { major: fix.major });
      case "installMod":
        return t("crashDoctor.fix.installMod", { project: fix.project });
      case "disableMod":
        return t("crashDoctor.fix.disableMod", { file: fix.fileName });
      case "openJavaSettings":
        return t("crashDoctor.fix.openJavaSettings");
    }
  }

  return (
    <section
      aria-labelledby="crash-doctor-title"
      className="flex shrink-0 flex-col gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id="crash-doctor-title"
          className="flex items-center gap-2 text-body font-medium text-foreground"
        >
          <Stethoscope
            className="size-4 text-muted-foreground"
            strokeWidth={1.75}
            aria-hidden
          />
          {t("crashDoctor.title")}
        </h3>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="px-3"
            onClick={onOpenTimeMachine}
          >
            <History strokeWidth={1.75} aria-hidden />
            {t("timeMachine.undoRecentChanges")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="px-3"
            onClick={() => void runDiagnosis()}
            disabled={loading || busyFix !== null}
          >
            {loading ? (
              <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
            ) : (
              <RefreshCw strokeWidth={1.75} aria-hidden />
            )}
            {t("crashDoctor.checkAgain")}
          </Button>
        </div>
      </div>

      {showSkeleton ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">{t("crashDoctor.loading")}</span>
          <div className="skeleton h-4 w-1/3 rounded-sm" />
          <div className="skeleton h-3 w-2/3 rounded-sm" />
        </div>
      ) : error !== null ? (
        <ErrorState
          message={t("crashDoctor.error")}
          details={error}
          onRetry={() => void runDiagnosis()}
        />
      ) : findings === null ? null : findings.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-secondary text-foreground">
            <CircleCheck
              className="size-4 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden
            />
            {t("crashDoctor.none")}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="px-3"
            onClick={() => void copyDetails()}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied ? t("crashDoctor.copied") : t("crashDoctor.copyDetails")}
          </Button>
        </div>
      ) : (
        <ul className="flex max-h-64 flex-col gap-3 overflow-y-auto pr-1">
          {findings.map((finding) => {
            const fix = finding.fix;
            const expanded = expandedId === finding.id;
            const isResolved = resolved.has(finding.id);
            const SeverityIcon =
              finding.severity === "error" ? CircleAlert : TriangleAlert;
            const severityLabel =
              finding.severity === "error"
                ? t("crashDoctor.severityError")
                : t("crashDoctor.severityWarning");
            const evidenceId = `crash-evidence-${finding.id}`;

            return (
              <li
                key={finding.id}
                className="flex flex-col gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0"
              >
                <div className="flex items-start gap-2">
                  <SeverityIcon
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      finding.severity === "error" ? "text-danger" : "text-warning",
                    )}
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-body font-medium text-foreground">
                        {finding.title}
                      </p>
                      <span
                        className={cn(
                          "text-meta font-medium",
                          finding.severity === "error"
                            ? "text-danger"
                            : "text-warning",
                        )}
                      >
                        {severityLabel}
                      </span>
                    </div>
                    <p className="text-secondary text-muted-foreground">
                      {finding.explanation}
                    </p>
                  </div>
                </div>

                <div className="pl-6">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={evidenceId}
                    onClick={() => setExpandedId(expanded ? null : finding.id)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-md text-secondary text-muted-foreground transition-state hover:text-foreground"
                  >
                    <ChevronRight
                      className={cn(
                        "size-4 transition-transform duration-150",
                        expanded && "rotate-90",
                      )}
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    {t("crashDoctor.evidence")}
                  </button>
                  <div
                    id={evidenceId}
                    className="collapse-grid"
                    data-collapsed={!expanded}
                    aria-hidden={!expanded || undefined}
                    inert={!expanded || undefined}
                  >
                    <div className="collapse-inner">
                      <code className="mt-1 block rounded-md border border-border bg-muted px-3 py-2 font-mono text-meta break-words whitespace-pre-wrap text-muted-foreground">
                        {finding.evidence}
                      </code>
                    </div>
                  </div>
                </div>

                {fix !== null && (
                  <div className="flex items-center gap-2 pl-6">
                    {isResolved ? (
                      <span className="flex min-h-10 items-center gap-1.5 text-secondary text-muted-foreground">
                        <Check className="size-4" strokeWidth={1.75} aria-hidden />
                        {t("crashDoctor.applied")}
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="px-3"
                        disabled={busyFix !== null}
                        onClick={() => void applyFix(finding, fix)}
                      >
                        {busyFix === finding.id && (
                          <LoaderCircle
                            className="animate-spin"
                            strokeWidth={1.75}
                            aria-hidden
                          />
                        )}
                        {fixLabel(fix)}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
