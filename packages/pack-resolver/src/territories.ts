// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackCountry,
  DataPackRegion,
  DataPackTerritory,
  DataPackType,
} from "@stadion-engine/data";

export interface MergedGeography {
  countries: DataPackCountry[];
  regions: DataPackRegion[];
  territories: DataPackTerritory[];
}

function territoryKindForPackType(type: DataPackType): DataPackTerritory["kind"] {
  switch (type) {
    case "world":
      return "world";
    case "continental":
      return "continent";
    case "region":
      return "region";
    case "local":
      return "local";
    case "country":
    default:
      return "country";
  }
}

/**
 * When playable modules omit `countries`/`territories` (common for country packs
 * without an atlas), derive placeable geography from each pack's manifest so the
 * club picker can show "Afeganistão" instead of bare "AFG".
 */
function synthesizeTerritoryFromPack(pack: DataPack): DataPackTerritory | null {
  const scope = pack.manifest.scope;
  const id = scope?.territoryId ?? scope?.code ?? pack.manifest.code;
  if (!id) return null;

  let parentId: string | undefined;
  if (pack.manifest.type === "world") {
    parentId = undefined;
  } else if (pack.manifest.type === "continental") {
    // Default-world continents use cont_* ids under WORLD. Fictional atlases may
    // use bare continent codes without a FIFA/world umbrella — don't invent one.
    if (scope?.parentScope && scope.parentScope !== id) {
      parentId = scope.parentScope;
    } else if (id.startsWith("cont_")) {
      parentId = "WORLD";
    }
  } else if (pack.manifest.type === "country" && scope?.continentCode) {
    parentId = `cont_${scope.continentCode}`;
  } else if (scope?.parentScope && scope.parentScope !== id) {
    parentId = scope.parentScope;
  } else if (scope?.countryCode && scope.countryCode !== id) {
    parentId = scope.countryCode;
  }

  return {
    id,
    kind: territoryKindForPackType(pack.manifest.type),
    name: pack.manifest.name,
    ...(pack.manifest.shortName !== undefined ? { shortName: pack.manifest.shortName } : {}),
    code: pack.manifest.code ?? scope?.code ?? id,
    ...(parentId !== undefined ? { parentId } : {}),
  };
}

/**
 * Prefer a human label: never surface the ISO/scope/UF code as the primary name
 * when a real place `name` is available (e.g. shortName "RS" + code "BRA-RS").
 */
export function territoryDisplayName(territory: {
  name: string;
  shortName?: string;
  code?: string;
}): string {
  const name = territory.name.trim();
  const short = territory.shortName?.trim();
  if (!short) return name;

  const code = territory.code?.trim().toUpperCase();
  const shortUpper = short.toUpperCase();

  if (code && shortUpper === code) return name;
  if (code && (code.endsWith(`-${shortUpper}`) || code.startsWith(`${shortUpper}-`))) {
    return name;
  }
  if (/^[A-Z0-9]{1,4}$/i.test(short) && name.length > short.length) return name;

  return short;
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

  // Playable packs without embedded geography (e.g. default-world countries when
  // atlas is optional / deselected) still need readable territory nodes.
  for (const pack of playablePacks) {
    const synthesized = synthesizeTerritoryFromPack(pack);
    if (!synthesized) continue;

    // FIFA umbrella: continents hang under WORLD even when the atlas pack is absent.
    if (
      synthesized.parentId === "WORLD" &&
      !territoryById.has("WORLD") &&
      pack.manifest.type === "continental"
    ) {
      const worldPack = playablePacks.find((p) => p.manifest.type === "world");
      territoryById.set("WORLD", {
        id: "WORLD",
        kind: "world",
        name: worldPack?.manifest.name ?? "World",
        ...(worldPack?.manifest.shortName !== undefined
          ? { shortName: worldPack.manifest.shortName }
          : { shortName: "World" }),
        code: "WORLD",
      });
    }

    // Ensure the parent country exists so regions/locals nest under it instead of
    // floating as sibling roots next to countries.
    const countryCode = pack.manifest.scope?.countryCode;
    if (
      countryCode &&
      synthesized.id !== countryCode &&
      (pack.manifest.type === "region" || pack.manifest.type === "local") &&
      !territoryById.has(countryCode)
    ) {
      const countryPack = playablePacks.find(
        (p) =>
          p.manifest.type === "country" &&
          (p.manifest.scope?.code === countryCode ||
            p.manifest.scope?.territoryId === countryCode ||
            p.manifest.code === countryCode),
      );
      const atlasCountry = countryById.get(countryCode);
      territoryById.set(countryCode, {
        id: countryCode,
        kind: "country",
        name: countryPack?.manifest.name ?? atlasCountry?.name ?? countryCode,
        ...(countryPack?.manifest.shortName !== undefined
          ? { shortName: countryPack.manifest.shortName }
          : atlasCountry?.shortName !== undefined
            ? { shortName: atlasCountry.shortName }
            : {}),
        code: countryPack?.manifest.code ?? atlasCountry?.code ?? countryCode,
        ...(countryPack?.manifest.scope?.continentCode
          ? { parentId: `cont_${countryPack.manifest.scope.continentCode}` }
          : {}),
      });
      if (!countryById.has(countryCode)) {
        countryById.set(countryCode, {
          id: countryCode,
          name: countryPack?.manifest.name ?? atlasCountry?.name ?? countryCode,
          code: countryCode,
        });
      }
    }

    const existing = territoryById.get(synthesized.id);
    if (!existing) {
      territoryById.set(synthesized.id, synthesized);
    } else if (
      existing.name === existing.code &&
      synthesized.name &&
      synthesized.name !== synthesized.code
    ) {
      // Upgrade a bare-code stub with the pack's human-readable name.
      territoryById.set(synthesized.id, {
        ...existing,
        name: synthesized.name,
        ...(synthesized.shortName !== undefined ? { shortName: synthesized.shortName } : {}),
        ...(synthesized.parentId !== undefined && !existing.parentId
          ? { parentId: synthesized.parentId }
          : {}),
      });
    } else if (synthesized.parentId && !existing.parentId) {
      territoryById.set(synthesized.id, { ...existing, parentId: synthesized.parentId });
    }

    if (
      (pack.manifest.type === "country" || synthesized.kind === "country") &&
      !countryById.has(synthesized.id)
    ) {
      countryById.set(synthesized.id, {
        id: synthesized.id,
        name: synthesized.name,
        ...(synthesized.shortName !== undefined ? { shortName: synthesized.shortName } : {}),
        code: synthesized.code ?? synthesized.id,
      });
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
