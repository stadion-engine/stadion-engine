// SPDX-License-Identifier: AGPL-3.0-or-later
import curatedCities from "./_curated-cities.json" with { type: "json" };
import seedCities from "./_seed-cities.json" with { type: "json" };
import { braRsCitiesByPopulation, isBraRsRegion } from "./bra-rs-functional.js";

const CITY_INDEX = curatedCities as Record<string, readonly string[]>;
const SEED_INDEX = seedCities as Record<string, readonly string[]>;

function slugCode(value: string, index: number): string {
  const letters = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  return (letters.slice(0, 4) || `C${index + 1}`).padEnd(3, "X").slice(0, 4);
}

function countryCityPool(countryCode: string): readonly string[] {
  const code = countryCode.toUpperCase();
  const curated = CITY_INDEX[code];
  if (curated && curated.length > 0) return curated;
  return SEED_INDEX[code] ?? [];
}

function mergeUnique(primary: readonly string[], fallback: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const name of [...primary, ...fallback]) {
    const key = name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name.trim());
  }
  return out;
}

/** True when `_curated-cities.json` has an explicit `CC-REGION` list. */
export function hasCuratedRegionalCities(countryCode: string, regionCode: string): boolean {
  const key = `${countryCode}-${regionCode}`.toUpperCase();
  const regional = CITY_INDEX[key];
  return Boolean(regional && regional.length > 0);
}

/**
 * Cities that belong **only** to the given region key (`BRA-SP`), without
 * topping up from the country/seed pool (avoids mis-labeling foreign cities).
 */
export function curatedRegionalCitiesOnly(
  countryCode: string,
  regionCode: string,
): readonly string[] {
  if (isBraRsRegion(countryCode, regionCode)) {
    return braRsCitiesByPopulation().map((c) => c.name);
  }
  const key = `${countryCode}-${regionCode}`.toUpperCase();
  return CITY_INDEX[key] ?? [];
}

/**
 * Real municipality / city names for a country or region scope.
 * Prefers curated regional lists (`BRA-SP`), then country curated/seed pools.
 */
export function curatedCitiesForScope(countryCode: string, regionCode?: string): readonly string[] {
  if (regionCode && isBraRsRegion(countryCode, regionCode)) {
    return braRsCitiesByPopulation().map((c) => c.name);
  }
  const countryPool = countryCityPool(countryCode);
  if (regionCode && hasCuratedRegionalCities(countryCode, regionCode)) {
    const key = `${countryCode}-${regionCode}`.toUpperCase();
    // Keep regional-first order; top up from the country pool so packs never starve.
    return mergeUnique(CITY_INDEX[key]!, countryPool);
  }
  return countryPool;
}

export function cityPlaceDefs(
  cityNames: readonly string[],
  limit?: number,
): Array<{ code: string; name: string; shortName: string }> {
  const used = new Set<string>();
  const out: Array<{ code: string; name: string; shortName: string }> = [];
  const list = limit != null ? cityNames.slice(0, limit) : cityNames;
  for (let i = 0; i < list.length; i += 1) {
    const name = list[i]!.trim();
    if (!name) continue;
    let code = slugCode(name, i);
    if (used.has(code)) code = `${code}${i + 1}`;
    used.add(code);
    out.push({
      code,
      name,
      shortName: name.length > 18 ? name.slice(0, 16).trim() : name,
    });
  }
  return out;
}
