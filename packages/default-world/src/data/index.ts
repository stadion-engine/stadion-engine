// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ContinentCode, CountryPackDef } from "../types.js";
import { AFRICA_COUNTRIES } from "./africa.js";
import { ASIA_COUNTRIES } from "./asia.js";
import { EUROPE_COUNTRIES } from "./europe.js";
import { NORTH_AMERICA_COUNTRIES } from "./north-america.js";
import { OCEANIA_COUNTRIES } from "./oceania.js";
import { SOUTH_AMERICA_COUNTRIES } from "./south-america.js";

export const ALL_COUNTRY_DEFS: readonly CountryPackDef[] = [
  ...SOUTH_AMERICA_COUNTRIES,
  ...EUROPE_COUNTRIES,
  ...NORTH_AMERICA_COUNTRIES,
  ...ASIA_COUNTRIES,
  ...AFRICA_COUNTRIES,
  ...OCEANIA_COUNTRIES,
];

export const COUNTRY_BY_CODE: ReadonlyMap<string, CountryPackDef> = new Map(
  ALL_COUNTRY_DEFS.map((country) => [country.code, country]),
);

export function countryPackIdFor(code: string): string {
  return `default-country-${code.toLowerCase()}`;
}

export const COUNTRY_BY_PACK_ID: ReadonlyMap<string, CountryPackDef> = new Map(
  ALL_COUNTRY_DEFS.map((country) => [countryPackIdFor(country.code), country]),
);

export function countriesForContinent(continent: ContinentCode): CountryPackDef[] {
  return ALL_COUNTRY_DEFS.filter((country) => country.continent === continent);
}
