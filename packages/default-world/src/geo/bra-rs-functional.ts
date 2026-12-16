// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Rio Grande do Sul — Regiões Funcionais de Planejamento (RFs).
 * Source: Atlas Socioeconômico do RS / RUMOS 2015 (9 RFs aggregating 28 COREDEs).
 * Cities use official municipality names; population ranks importance only.
 */
import type { PlaceDef } from "./places.js";
import type { ClubSeedDef } from "../types.js";

export interface RsCitySeed {
  name: string;
  /** Approximate population used only for ranking importance. */
  population: number;
}

export interface RsFunctionalRegionDef {
  /** Local scope code under BRA-RIOG (e.g. RF1). */
  code: string;
  name: string;
  shortName: string;
  /** Planning seat (sede). */
  seat: string;
  cities: readonly RsCitySeed[];
}

/** Admin-1 code produced by slugCode("Rio Grande do Sul") in admin1.ts. */
export const BRA_RS_REGION_CODE = "RIOG";
export const BRA_RS_REGION_SCOPE = `BRA-${BRA_RS_REGION_CODE}`;

/** Canon: Gauchão A/B/C — 3 divisions × 12 city clubs. */
export const BRA_RS_STATE_DIVISIONS = 3;
export const BRA_RS_STATE_CLUBS_PER_DIV = 12;
/** Canon: each mesorregião / RF liga has 10 city clubs. */
export const BRA_RS_MESO_CLUBS = 10;
/** Access/relegation between Gauchão A↔B↔C. */
export const BRA_RS_RELEGATION_SLOTS = 2;

