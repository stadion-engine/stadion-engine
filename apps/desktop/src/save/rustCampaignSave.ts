// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Rust postcard+zstd campaign files alongside the JSON save index.
 * Legacy Worker JSON payloads are rejected on load.
 */

import type { SaveMeta } from "@stadion-engine/kernel";
import { resolveSavesDir } from "../userData/paths";
import {
  rustEncodeSave,
  rustLoadCampaign,
  rustLoadCampaignBytes,
  rustSaveCampaign,
} from "../sim/rustSimBridge";
import type { AsyncSaveGameRepository } from "./saveRepository";

export const RUST_SAVE_ENGINE = "rust" as const;
export const RUST_SAVE_SCHEMA = 4;

/** Marker stored in the JSON sidecar so the index/list still works. */
export interface RustSaveSidecarPayload {
  engineBackend: typeof RUST_SAVE_ENGINE;
  schemaVersion: typeof RUST_SAVE_SCHEMA;
}

export function isRustSaveSidecar(payload: unknown): payload is RustSaveSidecarPayload {
  if (!payload || typeof payload !== "object") return false;
  const p = payload as Record<string, unknown>;
  return p.engineBackend === RUST_SAVE_ENGINE;
}

function safeSaveId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_") || "save";
}

export async function rustCampaignBinPath(id: string): Promise<string> {
  const { join } = await import("@tauri-apps/api/path");
  return join(await resolveSavesDir(), `${safeSaveId(id)}.bin`);
}

/** True when bytes look like postcard WorldState (STAD + schema ≥ 2), not AES .stadion v1. */
export function isRustBinarySave(bytes: Uint8Array): boolean {
  if (bytes.length < 6) return false;
  if (bytes[0] !== 0x53 || bytes[1] !== 0x54 || bytes[2] !== 0x41 || bytes[3] !== 0x44) {
    return false;
  }
  const schema = bytes[4]! | (bytes[5]! << 8);
  return schema >= 2;
}

export async function persistRustCampaign(
  repo: AsyncSaveGameRepository,
  meta: SaveMeta,
): Promise<void> {
  const binPath = await rustCampaignBinPath(meta.id);
  await rustSaveCampaign(binPath);
  await repo.save({
    meta,
    payload: {
      engineBackend: RUST_SAVE_ENGINE,
      schemaVersion: RUST_SAVE_SCHEMA,
    } satisfies RustSaveSidecarPayload,
  });
}

export async function restoreRustCampaign(
  repo: AsyncSaveGameRepository,
  id: string,
): Promise<SaveMeta> {
  const game = await repo.load<RustSaveSidecarPayload>(id);
  if (!game) {
    throw new Error("save not found");
  }
  if (!isRustSaveSidecar(game.payload)) {
    throw new Error("Legacy TypeScript saves are no longer supported");
  }
  const binPath = await rustCampaignBinPath(id);
  await rustLoadCampaign(binPath);
  return game.meta;
}

export async function deleteRustCampaign(
  repo: AsyncSaveGameRepository,
  id: string,
): Promise<boolean> {
  const deleted = await repo.delete(id);
  try {
    const { exists, remove } = await import("@tauri-apps/plugin-fs");
    const binPath = await rustCampaignBinPath(id);
    if (await exists(binPath)) {
      await remove(binPath);
    }
  } catch {
    // Best-effort bin cleanup; index entry already removed.
  }
  return deleted;
}

export async function exportRustCampaignBytes(): Promise<Uint8Array> {
  const bytes = await rustEncodeSave();
  return Uint8Array.from(bytes);
}

export async function importRustCampaignBytes(bytes: Uint8Array): Promise<void> {
  if (!isRustBinarySave(bytes)) {
    throw new Error("Legacy TypeScript saves are no longer supported");
  }
  await rustLoadCampaignBytes([...bytes]);
}

export function rustSaveDownloadName(meta: SaveMeta): string {
  const label = meta.label?.trim();
  if (label) {
    const safe = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    if (safe) return `${safe}.bin`;
  }
  return `stadion-seed-${meta.seed}.bin`;
}
