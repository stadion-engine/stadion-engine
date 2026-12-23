// SPDX-License-Identifier: AGPL-3.0-or-later
import { buildClubs } from "../data/club-helper.js";
import type { ClubSeedDef } from "../types.js";
import { BRA_UF_CODES } from "./admin1.js";
import { BRA_NATIONAL_CITY_SEEDS, type BraNationalCitySeed } from "./bra-national-cities-data.js";
import { nationalTierForIndex, type TierDensitySpec } from "./tiers.js";
import { reputationFromPopulation } from "./city-reputation.js";

const UF_NAME_BY_CODE: ReadonlyMap<string, string> = new Map(
  Object.entries(BRA_UF_CODES).map(([name, code]) => [code, name]),
);

/** All national city seeds sorted by population descending (stable copy). */
export function braNationalCitiesByPopulation(): BraNationalCitySeed[] {
  return [...BRA_NATIONAL_CITY_SEEDS].sort((a, b) => b.population - a.population);
}

/**
 * Builds Brazil national clubs: top N municipalities by population, assigned to
 * divisions 1–6 by rank (largest cities in division 1).
 */
export function buildBraNationalClubs(density: TierDensitySpec, needed: number): ClubSeedDef[] {
  const ranked = braNationalCitiesByPopulation().slice(0, needed);
  if (ranked.length < needed) {
    throw new Error(`BRA national city ranking has ${ranked.length} entries; need ${needed}`);
  }

  const clubs = buildClubs(
    "bra",
    ranked.map((city, idx) => {
      const tier = nationalTierForIndex(idx, density);
      const regionName = UF_NAME_BY_CODE.get(city.uf) ?? city.uf;
      const reputation = reputationFromPopulation(city.population, idx);
      return [city.name, city.name, tier, reputation, regionName] as const;
    }),
  );

  // Force UF sigla as the club code/flag badge.
  return clubs.map((club, idx) => ({
    ...club,
    code: ranked[idx]!.uf,
    regionName: UF_NAME_BY_CODE.get(ranked[idx]!.uf) ?? ranked[idx]!.uf,
  }));
}
