// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  validateManifest,
  type DataPack,
  type DataPackScope,
  type DataPackSlotLink,
  type DataPackType,
} from "@stadion-engine/data";
import { listDefaultWorldCatalog } from "@stadion-engine/default-world";
import { isTauriRuntime } from "../pack/loadPackFolder";
import { resolveDataPacksDir } from "./paths";

export interface UserDataPackEntry {
  id: string;
  manifestId?: string;
  path: string;
  name: string;
  shortName?: string;
  version?: string;
  type: DataPackType | null;
  scope: DataPackScope | null;
  playable: boolean;
  standalone: boolean;
  sport: string | null;
  license: string | null;
  links: DataPackSlotLink[];
  fallbackScopes: string[];
  validManifest: boolean;
  manifestError?: string;
  teams: number | null;
}

/**
 * Pure parser for lightweight discovery from `manifest.json` without scanning heavy CSVs.
 */
export function parseUserDataPackManifestEntry(
  raw: unknown,
  id: string,
  path: string,
): UserDataPackEntry {
  const checked = validateManifest(raw);
  if (checked.manifest && checked.errors.length === 0) {
    const m = checked.manifest;
    return {
      id,
      manifestId: m.id,
      path,
      name: m.name,
      ...(m.shortName !== undefined ? { shortName: m.shortName } : {}),
      ...(m.version !== undefined ? { version: m.version } : {}),
      type: m.type,
      scope: m.scope,
      playable: m.playable ?? m.type !== "atlas",
      standalone: Boolean(m.standalone),
      sport: m.sport,
      license: m.license,
      links: m.links ?? [],
      fallbackScopes: Object.keys(m.fallbackTeams ?? {}),
      validManifest: true,
      teams: null,
    };
  }

  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fallbackName = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : id;
  const fallbackLicense =
    typeof obj.license === "string" && obj.license.trim() ? obj.license.trim() : null;
  const fallbackSport = typeof obj.sport === "string" && obj.sport.trim() ? obj.sport.trim() : null;
  const firstErr = checked.errors[0];
  const manifestError = firstErr ? `${firstErr.code}: ${firstErr.message}` : "invalid_manifest";

  return {
    id,
    path,
    name: fallbackName,
    type: null,
    scope: null,
    playable: false,
    standalone: false,
    sport: fallbackSport,
    license: fallbackLicense,
    links: [],
    fallbackScopes: [],
    validManifest: false,
    manifestError,
    teams: null,
  };
}

/** Synthesizes a `UserDataPackEntry` from an already-loaded `DataPack` (e.g. manual file picker). */
export function entryFromLoadedPack(pack: DataPack, path: string): UserDataPackEntry {
  const m = pack.manifest;
  return {
    id: m.id,
    manifestId: m.id,
    path,
    name: m.name,
    ...(m.shortName !== undefined ? { shortName: m.shortName } : {}),
    ...(m.version !== undefined ? { version: m.version } : {}),
    type: m.type,
    scope: m.scope,
    playable: m.playable ?? m.type !== "atlas",
    standalone: Boolean(m.standalone),
    sport: m.sport,
    license: m.license,
    links: m.links ?? [],
    fallbackScopes: Object.keys(m.fallbackTeams ?? {}),
    validManifest: true,
    teams: pack.teams.length,
  };
}

async function readManifestMeta(
  packDir: string,
  folderName: string,
): Promise<UserDataPackEntry | null> {
  const { join } = await import("@tauri-apps/api/path");
  const { exists, readTextFile } = await import("@tauri-apps/plugin-fs");
  const manifestPath = await join(packDir, "manifest.json");
  if (!(await exists(manifestPath))) return null;
  try {
    const raw = JSON.parse(await readTextFile(manifestPath)) as unknown;
    return parseUserDataPackManifestEntry(raw, folderName, packDir);
  } catch (err) {
    return {
      id: folderName,
      path: packDir,
      name: folderName,
      type: null,
      scope: null,
      playable: false,
      standalone: false,
      sport: null,
      license: null,
      links: [],
      fallbackScopes: [],
      validManifest: false,
      manifestError: err instanceof Error ? err.message : "invalid_json",
      teams: null,
    };
  }
}

/** Built-in geographic default-world catalog (always available; not on disk). */
export function listBuiltinDefaultWorldPacks(): UserDataPackEntry[] {
  return listDefaultWorldCatalog().map((item) => ({
    id: item.id,
    manifestId: item.id,
    path: item.path,
    name: item.name,
    shortName: item.shortName,
    version: "1.0.0",
    type: item.type,
    scope: item.scope,
    playable: item.playable,
    standalone: item.standalone,
    sport: "football",
    license: item.license,
    links: item.links,
    fallbackScopes: item.fallbackScopes,
    validManifest: true,
    teams: item.teams,
  }));
}

/** Lists subfolders of Data Packs that contain `manifest.json` using lightweight manifest reads. */
export async function listUserDataPacks(): Promise<UserDataPackEntry[]> {
  if (!isTauriRuntime()) return [];

  const { join } = await import("@tauri-apps/api/path");
  const { readDir } = await import("@tauri-apps/plugin-fs");
  const dataPacks = await resolveDataPacksDir();
  const entries = await readDir(dataPacks);
  const packs: UserDataPackEntry[] = [];

  for (const entry of entries) {
    if (!entry.name || entry.name.startsWith(".") || !entry.isDirectory) continue;
    const path = await join(dataPacks, entry.name);
    const meta = await readManifestMeta(path, entry.name);
    if (!meta) continue;
    packs.push(meta);
  }

  packs.sort((a, b) => a.name.localeCompare(b.name));
  return packs;
}

/**
 * Merges built-in default-world modules with on-disk user packs.
 * User packs win on the same `(type, scope.code)` only at resolve-time;
 * both remain visible in the World Builder.
 */
export async function listAvailableWorldPacks(): Promise<UserDataPackEntry[]> {
  const builtin = listBuiltinDefaultWorldPacks();
  const disk = await listUserDataPacks();
  const byPath = new Map<string, UserDataPackEntry>();
  for (const entry of builtin) byPath.set(entry.path, entry);
  for (const entry of disk) byPath.set(entry.path, entry);
  return [...byPath.values()];
}
