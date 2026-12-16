// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import {
  ATLAS_PACK_ID,
  continentalPackId,
  isBuiltinDefaultWorldPath,
  packIdFromBuiltinPath,
  WORLD_PACK_ID,
} from "../constants.js";
import { CONTINENTAL_PACK_DEFS } from "../continental-data.js";
import { RESOLVED_COUNTRY_BY_CODE } from "../geo/countries.js";
import type { ContinentCode } from "../types.js";
import { buildAtlasPack } from "./atlas.js";
import { catalogItemById, listDefaultWorldCatalog } from "./catalog.js";
import { buildContinentalPack } from "./continental.js";
import { buildCountryPack } from "./country.js";
import { buildLocalPack, parseLocalScope } from "./local.js";
import { buildRegionPack, parseRegionScope } from "./region.js";
import { buildWorldPack } from "./world.js";

export type MaterializeProgress = (info: {
  completed: number;
  total: number;
  packId: string;
}) => void;

function materializeOne(packId: string, seed: number): DataPack {
  if (packId === ATLAS_PACK_ID) return buildAtlasPack();
  if (packId === WORLD_PACK_ID) return buildWorldPack(seed);

  for (const cont of CONTINENTAL_PACK_DEFS) {
    if (packId === continentalPackId(cont.code) || packId === cont.id) {
      return buildContinentalPack(cont.code as ContinentCode, seed);
    }
  }

  if (packId.startsWith("default-country-")) {
    const code = packId.slice("default-country-".length).toUpperCase();
    if (RESOLVED_COUNTRY_BY_CODE.has(code)) return buildCountryPack(code, seed);
  }

  if (packId.startsWith("default-region-")) {
    const rest = packId.slice("default-region-".length);
    const idx = rest.indexOf("-");
    if (idx > 0) {
      const country = rest.slice(0, idx).toUpperCase();
      const region = rest.slice(idx + 1).toUpperCase();
      return buildRegionPack(`${country}-${region}`, seed);
    }
  }

  if (packId.startsWith("default-local-")) {
    const rest = packId.slice("default-local-".length);
    const parts = rest.split("-");
    if (parts.length >= 3) {
      const country = parts[0]!.toUpperCase();
      const region = parts[1]!.toUpperCase();
      const local = parts.slice(2).join("-").toUpperCase();
      return buildLocalPack(`${country}-${region}-${local}`, seed);
    }
  }

  // Fallback: try catalog scope codes directly.
  const item = catalogItemById(packId);
  if (item) {
    if (item.type === "country") return buildCountryPack(item.scope.code, seed);
    if (item.type === "region" && parseRegionScope(item.scope.code)) {
      return buildRegionPack(item.scope.code, seed);
    }
    if (item.type === "local" && parseLocalScope(item.scope.code)) {
      return buildLocalPack(item.scope.code, seed);
    }
    if (item.type === "continental") {
      return buildContinentalPack(item.scope.code as ContinentCode, seed);
    }
  }

  throw new Error(`Unknown default-world pack id: ${packId}`);
}

/**
 * Materializes full DataPack objects for the given built-in pack ids.
 * Athletes/graphics are generated deterministically from `seed`.
 */
export function materializeDefaultWorldPacks(
  ids: readonly string[],
  seed = 1,
  onProgress?: MaterializeProgress,
): DataPack[] {
  const unique = [...new Set(ids.filter(Boolean))];
  const packs: DataPack[] = [];
  for (let i = 0; i < unique.length; i += 1) {
    const id = unique[i]!;
    onProgress?.({ completed: i, total: unique.length, packId: id });
    packs.push(materializeOne(id, seed));
  }
  onProgress?.({
    completed: unique.length,
    total: unique.length,
    packId: unique[unique.length - 1] ?? "",
  });
  return packs;
}

/** Resolve built-in paths (`builtin:default-world/<id>`) into pack ids then materialize. */
export function materializeDefaultWorldPaths(
  paths: readonly string[],
  seed = 1,
  onProgress?: MaterializeProgress,
): DataPack[] {
  const ids = paths
    .map((path) => {
      if (isBuiltinDefaultWorldPath(path)) return packIdFromBuiltinPath(path);
      // bare id also accepted
      if (path.startsWith("default-")) return path;
      return null;
    })
    .filter((id): id is string => Boolean(id));
  return materializeDefaultWorldPacks(ids, seed, onProgress);
}

export function materializeFullDefaultWorld(
  seed = 1,
  onProgress?: MaterializeProgress,
): DataPack[] {
  const ids = listDefaultWorldCatalog().map((item) => item.id);
  return materializeDefaultWorldPacks(ids, seed, onProgress);
}

export { materializeOne as materializeDefaultWorldPack };
