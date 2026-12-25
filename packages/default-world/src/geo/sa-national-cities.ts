// SPDX-License-Identifier: AGPL-3.0-or-later
import { buildClubs } from "../data/club-helper.js";
import type { ClubSeedDef } from "../types.js";
import { curatedCitiesForScope } from "./cities.js";
import { SA_NATIONAL_CITY_SEEDS, type SaNationalCitySeed } from "./sa-national-cities-data.js";
import { nationalTierForIndex, type TierDensitySpec } from "./tiers.js";
import { reputationFromPopulation } from "./city-reputation.js";

/** Population-ranked city seats for a South American peer (not Brazil). */
export function saNationalCitiesByPopulation(countryCode: string): SaNationalCitySeed[] {
  const seeds = SA_NATIONAL_CITY_SEEDS[countryCode.toUpperCase()];
  if (!seeds?.length) return [];
  return [...seeds].sort((a, b) => b.population - a.population);
}

/**
 * Top N seats by population; if the curated ranking is short, top up from the
 * geographic seed pool (used only for lower-table padding).
 */
export function saNationalCitySeats(countryCode: string, needed: number): SaNationalCitySeed[] {
  const code = countryCode.toUpperCase();
  const ranked = saNationalCitiesByPopulation(code);
  if (ranked.length >= needed) return ranked.slice(0, needed);

  const used = new Set(ranked.map((c) => c.name.toLowerCase()));
  const padded = [...ranked];
  for (const city of curatedCitiesForScope(code)) {
    if (padded.length >= needed) break;
    const key = city.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    // Seed fill sits below curated ranks — tiny synthetic population for ordering only.
    padded.push({
      name: city,
      regionName: code,
      population: Math.max(500, 5_000 - padded.length * 3),
    });
  }
  if (padded.length < needed) {
    throw new Error(
      `${code} national city ranking+seed has ${padded.length} entries; need ${needed}`,
    );
  }
  return padded.slice(0, needed);
}

/**
 * Builds national city-clubs for SA peers: top N municipalities by population,
 * assigned to divisions by rank (largest → Div. 1).
 */
export function buildSaNationalClubs(
  countryCode: string,
  density: TierDensitySpec,
  needed: number,
): ClubSeedDef[] {
  const code = countryCode.toUpperCase();
  const slice = saNationalCitySeats(code, needed);
  return buildClubs(
    code.toLowerCase(),
    slice.map((city, idx) => {
      const tier = nationalTierForIndex(idx, density);
      const reputation = reputationFromPopulation(city.population, idx);
      return [city.name, city.name, tier, reputation, city.regionName] as const;
    }),
  );
}

export function hasSaNationalCityRanking(countryCode: string): boolean {
  return (SA_NATIONAL_CITY_SEEDS[countryCode.toUpperCase()]?.length ?? 0) > 0;
}
