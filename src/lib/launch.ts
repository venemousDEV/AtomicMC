// Typed wrappers around the launch commands and their live events.

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/** One line of game output ("game-log" event). */
export interface GameLogEvent {
  instanceId: string;
  stream: "stdout" | "stderr";
  line: string;
}

/** One stored log line (stream + text), as kept by the UI console. */
export interface GameLogLine {
  /** Stable id so trimming old lines does not reuse React keys. */
  id: number;
  stream: "stdout" | "stderr";
  line: string;
}

/** Emitted as "game-exited" when the game process ends. */
export interface GameExitedEvent {
  instanceId: string;
  /** Exit code, or null when it was killed / unavailable. */
  code: number | null;
}

/**
 * Starts an instance. The backend installs the version first when needed;
 * progress arrives as "install-progress" events. Returns the Java process id.
 */
export function launchInstance(instanceId: string, accountId: string | null = null): Promise<number> {
  return invoke<number>("launch_instance", { instanceId, accountId });
}

/** Stops a running instance's game. "game-exited" follows. */
export function killInstance(instanceId: string): Promise<void> {
  return invoke<void>("kill_instance", { instanceId });
}

/** Ids of every instance whose game is running right now. */
export function listRunningInstances(): Promise<string[]> {
  return invoke<string[]>("list_running_instances");
}

/** Subscribes to live game output; call the result to unsubscribe. */
export function onGameLog(handler: (event: GameLogEvent) => void): Promise<UnlistenFn> {
  return listen<GameLogEvent>("game-log", (event) => handler(event.payload));
}

/** Subscribes to game exit notifications; call the result to unsubscribe. */
export function onGameExited(handler: (event: GameExitedEvent) => void): Promise<UnlistenFn> {
  return listen<GameExitedEvent>("game-exited", (event) => handler(event.payload));
}
