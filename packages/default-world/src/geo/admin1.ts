// SPDX-License-Identifier: AGPL-3.0-or-later
import curatedRegions from "./_curated-regions.json" with { type: "json" };
import type { CultureId } from "../types.js";
import { cultureDefaultsFor } from "./culture.js";
import type { DensityTier } from "./tiers.js";
import { ATLAS_COUNTRIES } from "../atlas-data.js";

export interface Admin1Def {
  code: string;
  name: string;
  shortName: string;
}

const DIRECTIONAL: Record<CultureId, readonly string[]> = {
  lusophone: ["Norte", "Sul", "Leste", "Oeste", "Centro", "Litoral", "Serra", "Vale"],
  hispanic_latam: ["Norte", "Sur", "Este", "Oeste", "Centro", "Costa", "Sierra", "Valle"],
  spanish_es: ["Norte", "Sur", "Este", "Oeste", "Centro", "Levante", "Meseta", "Costa"],
  english: ["North", "South", "East", "West", "Central", "Coast", "Highlands", "Valley"],
  italian: ["Nord", "Sud", "Est", "Ovest", "Centro", "Costa", "Alpi", "Valle"],
  germanic: ["Nord", "Süd", "Ost", "West", "Mitte", "Küste", "Bergland", "Tal"],
  french: ["Nord", "Sud", "Est", "Ouest", "Centre", "Littoral", "Montagne", "Vallée"],
  dutch: ["Noord", "Zuid", "Oost", "West", "Midden", "Kust", "Heuvel", "Vallei"],
  turkish: ["Kuzey", "Güney", "Doğu", "Batı", "Merkez", "Sahil", "Dağ", "Vadi"],
  polish: ["Północ", "Południe", "Wschód", "Zachód", "Centrum", "Wybrzeże", "Góry", "Dolina"],
  czech: ["Sever", "Jih", "Východ", "Západ", "Střed", "Pobřeží", "Hory", "Údolí"],
  balkan: ["Sever", "Jug", "Istok", "Zapad", "Centar", "Obala", "Planina", "Dolina"],
  greek: ["Voreia", "Notia", "Anatoliki", "Dytiki", "Kentriki", "Paralia", "Ori", "Koilada"],
  nordic: ["Nord", "Syd", "Øst", "Vest", "Midt", "Kyst", "Fjell", "Dal"],
  east_slavic: ["Pivnich", "Pivden", "Skhid", "Zakhid", "Tsentr", "Uzberezhzhia", "Hory", "Dolyna"],
  romanian: ["Nord", "Sud", "Est", "Vest", "Centru", "Litoral", "Munte", "Vale"],
  japanese: ["Kita", "Minami", "Higashi", "Nishi", "Chuo", "Kaigan", "Yama", "Tani"],
  korean: ["Buk", "Nam", "Dong", "Seo", "Jung", "Haebyeon", "San", "Gol"],
  arabic: ["Shamal", "Janub", "Sharq", "Gharb", "Wasat", "Sahil", "Jabal", "Wadi"],
  persian: ["Shomal", "Jonub", "Shargh", "Gharb", "Markaz", "Sahel", "Kuh", "Darreh"],
  chinese: ["Bei", "Nan", "Dong", "Xi", "Zhong", "Bin Hai", "Shan", "Gu"],
  indian: ["Uttar", "Dakshin", "Purva", "Paschim", "Madhya", "Tata", "Pahar", "Ghati"],
  thai: ["Neua", "Tai", "Tawan-ok", "Tawan-tok", "Klang", "Chai-thalay", "Phu-khao", "Thung"],
  west_african: ["Nord", "Sud", "Est", "Ouest", "Centre", "Littoral", "Plateau", "Vallée"],
  southern_african: ["North", "South", "East", "West", "Central", "Coast", "Highveld", "Valley"],
};

function slugCode(value: string, index: number): string {
  const letters = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  const base = (letters.slice(0, 4) || `R${index + 1}`).padEnd(3, "X").slice(0, 4);
  return base;
}

