// Typed wrappers around the Modrinth Tauri commands (search / project /
// versions / install / list / enable / remove). Callers should always go
// through this module instead of calling `invoke` directly.
//
// The structs keep the Modrinth field names (snake_case, e.g. `projectId` is
// `project_id`) — that is exactly the JSON the backend returns.

import { invoke } from "@tauri-apps/api/core";

/** One search result: a Modrinth project with the info the list shows. */
export interface SearchHit {
  project_id: string;
  project_type: string;
  slug: string;
  title: string;
  description: string;
  categories: string[];
  author: string | null;
  downloads: number;
  icon_url: string | null;
  versions: string[];
  date_modified: string | null;
}

/** The envelope around the search hits. */
export interface SearchResponse {
  hits: SearchHit[];
  total_hits: number;
}

/** One Modrinth project (mainly used for its `project_type`). */
export interface ModrinthProject {
  id: string;
  slug: string | null;
  project_type: string;
  title: string;
  description: string;
  icon_url: string | null;
  categories: string[];
}

/** Hashes a downloadable file carries; the backend verifies them. */
export interface VersionFileHashes {
  sha1: string | null;
  sha512: string | null;
}

/** One downloadable file of a version (a jar, a resource pack zip, ...). */
export interface VersionFile {
  url: string;
  filename: string;
  primary: boolean;
  size: number;
  hashes: VersionFileHashes;
}

/** A version's dependency (only "required" ones are installed). */
export interface ModDependency {
  project_id: string | null;
  version_id: string | null;
  dependency_type: string;
}

/** One version of a Modrinth project. */
export interface ModVersion {
  id: string;
  project_id: string;
  name: string;
  version_number: string;
  date_published: string | null;
  version_type: string | null;
  game_versions: string[];
  loaders: string[];
  files: VersionFile[];
  dependencies: ModDependency[];
}

/** One mod / resource pack / shader installed in an instance. */
export interface InstalledMod {
  /** The file's name on disk (including `.disabled` when disabled). */
  filename: string;
  /** Display name from the jar's metadata, or the file name. */
  name: string;
  version: string | null;
  /** The folder key: "mod", "resourcepack" or "shader". */
  kind: string;
  enabled: boolean;
  size: number;
}

/** The project types the browse dialog can filter by. */
export const PROJECT_TYPES = ["mod", "resourcepack", "shader"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

/** Human-readable labels for the project types. */
export function projectTypeLabel(type: string): string {
  switch (type) {
    case "mod":
      return "Mods";
    case "resourcepack":
      return "Resource packs";
    case "shader":
      return "Shaders";
    default:
      return type;
  }
}

/** A few popular categories for the filter dropdown ("any" = no filter). */
export const CATEGORIES = [
  "optimization",
  "utility",
  "adventure",
  "technology",
  "magic",
  "worldgen",
  "decoration",
  "food",
  "storage",
  "library",
] as const;

/** Formats a byte count as KB/MB for the mod list. */
export function formatModSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** Searches Modrinth projects. Every filter may be null (= no filter). */
export function searchMods(input: {
  query?: string | null;
  projectType?: string | null;
  loader?: string | null;
  gameVersion?: string | null;
  category?: string | null;
}): Promise<SearchResponse> {
  return invoke<SearchResponse>("search_mods", {
    query: input.query ?? null,
    projectType: input.projectType ?? null,
    loader: input.loader ?? null,
    gameVersion: input.gameVersion ?? null,
    category: input.category ?? null,
  });
}

/** Fetches one Modrinth project by id or slug. */
export function getProject(projectId: string): Promise<ModrinthProject> {
  return invoke<ModrinthProject>("get_project", { projectId });
}

/** Lists a project's versions, newest first; filters are optional. */
export function listProjectVersions(
  projectId: string,
  loader?: string | null,
  gameVersion?: string | null,
): Promise<ModVersion[]> {
  return invoke<ModVersion[]>("list_project_versions", {
    projectId,
    loader: loader ?? null,
    gameVersion: gameVersion ?? null,
  });
}

/**
 * Installs a Modrinth project into an instance (file + required
 * dependencies). Without a version id the newest matching version is used.
 * Resolves to the installed file names.
 */
export function installMod(
  instanceId: string,
  projectId: string,
  versionId?: string | null,
): Promise<string[]> {
  return invoke<string[]>("install_mod", {
    instanceId,
    projectId,
    versionId: versionId ?? null,
  });
}

/** Lists the mods / resource packs / shaders installed in an instance. */
export function listInstalledMods(instanceId: string): Promise<InstalledMod[]> {
  return invoke<InstalledMod[]>("list_installed_mods", { instanceId });
}

/** Enables or disables one installed file (rename to/from `.disabled`). */
export function setModEnabled(
  instanceId: string,
  kind: string,
  filename: string,
  enabled: boolean,
): Promise<void> {
  return invoke<void>("set_mod_enabled", {
    instanceId,
    kind,
    filename,
    enabled,
  });
}

/** Deletes one installed file for good. */
export function removeMod(
  instanceId: string,
  kind: string,
  filename: string,
): Promise<void> {
  return invoke<void>("remove_mod", { instanceId, kind, filename });
}
