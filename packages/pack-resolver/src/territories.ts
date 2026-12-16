// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackCountry,
  DataPackRegion,
  DataPackTerritory,
} from "@stadion-engine/data";

export interface MergedGeography {
  countries: DataPackCountry[];
  regions: DataPackRegion[];
  territories: DataPackTerritory[];
}

/**
 * Pass 0: merges geography catalogs across `atlas` modules first and then
 * playable modules in deterministic order (`manifest.id`), synthesizing unified
 * `DataPackTerritory` entries for any standalone `countries` or `regions`.
 */
export function mergeGeography(packs: readonly DataPack[]): MergedGeography {
  const atlasPacks = packs
    .filter((p) => p.manifest.type === "atlas" || p.manifest.playable === false)
    .sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  const playablePacks = packs
    .filter((p) => p.manifest.type !== "atlas" && p.manifest.playable !== false)
    .sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));

  const countryById = new Map<string, DataPackCountry>();
  const regionById = new Map<string, DataPackRegion>();
  const territoryById = new Map<string, DataPackTerritory>();

  for (const pack of [...atlasPacks, ...playablePacks]) {
    for (const c of pack.countries ?? []) {
      countryById.set(c.id, c);
    }
    for (const r of pack.regions ?? []) {
      regionById.set(r.id, r);
    }
    for (const t of pack.territories ?? []) {
      territoryById.set(t.id, t);
    }
  }

  for (const c of countryById.values()) {
    if (!territoryById.has(c.id)) {
      territoryById.set(c.id, {
        id: c.id,
        kind: "country",
        name: c.name,
        ...(c.shortName !== undefined ? { shortName: c.shortName } : {}),
        ...(c.fullName !== undefined ? { fullName: c.fullName } : {}),
        code: c.code,
        ...(c.flag !== undefined ? { flag: c.flag } : {}),
      });
    }
  }

  for (const r of regionById.values()) {
    if (!territoryById.has(r.id)) {
      territoryById.set(r.id, {
        id: r.id,
        parentId: r.countryId,
        kind: "region",
        name: r.name,
        ...(r.shortName !== undefined ? { shortName: r.shortName } : {}),
        code: r.code,
        ...(r.flag !== undefined ? { flag: r.flag } : {}),
      });
    }
  }

  return {
    countries: [...countryById.values()],
    regions: [...regionById.values()],
    territories: [...territoryById.values()],
  };
}