function slugifyCity(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Stable statewide club id so Gauchão and RF leagues share one Porto Alegre, etc. */
export function braRsCityClubId(cityName: string): string {
  return `bra_rs_${slugifyCity(cityName)}`;
}

/**
 * Nine functional planning regions under Rio Grande do Sul.
 * Official municipality names only — no abbreviations.
 */
export const BRA_RS_FUNCTIONAL_REGIONS: readonly RsFunctionalRegionDef[] = [
  {
    code: "RF1",
    name: "Metropolitana",
    shortName: "Metropolitana",
    seat: "Porto Alegre",
    cities: [
      { name: "Porto Alegre", population: 1_332_845 },
      { name: "Canoas", population: 349_298 },
      { name: "Gravataí", population: 283_755 },
      { name: "Viamão", population: 256_302 },
      { name: "Novo Hamburgo", population: 247_032 },
      { name: "São Leopoldo", population: 239_667 },
      { name: "Alvorada", population: 211_352 },
      { name: "Sapucaia do Sul", population: 141_994 },
      { name: "Cachoeirinha", population: 131_260 },
      { name: "Guaíba", population: 98_179 },
      { name: "Esteio", population: 84_804 },
      { name: "Sapiranga", population: 82_124 },
      { name: "Campo Bom", population: 69_419 },
      { name: "Montenegro", population: 65_796 },
      { name: "Taquara", population: 57_486 },
      { name: "Charqueadas", population: 41_205 },
    ],
  },
  {
    code: "RF2",
    name: "Vale do Rio Pardo",
    shortName: "Vale do Rio Pardo",
    seat: "Santa Cruz do Sul",
    cities: [
      { name: "Santa Cruz do Sul", population: 133_230 },
      { name: "Lajeado", population: 93_063 },
      { name: "Venâncio Aires", population: 71_915 },
      { name: "Rio Pardo", population: 38_905 },
      { name: "Estrela", population: 34_494 },
      { name: "Teutônia", population: 32_763 },
      { name: "Candelária", population: 31_027 },
      { name: "Taquari", population: 27_182 },
      { name: "Vera Cruz", population: 27_050 },
      { name: "Encantado", population: 22_753 },
      { name: "Arroio do Meio", population: 21_161 },
      { name: "Sobradinho", population: 15_089 },
    ],
  },
  {
    code: "RF3",
    name: "Serra",
    shortName: "Serra",
    seat: "Caxias do Sul",
    cities: [
      { name: "Caxias do Sul", population: 524_654 },
      { name: "Bento Gonçalves", population: 123_151 },
      { name: "Farroupilha", population: 73_165 },
      { name: "Vacaria", population: 66_824 },
      { name: "Canela", population: 46_774 },
      { name: "Gramado", population: 36_622 },
      { name: "Garibaldi", population: 35_278 },
      { name: "Flores da Cunha", population: 31_485 },
      { name: "Carlos Barbosa", population: 30_053 },
      { name: "Nova Prata", population: 26_368 },
      { name: "Veranópolis", population: 25_297 },
      { name: "São Marcos", population: 22_198 },
      { name: "Nova Petrópolis", population: 21_826 },
      { name: "Antônio Prado", population: 13_733 },
    ],
  },
  {
    code: "RF4",
    name: "Litoral",
    shortName: "Litoral",
    seat: "Capão da Canoa",
    cities: [
      { name: "Capão da Canoa", population: 54_211 },
      { name: "Tramandaí", population: 52_619 },
      { name: "Osório", population: 47_146 },
      { name: "Torres", population: 39_083 },
      { name: "Imbé", population: 22_126 },
      { name: "Xangri-lá", population: 17_324 },
      { name: "Cidreira", population: 16_288 },
      { name: "Balneário Pinhal", population: 14_233 },
      { name: "Mostardas", population: 12_846 },
      { name: "Palmares do Sul", population: 12_437 },
      { name: "Terra de Areia", population: 11_296 },
      { name: "Arroio do Sal", population: 10_401 },
    ],
  },
  {
    code: "RF5",
    name: "Sul",
    shortName: "Sul",
    seat: "Pelotas",
    cities: [
      { name: "Pelotas", population: 343_826 },
      { name: "Rio Grande", population: 211_965 },
      { name: "Canguçu", population: 54_213 },
      { name: "São Lourenço do Sul", population: 44_292 },
      { name: "Santa Vitória do Palmar", population: 30_247 },
      { name: "São José do Norte", population: 27_422 },
      { name: "Capão do Leão", population: 27_181 },
      { name: "Jaguarão", population: 26_500 },
      { name: "Piratini", population: 20_160 },
      { name: "Arroio Grande", population: 18_470 },
      { name: "Pinheiro Machado", population: 12_120 },
      { name: "Pedro Osório", population: 7_827 },
    ],
  },
  {
    code: "RF6",
    name: "Fronteira Oeste",
    shortName: "Fronteira Oeste",
    seat: "Uruguaiana",
    cities: [
      { name: "Uruguaiana", population: 125_435 },
      { name: "Bagé", population: 121_335 },
      { name: "Santana do Livramento", population: 76_321 },
      { name: "Alegrete", population: 73_496 },
      { name: "São Borja", population: 60_019 },
      { name: "São Gabriel", population: 57_650 },
      { name: "Rosário do Sul", population: 39_307 },
      { name: "Dom Pedrito", population: 37_659 },
      { name: "Itaqui", population: 37_489 },
      { name: "Caçapava do Sul", population: 33_560 },
      { name: "Quaraí", population: 22_552 },
      { name: "São Francisco de Assis", population: 18_232 },
    ],
  },
  {
    code: "RF7",
    name: "Noroeste",
    shortName: "Noroeste",
    seat: "Santa Rosa",
    cities: [
      { name: "Ijuí", population: 84_780 },
      { name: "Santo Ângelo", population: 77_682 },
      { name: "Santa Rosa", population: 73_570 },
      { name: "Panambi", population: 43_278 },
      { name: "São Luiz Gonzaga", population: 34_056 },
      { name: "Três de Maio", population: 23_726 },
      { name: "Horizontina", population: 19_369 },
      { name: "Giruá", population: 16_129 },
      { name: "Santo Cristo", population: 14_878 },
      { name: "Cerro Largo", population: 14_078 },
      { name: "Crissiumal", population: 13_287 },
      { name: "Tucunduva", population: 5_721 },
    ],
  },
  {
    code: "RF8",
    name: "Centro",
    shortName: "Centro",
    seat: "Santa Maria",
    cities: [
      { name: "Santa Maria", population: 285_159 },
      { name: "Cachoeira do Sul", population: 81_869 },
      { name: "Cruz Alta", population: 62_121 },
      { name: "Santiago", population: 49_317 },
      { name: "São Sepé", population: 23_654 },
      { name: "Tupanciretã", population: 23_248 },
      { name: "Ibirubá", population: 20_338 },
      { name: "Júlio de Castilhos", population: 19_580 },
      { name: "Não-Me-Toque", population: 17_923 },
      { name: "Agudo", population: 16_422 },
      { name: "Restinga Sêca", population: 16_283 },
      { name: "Faxinal do Soturno", population: 6_980 },
    ],
  },
  {
    code: "RF9",
    name: "Norte",
    shortName: "Norte",
    seat: "Passo Fundo",
    cities: [
      { name: "Passo Fundo", population: 210_032 },
      { name: "Erechim", population: 109_728 },
      { name: "Carazinho", population: 63_689 },
      { name: "Marau", population: 46_421 },
      { name: "Soledade", population: 31_085 },
      { name: "Lagoa Vermelha", population: 28_707 },
      { name: "Sarandi", population: 24_236 },
      { name: "Tapejara", population: 24_063 },
      { name: "Sananduva", population: 16_327 },
      { name: "Getúlio Vargas", population: 16_154 },
      { name: "Espumoso", population: 15_877 },
      { name: "Constantina", population: 10_187 },
    ],
  },
];

export function isBraRsRegion(countryCode: string, regionCode: string): boolean {
  return countryCode === "BRA" && regionCode === BRA_RS_REGION_CODE;
}

export function braRsFunctionalPlaces(): PlaceDef[] {
  return BRA_RS_FUNCTIONAL_REGIONS.map((rf) => ({
    code: rf.code,
    name: rf.name,
    shortName: rf.shortName,
  }));
}

export function braRsFunctionalByCode(code: string): RsFunctionalRegionDef | undefined {
  return BRA_RS_FUNCTIONAL_REGIONS.find((rf) => rf.code === code);
}

/** All RS cities across RFs, sorted by population descending. */
export function braRsCitiesByPopulation(): RsCitySeed[] {
  const byName = new Map<string, RsCitySeed>();
  for (const rf of BRA_RS_FUNCTIONAL_REGIONS) {
    for (const city of rf.cities) {
      const prev = byName.get(city.name);
      if (!prev || city.population > prev.population) byName.set(city.name, city);
    }
  }
  return [...byName.values()].sort((a, b) => b.population - a.population);
}

export function citiesRankedForRf(rf: RsFunctionalRegionDef, limit: number): RsCitySeed[] {
  return [...rf.cities].sort((a, b) => b.population - a.population).slice(0, limit);
}

/** One club seed per municipality — shared across Gauchão and RF leagues. */
export function braRsCityClubSeeds(cities: readonly RsCitySeed[]): ClubSeedDef[] {
  const usedCodes = new Set<string>();
  return cities.map((city, idx) => {
    const letters = city.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase();
    let code = (letters.slice(0, 3) || "CLB").padEnd(3, "X");
    if (usedCodes.has(code)) {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
      for (let i = 0; i < alphabet.length; i += 1) {
        const candidate = `${code.slice(0, 2)}${alphabet[i]}`;
        if (!usedCodes.has(candidate)) {
          code = candidate;
          break;
        }
      }
    }
    usedCodes.add(code);
    return {
      slug: braRsCityClubId(city.name),
      name: city.name,
      shortName: city.name,
      code,
      tier: 1 as const,
      reputation: Math.min(8200, 2800 + Math.round(city.population / 250) - idx * 5),
      regionName: "Rio Grande do Sul",
    };
  });
}
