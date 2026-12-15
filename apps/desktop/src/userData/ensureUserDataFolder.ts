// SPDX-License-Identifier: AGPL-3.0-or-later
import { isTauriRuntime } from "../pack/loadPackFolder";
import {
  resolveDataPacksDir,
  resolveSavesDir,
  resolveSkinsDir,
  resolveTemplatePackDir,
  resolveUserDataRoot,
  TEMPLATE_BINARY_EXT,
  TEMPLATE_PACK_ID,
  TEMPLATE_RELATIVE_FILES,
} from "./paths";

export interface UserDataFolderInfo {
  root: string;
  dataPacks: string;
  skins: string;
  saves: string;
  templatePack: string;
  seededTemplate: boolean;
}

async function ensureDir(path: string): Promise<void> {
  const { mkdir } = await import("@tauri-apps/plugin-fs");
  await mkdir(path, { recursive: true });
}

async function pathExists(path: string): Promise<boolean> {
  const { exists } = await import("@tauri-apps/plugin-fs");
  return exists(path);
}

function templateAssetUrl(relative: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const root = typeof window !== "undefined" ? window.location.origin + base : "http://localhost/";
  return new URL(`datapack-template/${relative}`, root).href;
}

async function writeTemplateFile(destRoot: string, relative: string): Promise<void> {
  const { join, dirname } = await import("@tauri-apps/api/path");
  const { mkdir, writeFile, writeTextFile } = await import("@tauri-apps/plugin-fs");

  const response = await fetch(templateAssetUrl(relative));
  if (!response.ok) {
    throw new Error(`Failed to read template asset ${relative} (${response.status})`);
  }

  const absolute = await join(destRoot, relative);
  const parent = await dirname(absolute);
  await mkdir(parent, { recursive: true });

  if (TEMPLATE_BINARY_EXT.test(relative)) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    await writeFile(absolute, buffer);
    return;
  }

  await writeTextFile(absolute, await response.text());
}

async function templateIsComplete(templateDir: string): Promise<boolean> {
  const { join } = await import("@tauri-apps/api/path");
  for (const relative of TEMPLATE_RELATIVE_FILES) {
    if (!(await pathExists(await join(templateDir, relative)))) {
      return false;
    }
  }
  return true;
}

/** Seeds missing template files; returns true if any file was written. */
async function seedTemplatePack(templateDir: string): Promise<boolean> {
  if (await templateIsComplete(templateDir)) {
    return false;
  }

  await ensureDir(templateDir);
  let wrote = false;
  const { join } = await import("@tauri-apps/api/path");
  for (const relative of TEMPLATE_RELATIVE_FILES) {
    const absolute = await join(templateDir, relative);
    if (await pathExists(absolute)) continue;
    await writeTemplateFile(templateDir, relative);
    wrote = true;
  }
  return wrote;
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
 * Seeds sample-fictional once; never overwrites existing template files.
 * Returns null outside Tauri.
 */
export async function ensureUserDataFolder(readmeBody: string): Promise<UserDataFolderInfo | null> {
  if (!isTauriRuntime()) return null;

  const root = await resolveUserDataRoot();
  const dataPacks = await resolveDataPacksDir();
  const skins = await resolveSkinsDir();
  const saves = await resolveSavesDir();
  const templatePack = await resolveTemplatePackDir();

  await ensureDir(root);
  await ensureDir(dataPacks);
  await ensureDir(skins);
  await ensureDir(saves);
  await writeReadme(root, readmeBody);

  const seededTemplate = await seedTemplatePack(templatePack);

  return {
    root,
    dataPacks,
    skins,
    saves,
    templatePack,
    seededTemplate,
  };
}

export { TEMPLATE_PACK_ID };
