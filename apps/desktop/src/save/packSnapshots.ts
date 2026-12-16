// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import type { SavePackSnapshot } from "@stadion-engine/football";
import type { SavePackSnapshotMeta } from "@stadion-engine/kernel";

export type PackIntegrityStatus = "unchanged" | "updated" | "removed";

export interface SavePackStatusEntry {
  snapshot: SavePackSnapshotMeta;
  status: PackIntegrityStatus;
  currentVersion?: string;
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < view.length; i += 1) {
    hex += view[i]!.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Computes a deterministic SHA-256 hex digest over all files (manifest, CSVs, JSONs, graphics)
 * of a Data Pack directory or file selection.
 */
export async function computeFileMapSha256(fileMap: ReadonlyMap<string, string>): Promise<string> {
  const keys = [...fileMap.keys()].sort((a, b) => a.localeCompare(b));
  const parts: string[] = [];
  for (const key of keys) {
    parts.push(`${key}\0${fileMap.get(key) ?? ""}\n`);
  }
  return sha256Hex(parts.join(""));
}

/** Deterministic fallback hash when only the parsed `DataPack` object is available. */
export async function computeDataPackContentHash(pack: DataPack): Promise<string> {
  return sha256Hex(JSON.stringify(pack));
}

/** Builds a serializable `SavePackSnapshot` from a loaded `DataPack` and its computed SHA-256 hash. */
export function createSavePackSnapshot(pack: DataPack, fileHash: string): SavePackSnapshot {
  return {
    id: pack.manifest.id,
    name: pack.manifest.name,
    version: pack.manifest.version ?? "1.0.0",
    type: pack.manifest.type,
    scopeCode: pack.manifest.scope.code,
    fileHash,
  };
}

/**
 * Compares snapshots persisted in a save against currently available packs on disk,
 * reporting informational `unchanged`, `updated`, or `removed` status per pack.
 */
export function compareSavePackSnapshots(
  snapshots: readonly SavePackSnapshotMeta[],
  currentByPackId: ReadonlyMap<string, { fileHash: string; version?: string }>,
): SavePackStatusEntry[] {
  return snapshots.map((snapshot) => {
    const current = currentByPackId.get(snapshot.id);
    if (!current) {
      return { snapshot, status: "removed" };
    }
    if (current.fileHash === snapshot.fileHash) {
      return {
        snapshot,
        status: "unchanged",
        ...(current.version !== undefined ? { currentVersion: current.version } : {}),
      };
    }
    return {
      snapshot,
      status: "updated",
      ...(current.version !== undefined ? { currentVersion: current.version } : {}),
    };
  });
}
