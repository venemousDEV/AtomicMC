// Typed wrappers around the Crash Doctor command and the finding shapes it
// returns. Keep these in sync with `src-tauri/src/crash_doctor/mod.rs`.

import { invoke } from "@tauri-apps/api/core";

/** How serious a finding is. */
export type Severity = "error" | "warning";

/** A one-click repair the panel can offer for a finding. */
export type Fix =
  | { kind: "raiseMemory"; toMb: number }
  | { kind: "useJava"; major: number }
  | { kind: "installMod"; project: string }
  | { kind: "disableMod"; fileName: string }
  | { kind: "openJavaSettings" };

/** One explained problem found in the last run's logs. */
export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  explanation: string;
  /** The first matching log line, trimmed to 200 characters. */
  evidence: string;
  fix: Fix | null;
}

/** Explains the last run of one instance from its log and crash report. */
export function diagnoseLastRun(instanceId: string): Promise<Finding[]> {
  return invoke<Finding[]>("diagnose_last_run", { instanceId });
}
