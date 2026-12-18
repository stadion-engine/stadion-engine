// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * One file per campaign: a short lobby header plus the Rust world bytes.
 */

import type { SaveMeta } from "@stadion-engine/kernel";
import { resolveSavesDir } from "../userData/paths";
import { rustEncodeSave, rustLoadCampaignBytes } from "../sim/rustSimBridge";
import {
  CAMPAIGN_FILE_EXTENSION,
  campaignFileName,
  campaignFileStem,
  decodeCampaignFile,
  encodeCampaignFile,
  isCampaignFile,
  suggestCampaignFileName,
} from "./campaignFile";

/** True when bytes look like postcard WorldState (STAD + schema ≥ 2), not AES .stadion v1. */
export function isRustBinarySave(bytes: Uint8Array): boolean {
  if (bytes.length < 6) return false;
  if (bytes[0] !== 0x53 || bytes[1] !== 0x54 || bytes[2] !== 0x41 || bytes[3] !== 0x44) {
    return false;
  }
  const schema = bytes[4]! | (bytes[5]! << 8);
  return schema >= 2;
}

async function savesDir(): Promise<string> {
  const { mkdir } = await import("@tauri-apps/plugin-fs");
  const dir = await resolveSavesDir();
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function listCampaignSaves(): Promise<SaveMeta[]> {
  const { exists, readDir, readFile } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  const dir = await resolveSavesDir();
  if (!(await exists(dir))) return [];
  const entries = await readDir(dir);
  const metas: SaveMeta[] = [];
  for (const entry of entries) {
    if (!entry.name || entry.isDirectory) continue;
    if (!entry.name.toLowerCase().endsWith(CAMPAIGN_FILE_EXTENSION)) continue;
    try {
      const bytes = await readFile(await join(dir, entry.name));
      const { meta } = decodeCampaignFile(bytes);
      metas.push({ ...meta, id: campaignFileStem(entry.name) });
    } catch {
      // Skip files that are not campaign containers.
    }
  }
  return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function persistCampaignFile(meta: SaveMeta, fileName: string): Promise<SaveMeta> {
  const name = campaignFileName(fileName);
  const stored: SaveMeta = {
    ...meta,
    id: campaignFileStem(name),
    label: campaignFileStem(name),
  };
  const world = await rustEncodeSave();
  const bytes = encodeCampaignFile(stored, Uint8Array.from(world));
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  await writeFile(await join(await savesDir(), name), bytes);
  return stored;
}

export async function restoreCampaignFile(id: string): Promise<SaveMeta> {
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  const name = campaignFileName(id);
  const bytes = await readFile(await join(await resolveSavesDir(), name));
  const { meta, world } = decodeCampaignFile(bytes);
  if (!isRustBinarySave(world)) {
    throw new Error("Legacy TypeScript saves are no longer supported");
  }
  await rustLoadCampaignBytes([...world]);
  return { ...meta, id: campaignFileStem(name) };
}

export async function deleteCampaignFile(id: string): Promise<boolean> {
  const { exists, remove } = await import("@tauri-apps/plugin-fs");
  const { join } = await import("@tauri-apps/api/path");
  const path = await join(await resolveSavesDir(), campaignFileName(id));
  if (!(await exists(path))) return false;
  await remove(path);
  return true;
}

export async function exportCampaignFileBytes(meta: SaveMeta): Promise<Uint8Array> {
  const world = await rustEncodeSave();
  return encodeCampaignFile(meta, Uint8Array.from(world));
}

export function campaignDownloadName(meta: SaveMeta): string {
  return suggestCampaignFileName(meta.label, meta.seed);
}

export async function importCampaignBytes(bytes: Uint8Array): Promise<void> {
  const world = isCampaignFile(bytes) ? decodeCampaignFile(bytes).world : bytes;
  if (!isRustBinarySave(world)) {
    throw new Error("Legacy TypeScript saves are no longer supported");
  }
  await rustLoadCampaignBytes([...world]);
}
