// SPDX-License-Identifier: AGPL-3.0-or-later
import { isTauriRuntime } from "../pack/loadPackFolder";
import {
  resolveDataPacksDir,
  resolveSavesDir,
  resolveSkinsDir,
  resolveUserDataRoot,
} from "./paths";

export interface UserDataFolderInfo {
  root: string;
  dataPacks: string;
  skins: string;
  saves: string;
}

async function ensureDir(path: string): Promise<void> {
  const { mkdir } = await import("@tauri-apps/plugin-fs");
  await mkdir(path, { recursive: true });
}

async function pathExists(path: string): Promise<boolean> {
  const { exists } = await import("@tauri-apps/plugin-fs");
  return exists(path);
}

async function writeReadme(root: string, body: string): Promise<void> {
  if (!body || body.startsWith("desktop.")) return;
  const { join } = await import("@tauri-apps/api/path");
  const { writeTextFile, readTextFile } = await import("@tauri-apps/plugin-fs");
  const readmePath = await join(root, "README.txt");
  if (await pathExists(readmePath)) {
    const existing = await readTextFile(readmePath);
    // Replace stub written before i18n was ready.
    if (!existing.startsWith("desktop.") && existing.trim().length > 0) return;
  }
  await writeTextFile(readmePath, body);
}

/**
 * Creates Documents/Stadion Engine (and subfolders) on Tauri.
 * Returns null outside Tauri.
 */
export async function ensureUserDataFolder(readmeBody: string): Promise<UserDataFolderInfo | null> {
  if (!isTauriRuntime()) return null;

  const root = await resolveUserDataRoot();
  const dataPacks = await resolveDataPacksDir();
  const skins = await resolveSkinsDir();
  const saves = await resolveSavesDir();

  await ensureDir(root);
  await ensureDir(dataPacks);
  await ensureDir(skins);
  await ensureDir(saves);
  await writeReadme(root, readmeBody);

  return {
    root,
    dataPacks,
    skins,
    saves,
  };
}
