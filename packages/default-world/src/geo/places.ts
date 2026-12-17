// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CultureId } from "../types.js";
import type { Admin1Def } from "./admin1.js";
import { braRsFunctionalPlaces, isBraRsRegion } from "./bra-rs-functional.js";
import { cityPlaceDefs, curatedCitiesForScope } from "./cities.js";

export interface PlaceDef {
  code: string;
  name: string;
  shortName: string;
}

function clipShort(name: string, max = 18): string {
  return name.length > max ? name.slice(0, max - 1).trim() : name;
}

/**
 * Local seats / places under an admin-1 region — real city names only.
 * Never invents "Acre Centro" / directional zones.
 */
export function placesForRegion(
  region: Admin1Def,
  _culture: CultureId,
  count: number,
  countryCode?: string,
): PlaceDef[] {
  if (countryCode && isBraRsRegion(countryCode, region.code)) {
    return braRsFunctionalPlaces().slice(0, Math.max(count, 2));
  }

  if (countryCode) {
    const cities = curatedCitiesForScope(countryCode, region.code);
    if (cities.length > 0) {
      return cityPlaceDefs(cities, Math.max(1, count));
    }
  }

  return [];
}

/**
 * Club seeds from real place names only.
 * Does not invent zones or numbered fillers; returns at most `places.length`.
 */
export function geographicClubNames(
  places: readonly string[],
  needed: number,
  _culture: CultureId,
  regionLabel: string,
): Array<{ name: string; shortName: string; regionName: string }> {
  const out: Array<{ name: string; shortName: string; regionName: string }> = [];
  const used = new Set<string>();

  for (const place of places) {
    if (out.length >= needed) break;
    const name = place.replace(/\s+/g, " ").trim();
    if (!name || used.has(name.toLowerCase())) continue;
    used.add(name.toLowerCase());
    out.push({
      name,
      shortName: clipShort(name, 16),
      regionName: regionLabel,
    });
  }

  return out;
}
