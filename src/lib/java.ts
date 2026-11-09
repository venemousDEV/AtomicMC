// Typed wrappers around the Java detection command.

import { invoke } from "@tauri-apps/api/core";

/** One Java runtime found on the computer (mirrors Rust's `JavaRuntime`). */
export interface JavaRuntime {
  /** Full path of the `java.exe`. */
  path: string;
  /** Major version: 8, 17, 21, ... */
  majorVersion: number;
  /** Exact version reported by Java, e.g. "21.0.1". */
  version: string;
  /** Who built it, e.g. "Eclipse Adoptium". */
  vendor: string;
  /** Where it was found: "runtimes", "JAVA_HOME", "PATH", ... */
  source: string;
}

/**
 * Detects every installed Java runtime (newest major first). Can take a few
 * seconds, so callers should show a loading state.
 */
export function listJava(): Promise<JavaRuntime[]> {
  return invoke<JavaRuntime[]>("list_java");
}
