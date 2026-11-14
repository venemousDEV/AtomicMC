// Typed wrappers around the server-list Tauri commands (read and edit the
// instance's servers.dat). Callers should always go through this module
// instead of calling `invoke` directly.

import { invoke } from "@tauri-apps/api/core";

/** One server entry of the game's multiplayer server list. */
export interface GameServer {
  /** The name shown in the game's server list. */
  name: string;
  /** The server address ("host:port"). */
  ip: string;
  /** The server icon as base64 PNG (empty = no icon). */
  icon: string;
}

/** Reads the instance's multiplayer server list. */
export function listServers(instanceId: string): Promise<GameServer[]> {
  return invoke<GameServer[]>("list_servers", { instanceId });
}

/** Saves the edited server list back to the instance's servers.dat. */
export function saveServers(instanceId: string, servers: GameServer[]): Promise<void> {
  return invoke<void>("save_servers", { instanceId, servers });
}
