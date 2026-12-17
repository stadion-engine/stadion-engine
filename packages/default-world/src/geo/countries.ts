// SPDX-License-Identifier: AGPL-3.0-or-later
import { ATLAS_COUNTRIES } from "../atlas-data.js";
import { ALL_COUNTRY_DEFS, COUNTRY_BY_CODE } from "../data/index.js";
import { buildClubs } from "../data/club-helper.js";
import type { CountryPackDef } from "../types.js";
import { admin1ForCountry } from "./admin1.js";
import { cultureDefaultsFor } from "./culture.js";
import { curatedCitiesForScope } from "./cities.js";
import { geographicClubNames } from "./places.js";
import { densityForCountry, densityTierFor, nationalClubSlots, type DensityTier } from "./tiers.js";

function competitionNames(code: string, countryName: string, hasDiv2: boolean) {
  const lower = code.toLowerCase();
  return {
    div1: {
      id: `${lower}_div_1`,
      name: `${countryName} First Division`,
      shortName: `${countryName} Div. 1`,
      code: `${code.slice(0, 2)}1`,
    },
    ...(hasDiv2
      ? {
          div2: {
            id: `${lower}_div_2`,
            name: `${countryName} Second Division`,
            shortName: `${countryName} Div. 2`,
            code: `${code.slice(0, 2)}2`,
          },
        }
      : {}),
    cup: {
      id: `${lower}_cup`,
      name: `${countryName} National Cup`,
      shortName: `${countryName} Cup`,
      code: `C${code.slice(0, 2)}`,
    },
  };
}

function synthesizeCountryPack(code: string): CountryPackDef {
  const atlas = ATLAS_COUNTRIES.find((c) => c.code === code);
  if (!atlas) {
    throw new Error(`Atlas country missing for ${code}`);
  }
  const tier = densityTierFor(code);
  const density = densityForCountry(code);
  const defaults = cultureDefaultsFor(atlas);
  const comps = competitionNames(code, atlas.shortName ?? atlas.name, density.countryDiv2 != null);
  const regions = admin1ForCountry(code, tier, density.regions);
  const placeNames: string[] = [];
  const seen = new Set<string>();
  for (const region of regions) {
    for (const city of curatedCitiesForScope(code, region.code)) {
      const key = city.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      placeNames.push(city);
    }
  }
  for (const city of curatedCitiesForScope(code)) {
    const key = city.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    placeNames.push(city);
  }
  const totalClubs = nationalClubSlots(density);
  const clubSeeds = geographicClubNames(
    placeNames.length > 0 ? placeNames : [atlas.name],
    totalClubs,
    defaults.culture,
    atlas.name,
  );
  const clubs = buildClubs(
    code.toLowerCase(),
    clubSeeds.map((club, idx) => [
      club.name,
      club.shortName,
      (idx < density.countryDiv1 ? 1 : 2) as 1 | 2,
      Math.round(
        (idx < density.countryDiv1 ? 7200 : 6400) -
          idx * 25 +
          (tier === "A" ? 400 : tier === "B" ? 150 : 0),
      ),
      club.regionName,
    ]),
  );

  return {
    code,
    name: atlas.name,
    shortName: atlas.shortName ?? atlas.name,
    fullName: atlas.fullName ?? atlas.name,
    continent: atlas.continent,
    culture: defaults.culture,
    calendarType: defaults.calendarType,
    startMonth: defaults.startMonth,
    endMonth: defaults.endMonth,
    cupStartMonth: defaults.cupStartMonth,
    cupEndMonth: defaults.cupEndMonth,
    div1: comps.div1,
    ...(comps.div2 ? { div2: comps.div2 } : {}),
    cup: comps.cup,
    ...(density.promotionSlots > 0 ? { promotionSlots: density.promotionSlots } : {}),
    continentalSlots: density.continentalSlots,
    clubs,
  };
}

/** All playable country defs: curated overrides preferred, synthetic for the rest. */
export const RESOLVED_COUNTRY_PACKS: readonly CountryPackDef[] = ATLAS_COUNTRIES.map((atlas) => {
  const curated = COUNTRY_BY_CODE.get(atlas.code);
  if (curated) return curated;
  return synthesizeCountryPack(atlas.code);
});

export const RESOLVED_COUNTRY_BY_CODE: ReadonlyMap<string, CountryPackDef> = new Map(
  RESOLVED_COUNTRY_PACKS.map((c) => [c.code, c]),
);

export function tierForCountry(code: string): DensityTier {
  return densityTierFor(code);
}

export function curatedCountryCount(): number {
  return ALL_COUNTRY_DEFS.length;
}
