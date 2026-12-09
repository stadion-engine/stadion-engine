// SPDX-License-Identifier: AGPL-3.0-or-later
import { isTauriRuntime } from "../pack/loadPackFolder";
import { resolveDataPacksDir } from "./paths";

export interface UserDataPackEntry {
  id: string;
  path: string;
  name: string;
  teams: number | null;
  license: string | null;
}

async function readManifestMeta(
  packDir: string,
): Promise<{ name: string; teams: number | null; license: string | null } | null> {
  const { join } = await import("@tauri-apps/api/path");
  const { exists, readTextFile } = await import("@tauri-apps/plugin-fs");
  const manifestPath = await join(packDir, "manifest.json");
  if (!(await exists(manifestPath))) return null;
  try {
    const raw = JSON.parse(await readTextFile(manifestPath)) as {
      name?: unknown;
      license?: unknown;
      files?: { teams?: unknown };
    };
    const name = typeof raw.name === "string" ? raw.name : packDir;
    const license = typeof raw.license === "string" ? raw.license : null;
    let teams: number | null = null;
    if (typeof raw.files?.teams === "string") {
      const teamsPath = await join(packDir, raw.files.teams);
      if (await exists(teamsPath)) {
        const csv = await readTextFile(teamsPath);
        const lines = csv.split(/\r?\n/).filter((line) => line.trim().length > 0);
        teams = Math.max(0, lines.length - 1);
      }
    }
    return { name, teams, license };
  } catch {
    return { name: packDir, teams: null, license: null };
  }
}

/** Lists subfolders of Data Packs that contain manifest.json. */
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
    const meta = await readManifestMeta(path);
    if (!meta) continue;
    packs.push({
      id: entry.name,
      path,
      name: meta.name,
      teams: meta.teams,
      license: meta.license,
    });
  }

  packs.sort((a, b) => a.name.localeCompare(b.name));
  return packs;
}
