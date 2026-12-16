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

const BRA_STATE_SHORT: Record<string, string> = {
  "São Paulo": "SP",
  "Rio de Janeiro": "RJ",
  "Minas Gerais": "MG",
  "Rio Grande do Sul": "RS",
  Paraná: "PR",
  "Santa Catarina": "SC",
  Pernambuco: "PE",
  Bahia: "BA",
  Ceará: "CE",
  Goiás: "GO",
  "Distrito Federal": "DF",
  "Espírito Santo": "ES",
  Pará: "PA",
};

function curatedAdmin1(countryCode: string, limit: number): Admin1Def[] {
  const raw = (curatedRegions as Record<string, string[]>)[countryCode] ?? [];
  const out: Admin1Def[] = [];
  const used = new Set<string>();
  for (const name of raw) {
    if (out.length >= limit) break;
    let code = slugCode(name, out.length);
    if (used.has(code)) code = `${code}${out.length + 1}`;
    used.add(code);
    const shortName =
      (countryCode === "BRA" ? BRA_STATE_SHORT[name] : undefined) ??
      (name.length > 18 ? name.slice(0, 16).trim() : name);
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

/** Admin-1 divisions for a country, capped by density tier. */
export function admin1ForCountry(
  countryCode: string,
  _tier: DensityTier,
  regionCount: number,
): Admin1Def[] {
  const atlas = ATLAS_COUNTRIES.find((c) => c.code === countryCode);
  const culture = atlas ? cultureDefaultsFor(atlas).culture : "english";
  const curated = curatedAdmin1(countryCode, regionCount);
  if (curated.length >= regionCount) return curated.slice(0, regionCount);
  const needed = regionCount - curated.length;
  const synth = syntheticAdmin1(countryCode, culture, needed).map((r, i) => ({
    ...r,
    code: curated.some((c) => c.code === r.code) ? `${r.code}${i + 1}` : r.code,
  }));
  return [...curated, ...synth].slice(0, regionCount);
}