/** Official Brazilian UF codes — used as region `code` / scope (e.g. BRA-RS). */
export const BRA_UF_CODES: Readonly<Record<string, string>> = {
  Acre: "AC",
  Alagoas: "AL",
  Amapá: "AP",
  Amazonas: "AM",
  Bahia: "BA",
  Ceará: "CE",
  "Distrito Federal": "DF",
  "Espírito Santo": "ES",
  Goiás: "GO",
  Maranhão: "MA",
  "Mato Grosso": "MT",
  "Mato Grosso do Sul": "MS",
  "Minas Gerais": "MG",
  Pará: "PA",
  Paraíba: "PB",
  Paraná: "PR",
  Pernambuco: "PE",
  Piauí: "PI",
  "Rio de Janeiro": "RJ",
  "Rio Grande do Norte": "RN",
  "Rio Grande do Sul": "RS",
  Rondônia: "RO",
  Roraima: "RR",
  "Santa Catarina": "SC",
  "São Paulo": "SP",
  Sergipe: "SE",
  Tocantins: "TO",
};

const BRA_UF_BY_CODE: ReadonlyMap<string, string> = new Map(
  Object.entries(BRA_UF_CODES).map(([name, code]) => [code, name]),
);

/** Resolve UF sigla from state name (`São Paulo` → `SP`) or bare code (`SP`). */
export function braUfCodeForRegionName(regionName: string | undefined): string | null {
  if (!regionName) return null;
  const trimmed = regionName.trim();
  if (!trimmed) return null;
  const upper = trimmed.toUpperCase();
  if (BRA_UF_BY_CODE.has(upper)) return upper;
  return BRA_UF_CODES[trimmed] ?? null;
}

function curatedAdmin1(countryCode: string, limit: number): Admin1Def[] {
  const raw = (curatedRegions as Record<string, string[]>)[countryCode] ?? [];
  const out: Admin1Def[] = [];
  const used = new Set<string>();
  for (const name of raw) {
    if (out.length >= limit) break;
    const uf = countryCode === "BRA" ? BRA_UF_CODES[name] : undefined;
    let code = uf ?? slugCode(name, out.length);
    if (used.has(code)) code = `${code}${out.length + 1}`;
    used.add(code);
    const shortName = uf ?? (name.length > 18 ? name.slice(0, 16).trim() : name);
    out.push({
      code,
      name,
      shortName,
    });
  }
  return out;
}

function syntheticAdmin1(countryCode: string, culture: CultureId, limit: number): Admin1Def[] {
  const labels = DIRECTIONAL[culture] ?? DIRECTIONAL.english;
  const country = ATLAS_COUNTRIES.find((c) => c.code === countryCode);
  const countryName = country?.shortName ?? country?.name ?? countryCode;
  const out: Admin1Def[] = [];
  for (let i = 0; i < limit; i += 1) {
    const label = labels[i % labels.length] ?? `Region ${i + 1}`;
    const name = `${label} ${countryName}`;
    out.push({
      code: slugCode(label, i),
      name,
      shortName: label,
    });
  }
  return out;
}

/** Brazil always ships all 27 UFs with official codes (BRA-SP, BRA-RS, …). */
export function admin1LimitForCountry(countryCode: string, tierRegionCount: number): number {
  if (countryCode === "BRA") return Object.keys(BRA_UF_CODES).length;
  return tierRegionCount;
}

/** Admin-1 divisions for a country, capped by density tier (Brazil = all UFs). */
export function admin1ForCountry(
  countryCode: string,
  _tier: DensityTier,
  regionCount: number,
): Admin1Def[] {
  const limit = admin1LimitForCountry(countryCode, regionCount);
  const atlas = ATLAS_COUNTRIES.find((c) => c.code === countryCode);
  const culture = atlas ? cultureDefaultsFor(atlas).culture : "english";
  const curated = curatedAdmin1(countryCode, limit);
  if (curated.length >= limit) return curated.slice(0, limit);
  const needed = limit - curated.length;
  const synth = syntheticAdmin1(countryCode, culture, needed).map((r, i) => ({
    ...r,
    code: curated.some((c) => c.code === r.code) ? `${r.code}${i + 1}` : r.code,
  }));
  return [...curated, ...synth].slice(0, limit);
}
