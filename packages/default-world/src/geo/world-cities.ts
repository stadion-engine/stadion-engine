// SPDX-License-Identifier: AGPL-3.0-or-later
import worldCities from "./_world-cities.json" with { type: "json" };
import worldCitiesExtra from "./_world-cities-extra.json" with { type: "json" };
import regionFlagFiles from "./_region-flag-files.json" with { type: "json" };
import { buildClubs } from "../data/club-helper.js";
import type { ClubSeedDef } from "../types.js";
import { braUfCodeForRegionName } from "./admin1.js";
import { nationalTierForIndex, type TierDensitySpec } from "./tiers.js";
import { reputationFromPopulation } from "./city-reputation.js";

export interface WorldCityRegion {
  id: string;
  nome: string;
  codigo_admin?: string;
  codigo_geonames?: string;
  geoname_id?: string;
}

export interface WorldCity {
  nome: string;
  populacao: number;
  lat?: number;
  lon?: number;
  regiao: WorldCityRegion | null;
}

/** City-file codes that differ from the country codes used by the default world. */
const CITY_CODE_ALIASES: Readonly<Record<string, string>> = {
  BTN: "BHU",
  CAF: "CTA",
  SGP: "SIN",
  SUD: "SDN",
};

const BRA_REGION_UF: Readonly<Record<string, string>> = {
  BRA_acre: "AC",
  BRA_alagoas: "AL",
  BRA_amapa: "AP",
  BRA_amazonas: "AM",
  BRA_bahia: "BA",
  BRA_ceara: "CE",
  "BRA_espirito-santo": "ES",
  "BRA_federal-district": "DF",
  BRA_goias: "GO",
  BRA_maranhao: "MA",
  "BRA_mato-grosso": "MT",
  "BRA_mato-grosso-do-sul": "MS",
  "BRA_minas-gerais": "MG",
  BRA_parana: "PR",
  BRA_paraiba: "PB",
  BRA_para: "PA",
  BRA_pernambuco: "PE",
  BRA_piaui: "PI",
  "BRA_rio-grande-do-norte": "RN",
  "BRA_rio-grande-do-sul": "RS",
  "BRA_rio-de-janeiro": "RJ",
  BRA_rondonia: "RO",
  BRA_roraima: "RR",
  "BRA_santa-catarina": "SC",
  BRA_sergipe: "SE",
  "BRA_sao-paulo": "SP",
  BRA_tocantins: "TO",
};

const CITY_INDEX = worldCities as Record<string, readonly WorldCity[]>;
const EXTRA_INDEX = worldCitiesExtra as Record<string, readonly WorldCity[]>;
const FLAG_FILES = new Set(regionFlagFiles as readonly string[]);

/** Regions without their own flag file that use another region's flag. */
const REGION_FLAG_FALLBACKS: Readonly<Record<string, string>> = {
  "ARG_buenos-aires-f-d": "ARG_buenos-aires",
};

export function worldCitiesForCountry(countryCode: string): WorldCity[] {
  const code = countryCode.toUpperCase();
  const source = CITY_INDEX[code] ?? CITY_INDEX[CITY_CODE_ALIASES[code] ?? ""];
  const primary = source?.length ? [...source].sort((a, b) => b.populacao - a.populacao) : [];
  const seen = new Set(primary.map((city) => city.nome.trim().toLocaleLowerCase()));
  const extras = (EXTRA_INDEX[code] ?? [])
    .filter((city) => {
      const key = city.nome.trim().toLocaleLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.populacao - a.populacao);
  return [...primary, ...extras];
}

export function hasWorldCities(countryCode: string): boolean {
  return worldCitiesForCountry(countryCode).length > 0;
}

export function brazilUfForRegion(region: WorldCityRegion | null | undefined): string | null {
  if (!region) return null;
  return BRA_REGION_UF[region.id] ?? braUfCodeForRegionName(region.nome);
}

/** Public URL of the region flag used as the club logo, when that flag file exists. */
export function regionFlagSrc(regionId: string | undefined): string | null {
  if (!regionId) return null;
  const legacyUf = /^BRA-(?:UF-)?([A-Z]{2})$/.exec(regionId)?.[1];
  const uf = legacyUf ?? BRA_REGION_UF[regionId];
  if (uf) {
    const region = Object.entries(BRA_REGION_UF).find(([, code]) => code === uf)?.[0];
    if (region) return `/flags/regions/BRA/${region}.webp`;
  }
  const flagRegionId = REGION_FLAG_FALLBACKS[regionId] ?? regionId;
  const country = flagRegionId.split("_")[0];
  if (!country) return null;
  const relative = `${country}/${flagRegionId}.svg`;
  if (!FLAG_FILES.has(relative)) return null;
  return `/flags/regions/${relative.slice(0, -".svg".length)}.webp`;
}

export interface WorldCityClub extends ClubSeedDef {
  regionFlagId?: string;
}

/**
 * National clubs from the world city list, largest population first.
 * Cities tied to a region keep that region's id so the crest can use its flag.
 */
export function buildWorldCityClubs(
  countryCode: string,
  density: TierDensitySpec,
  needed: number,
): WorldCityClub[] {
  const cities = worldCitiesForCountry(countryCode).slice(0, needed);
  const clubs = buildClubs(
    countryCode.toLowerCase(),
    cities.map((city, idx) => {
      const tier = nationalTierForIndex(idx, density);
      const reputation = reputationFromPopulation(city.populacao, idx);
      return [city.nome, city.nome, tier, reputation, city.regiao?.nome ?? countryCode] as const;
    }),
  );

  return clubs.map((club, idx) => {
    const region = cities[idx]?.regiao ?? null;
    const uf = countryCode === "BRA" ? brazilUfForRegion(region) : null;
    return {
      ...club,
      ...(uf ? { code: uf } : {}),
      ...(region ? { regionFlagId: region.id } : {}),
    };
  });
}
