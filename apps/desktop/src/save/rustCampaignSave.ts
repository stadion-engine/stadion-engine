// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * One file per campaign: a short lobby header plus the Rust world bytes.
 * Files are read and written by Rust so the world bytes do not cross the bridge.
 */

import type { SaveMeta } from "@stadion-engine/kernel";
import { resolveSavesDir } from "../userData/paths";
import {
  rustEncodeCampaignFile,
  rustImportCampaignFile,
  rustListCampaignFiles,
  rustLoadCampaignFile,
  rustSaveCampaignFile,
} from "../sim/rustSimBridge";
import { campaignFileName, campaignFileStem, suggestCampaignFileName } from "./campaignFile";

async function savesDir(): Promise<string> {
  const { mkdir } = await import("@tauri-apps/plugin-fs");
  const dir = await resolveSavesDir();
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function listCampaignSaves(): Promise<SaveMeta[]> {
  const dir = await resolveSavesDir();
  const entries = await rustListCampaignFiles(dir);
  const metas: SaveMeta[] = [];
  for (const entry of entries) {
    try {
      const meta = JSON.parse(entry.metaJson) as SaveMeta;
      metas.push({ ...meta, id: campaignFileStem(entry.fileName) });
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
  const { join } = await import("@tauri-apps/api/path");
  await rustSaveCampaignFile(await join(await savesDir(), name), JSON.stringify(stored));
  return stored;
}

export async function restoreCampaignFile(id: string): Promise<SaveMeta> {
  const { join } = await import("@tauri-apps/api/path");
  const name = campaignFileName(id);
  const loaded = await rustLoadCampaignFile(await join(await resolveSavesDir(), name));
  const meta = JSON.parse(loaded.metaJson) as SaveMeta;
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
  return rustEncodeCampaignFile(JSON.stringify(meta));
}

export function campaignDownloadName(meta: SaveMeta): string {
  return suggestCampaignFileName(meta.label, meta.seed);
}

export async function importCampaignBytes(bytes: Uint8Array): Promise<void> {
  await rustImportCampaignFile(bytes);
}
