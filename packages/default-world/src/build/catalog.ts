// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ATLAS_PACK_ID,
  builtinPathFor,
  continentalPackId,
  countryPackId,
  DEFAULT_WORLD_LICENSE,
  localPackId,
  regionPackId,
  WORLD_PACK_ID,
} from "../constants.js";
import { CONTINENT_DEFS } from "../atlas-data.js";
import { CONTINENTAL_PACK_DEFS } from "../continental-data.js";
import { isBraRsRegion } from "../geo/bra-rs-functional.js";
import { RESOLVED_COUNTRY_PACKS, tierForCountry } from "../geo/countries.js";
import { admin1ForCountry } from "../geo/admin1.js";
import { placesForRegion } from "../geo/places.js";
import { TIER_DENSITY } from "../geo/tiers.js";
import type { DefaultWorldCatalogItem } from "../types.js";
import { countryRegionLinks } from "./country.js";
import { regionLocalLinks } from "./region.js";
import { WORLD_LINK_ALLOCATIONS } from "../world-data.js";

let cachedCatalog: DefaultWorldCatalogItem[] | null = null;

/** Lightweight catalog of every default-world module (no athletes/CSV). */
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
    const tier = tierForCountry(country.code);
    const density = TIER_DENSITY[tier];
    const links = countryRegionLinks(country.code);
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
      links,
      fallbackScopes: links.map((l) => l.targetScope),
      teams: density.countryDiv1 + (density.countryDiv2 ?? 0),
    });

    const regions = admin1ForCountry(country.code, tier, density.regions);
    for (const region of regions) {
      const scope = `${country.code}-${region.code}`;
      const rid = regionPackId(country.code, region.code);
      const rsEmbedded = isBraRsRegion(country.code, region.code);
      // RS embeds its 9 RFs inside the state pack — no child local modules / link fallbacks.
      const regionLinks = rsEmbedded ? [] : regionLocalLinks(country.code, region);
      items.push({
        id: rid,
        path: builtinPathFor(rid),
        name: region.name,
        shortName: region.shortName,
        type: "region",
        scope: {
          code: scope,
          parentScope: country.code,
          countryCode: country.code,
          regionCode: scope,
          continentCode: country.continent,
          territoryId: scope,
        },
        playable: true,
        standalone: true,
        license: DEFAULT_WORLD_LICENSE,
        links: regionLinks,
        fallbackScopes: regionLinks.map((l) => l.targetScope),
        teams: density.regionDiv1 + (density.regionDiv2 ?? 0),
      });

      if (rsEmbedded) continue;

      const places = placesForRegion(
        region,
        country.culture,
        density.localsPerRegion,
        country.code,
      );
      for (const place of places) {
        const localScope = `${scope}-${place.code}`;
        const lid = localPackId(country.code, region.code, place.code);
        items.push({
          id: lid,
          path: builtinPathFor(lid),
          name: `${place.name} (${region.shortName})`,
          shortName: place.shortName,
          type: "local",
          scope: {
            code: localScope,
            parentScope: scope,
            countryCode: country.code,
            regionCode: scope,
            continentCode: country.continent,
            territoryId: localScope,
          },
          playable: true,
          standalone: true,
          license: DEFAULT_WORLD_LICENSE,
          links: [],
          fallbackScopes: [],
          teams: density.localDiv1,
        });
      }
    }
  }

  cachedCatalog = items;
  return items;
}

/** All catalog paths — used as the default World Builder selection. */
export function defaultWorldSelectionPaths(): string[] {
  return listDefaultWorldCatalog().map((item) => item.path);
}

export function catalogItemById(id: string): DefaultWorldCatalogItem | undefined {
  return listDefaultWorldCatalog().find((item) => item.id === id);
}

export function catalogItemByPath(path: string): DefaultWorldCatalogItem | undefined {
  return listDefaultWorldCatalog().find((item) => item.path === path);
}
