// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ATLAS_PACK_ID,
  builtinPathFor,
  continentalPackId,
  countryPackId,
  DEFAULT_WORLD_LICENSE,
  WORLD_PACK_ID,
} from "../constants.js";
import { CONTINENT_DEFS } from "../atlas-data.js";
import { CONTINENTAL_PACK_DEFS } from "../continental-data.js";
import { RESOLVED_COUNTRY_PACKS } from "../geo/countries.js";
import { densityForCountry } from "../geo/density-for-country.js";
import { nationalClubSlots } from "../geo/tiers.js";
import type { DefaultWorldCatalogItem } from "../types.js";
import { WORLD_LINK_ALLOCATIONS } from "../world-data.js";

let cachedCatalog: DefaultWorldCatalogItem[] | null = null;

/**
 * Lightweight catalog of every shipped default-world module (no athletes/CSV).
 *
 * Baseline is national-only: atlas → world → continental → country.
 * Region / local pyramids are not part of the default world — they arrive only
 * via custom Data Packs that overwrite or extend the DAG.
 */
export function listDefaultWorldCatalog(): DefaultWorldCatalogItem[] {
  if (cachedCatalog) return cachedCatalog;

  const items: DefaultWorldCatalogItem[] = [];

  items.push({
    id: ATLAS_PACK_ID,
    path: builtinPathFor(ATLAS_PACK_ID),
    name: "Default World Atlas",
    shortName: "Atlas",
    type: "atlas",
    scope: { code: "WORLD", territoryId: "WORLD" },
    playable: false,
    standalone: false,
    license: DEFAULT_WORLD_LICENSE,
    links: [],
    fallbackScopes: [],
    teams: null,
  });

  items.push({
    id: WORLD_PACK_ID,
    path: builtinPathFor(WORLD_PACK_ID),
    name: "Mundo",
    shortName: "Mundo",
    type: "world",
    scope: { code: "WORLD", territoryId: "WORLD" },
    playable: true,
    standalone: true,
    license: DEFAULT_WORLD_LICENSE,
    links: WORLD_LINK_ALLOCATIONS.map((a) => ({
      competitionId: "world_clubs_cup",
      targetType: "continental" as const,
      targetScope: a.continent,
      slots: a.slots,
      mode: "qualification" as const,
      source: { kind: "champion" as const, competitionId: a.continentalCompId },
      initialResolution: "exports" as const,
    })),
    fallbackScopes: WORLD_LINK_ALLOCATIONS.map((a) => a.continent),
    teams: WORLD_LINK_ALLOCATIONS.reduce((s, a) => s + a.slots, 0),
  });

  for (const cont of CONTINENTAL_PACK_DEFS) {
    const id = continentalPackId(cont.code);
    const geo = CONTINENT_DEFS.find((c) => c.code === cont.code);
    items.push({
      id,
      path: builtinPathFor(id),
      name: geo?.name ?? cont.name,
      shortName: geo?.shortName ?? cont.shortName,
      type: "continental",
      scope: {
        code: cont.code,
        continentCode: cont.code,
        territoryId: `cont_${cont.code}`,
        parentScope: "WORLD",
      },
      playable: true,
      standalone: true,
      license: DEFAULT_WORLD_LICENSE,
      links: [],
      fallbackScopes: [],
      teams: cont.totalTeams,
    });
  }

  for (const country of RESOLVED_COUNTRY_PACKS) {
    const id = countryPackId(country.code);
    const density = densityForCountry(country.code);
    items.push({
      id,
      path: builtinPathFor(id),
      name: country.name,
      shortName: country.shortName,
      type: "country",
      scope: {
        code: country.code,
        countryCode: country.code,
        continentCode: country.continent,
        territoryId: country.code,
        parentScope: country.continent,
      },
      playable: true,
      standalone: true,
      license: DEFAULT_WORLD_LICENSE,
      // Clean national baseline: no region/local links or fallbacks.
      links: [],
      fallbackScopes: [],
      teams: nationalClubSlots(density),
    });
  }

  cachedCatalog = items;
  return items;
}

/** National-only catalog paths — default World Builder selection with no custom packs. */
export function defaultWorldSelectionPaths(): string[] {
  return listDefaultWorldCatalog().map((item) => item.path);
}

export function catalogItemById(id: string): DefaultWorldCatalogItem | undefined {
  return listDefaultWorldCatalog().find((item) => item.id === id);
}

export function catalogItemByPath(path: string): DefaultWorldCatalogItem | undefined {
  return listDefaultWorldCatalog().find((item) => item.path === path);
}
