// SPDX-License-Identifier: AGPL-3.0-or-later
import { dataPackToFileContents, type DataPack } from "@stadion-engine/data";
import {
  isBuiltinDefaultWorldPath,
  materializeDefaultWorldPack,
  packIdFromBuiltinPath,
} from "@stadion-engine/default-world";
import { isTauriRuntime } from "../pack/loadPackFolder";
import { allocatePackFolderName, sanitizePackFolderName } from "./exportPackFolderName";
import { loadUserDataPack } from "./loadPackFromPath";
import { resolveDataPacksDir } from "./paths";

export interface ExportPackToDataPacksResult {
  ok: true;
  folderName: string;
  directory: string;
}

export interface ExportPackToDataPacksError {
  ok: false;
  message: string;
}

export type ExportPackToDataPacksOutcome = ExportPackToDataPacksResult | ExportPackToDataPacksError;

async function listExistingDataPackFolderNames(dataPacksDir: string): Promise<Set<string>> {
  const { exists, readDir } = await import("@tauri-apps/plugin-fs");
  if (!(await exists(dataPacksDir))) return new Set();
  const entries = await readDir(dataPacksDir);
  const names = new Set<string>();
  for (const entry of entries) {
    if (entry.isDirectory && entry.name) names.add(entry.name);
  }
  return names;
}

async function writePackFiles(directory: string, pack: DataPack): Promise<void> {
  const { mkdir, writeTextFile } = await import("@tauri-apps/plugin-fs");
  const { dirname, join } = await import("@tauri-apps/api/path");
  await mkdir(directory, { recursive: true });
  const files = dataPackToFileContents(pack);
  for (const [relative, contents] of Object.entries(files)) {
    const absolute = await join(directory, relative);
    const parent = await dirname(absolute);
    await mkdir(parent, { recursive: true });
    await writeTextFile(absolute, contents);
  }
}

async function resolvePackForExport(entryPath: string, seed = 1): Promise<DataPack> {
  if (isBuiltinDefaultWorldPath(entryPath)) {
    const id = packIdFromBuiltinPath(entryPath);
    if (!id) throw new Error(`Invalid builtin path: ${entryPath}`);
    return materializeDefaultWorldPack(id, seed);
  }
  return loadUserDataPack(entryPath);
}

/**
 * Exports a listed pack (builtin or user) as an editable copy under
 * Documents/Stadion Engine/Data Packs/<folder>/.
 */
export async function exportPackToDataPacks(
  entry: { id: string; path: string; manifestId?: string },
  options?: { seed?: number },
): Promise<ExportPackToDataPacksOutcome> {
  if (!isTauriRuntime()) {
    return { ok: false, message: "Export requires the desktop app (Tauri)." };
  }

  if (!isBuiltinDefaultWorldPath(entry.path)) {
    return {
      ok: false,
      message: "Only built-in game packs can be exported as templates.",
    };
  }

  try {
    const pack = await resolvePackForExport(entry.path, options?.seed ?? 1);
    const dataPacksDir = await resolveDataPacksDir();
    const { mkdir, exists } = await import("@tauri-apps/plugin-fs");
    const { join } = await import("@tauri-apps/api/path");
    await mkdir(dataPacksDir, { recursive: true });

    const existing = await listExistingDataPackFolderNames(dataPacksDir);
    const preferredId = entry.manifestId ?? pack.manifest.id ?? entry.id;
    const folderName = allocatePackFolderName(preferredId, existing);
    const directory = await join(dataPacksDir, folderName);

    if (await exists(directory)) {
      return {
        ok: false,
        message: `Folder already exists: ${sanitizePackFolderName(folderName)}`,
      };
    }

    await writePackFiles(directory, pack);
    return { ok: true, folderName, directory };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
