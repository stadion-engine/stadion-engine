// SPDX-License-Identifier: AGPL-3.0-or-later
import { ATLAS_COUNTRIES } from "../atlas-data.js";
import { ALL_COUNTRY_DEFS, COUNTRY_BY_CODE } from "../data/index.js";
import { buildClubs } from "../data/club-helper.js";
import type { CompetitionNameSpec, CountryPackDef } from "../types.js";
import { admin1ForCountry } from "./admin1.js";
import { cultureDefaultsFor } from "./culture.js";
import { curatedCitiesForScope } from "./cities.js";
import { densityForCountry } from "./density-for-country.js";
import { geographicClubNames } from "./places.js";
import {
  densityTierFor,
  divisionSizeForTier,
  nationalClubSlots,
  nationalTierForIndex,
  type DensityTier,
  type NationalDivisionTier,
  type TierDensitySpec,
} from "./tiers.js";

const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"] as const;

function divisionSpec(
  code: string,
  countryName: string,
  tier: NationalDivisionTier,
): CompetitionNameSpec {
  const lower = code.toLowerCase();
  const ordinal = ORDINAL[tier - 1] ?? `Div ${tier}`;
  return {
    id: `${lower}_div_${tier}`,
    name: `${countryName} ${ordinal} Division`,
    shortName: `${countryName} Div. ${tier}`,
    code: `${code.slice(0, 2)}${tier}`,
  };
}

function competitionNames(code: string, countryName: string, density: TierDensitySpec) {
  const lower = code.toLowerCase();
  const divisions: Partial<Record<`div${NationalDivisionTier}`, CompetitionNameSpec>> = {
    div1: divisionSpec(code, countryName, 1),
  };
  for (const tier of [2, 3, 4, 5, 6] as const) {
    if (divisionSizeForTier(density, tier) > 0) {
      divisions[`div${tier}`] = divisionSpec(code, countryName, tier);
    }
  }
  return {
    ...divisions,
    cup: {
      id: `${lower}_cup`,
      name: `${countryName} National Cup`,
      shortName: `${countryName} Cup`,
      code: `C${code.slice(0, 2)}`,
    },
  };
}

/** Fill missing div2–div6 labels when density opens those tiers. */
export function ensureNationalDivisionNames(
  country: CountryPackDef,
  density: TierDensitySpec = densityForCountry(country.code),
): CountryPackDef {
  const name = country.shortName || country.name;
  const next: CountryPackDef = { ...country };
  for (const tier of [1, 2, 3, 4, 5, 6] as const) {
    if (divisionSizeForTier(density, tier) <= 0) continue;
    const key = `div${tier}` as const;
    if (!next[key]) next[key] = divisionSpec(country.code, name, tier);
  }
  return next;
}

function synthesizeCountryPack(code: string): CountryPackDef {
  const atlas = ATLAS_COUNTRIES.find((c) => c.code === code);
  if (!atlas) {
    throw new Error(`Atlas country missing for ${code}`);
  }
  const tier = densityTierFor(code);
  const density = densityForCountry(code);
  const defaults = cultureDefaultsFor(atlas);
  const comps = competitionNames(code, atlas.shortName ?? atlas.name, density);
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
    clubSeeds.map((club, idx) => {
      const divTier = nationalTierForIndex(idx, density);
      return [
        club.name,
        club.shortName,
        divTier,
        Math.round(7600 - divTier * 350 - idx * 18 + (tier === "A" ? 400 : tier === "B" ? 150 : 0)),
        club.regionName,
      ];
    }),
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
    div1: comps.div1!,
    ...(comps.div2 ? { div2: comps.div2 } : {}),
    ...(comps.div3 ? { div3: comps.div3 } : {}),
    ...(comps.div4 ? { div4: comps.div4 } : {}),
    ...(comps.div5 ? { div5: comps.div5 } : {}),
    ...(comps.div6 ? { div6: comps.div6 } : {}),
    cup: comps.cup,
    ...(density.promotionSlots > 0 ? { promotionSlots: density.promotionSlots } : {}),
    continentalSlots: density.continentalSlots,
    clubs,
  };
}

function applySouthAmericaDensity(country: CountryPackDef): CountryPackDef {
  const density = densityForCountry(country.code);
  const withNames = ensureNationalDivisionNames(country, density);
  const next: CountryPackDef = {
    ...withNames,
    continentalSlots: density.continentalSlots,
  };
  // Brazil population coefficient owns SA promo/continental sizing.
  if (density.promotionSlots > 0) {
    next.promotionSlots = density.promotionSlots;
  } else {
    delete next.promotionSlots;
  }
  return next;
}

/** All playable country defs: curated overrides preferred, synthetic for the rest. */
export const RESOLVED_COUNTRY_PACKS: readonly CountryPackDef[] = ATLAS_COUNTRIES.map((atlas) => {
  const curated = COUNTRY_BY_CODE.get(atlas.code);
  if (curated) {
    return atlas.continent === "SA" ? applySouthAmericaDensity(curated) : curated;
  }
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
