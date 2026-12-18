// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SaveMeta } from "@stadion-engine/kernel";

/** Container magic. Distinct from the world payload magic `STAD`. */
const CONTAINER_MAGIC = [0x53, 0x54, 0x44, 0x4d] as const; // STDM
const CONTAINER_VERSION = 1;
const HEADER_LENGTH = 10;

export const CAMPAIGN_FILE_EXTENSION = ".stadion";

export function suggestCampaignFileName(label: string | undefined, seed: number): string {
  const source = label?.trim() || `stadion-seed-${seed}`;
  const safe = source
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${safe || `stadion-seed-${seed}`}${CAMPAIGN_FILE_EXTENSION}`;
}

/** Keeps the name the player typed and guarantees the campaign extension. */
export function campaignFileName(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/:*?"<>|]/g, "");
  const withoutExt = cleaned.toLowerCase().endsWith(CAMPAIGN_FILE_EXTENSION)
    ? cleaned.slice(0, -CAMPAIGN_FILE_EXTENSION.length)
    : cleaned;
  const stem = withoutExt.replace(/^\.+/, "").trim();
  if (!stem) {
    throw new Error("empty save name");
  }
  return `${stem}${CAMPAIGN_FILE_EXTENSION}`;
}

export function campaignFileStem(fileName: string): string {
  const name = campaignFileName(fileName);
  return name.slice(0, -CAMPAIGN_FILE_EXTENSION.length);
}

export function isCampaignFile(bytes: Uint8Array): boolean {
  if (bytes.length < HEADER_LENGTH) return false;
  return CONTAINER_MAGIC.every((value, index) => bytes[index] === value);
}

export function encodeCampaignFile(meta: SaveMeta, worldBytes: Uint8Array): Uint8Array {
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
  const out = new Uint8Array(HEADER_LENGTH + metaBytes.length + worldBytes.length);
  out.set(CONTAINER_MAGIC, 0);
  const view = new DataView(out.buffer);
  view.setUint16(4, CONTAINER_VERSION, true);
  view.setUint32(6, metaBytes.length, true);
  out.set(metaBytes, HEADER_LENGTH);
  out.set(worldBytes, HEADER_LENGTH + metaBytes.length);
  return out;
}

export function decodeCampaignFile(bytes: Uint8Array): { meta: SaveMeta; world: Uint8Array } {
  if (!isCampaignFile(bytes)) {
    throw new Error("not a campaign file");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint16(4, true);
  if (version !== CONTAINER_VERSION) {
    throw new Error(`unsupported campaign file version ${version}`);
  }
  const metaLength = view.getUint32(6, true);
  const metaStart = HEADER_LENGTH;
  const metaEnd = metaStart + metaLength;
  if (metaLength === 0 || metaEnd > bytes.length) {
    throw new Error("campaign file header is truncated");
  }
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(metaStart, metaEnd))) as SaveMeta;
  if (!meta || typeof meta.id !== "string" || typeof meta.seed !== "number") {
    throw new Error("campaign file is missing save info");
  }
  return { meta, world: bytes.subarray(metaEnd) };
}
