// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CultureId } from "../types.js";
import type { Admin1Def } from "./admin1.js";
import { braRsFunctionalPlaces, isBraRsRegion } from "./bra-rs-functional.js";

export interface PlaceDef {
  code: string;
  name: string;
  shortName: string;
}

const PLACE_SUFFIXES: Record<CultureId, readonly string[]> = {
  lusophone: ["Centro", "Norte", "Sul", "Porto", "Alto", "Baixo", "Nova", "Velha"],
  hispanic_latam: ["Centro", "Norte", "Sur", "Puerto", "Alta", "Baja", "Nueva", "Vieja"],
  spanish_es: ["Centro", "Norte", "Sur", "Puerto", "Alta", "Baja", "Nueva", "Vieja"],
  english: ["Central", "North", "South", "Harbour", "Heights", "Lower", "New", "Old"],
  italian: ["Centro", "Nord", "Sud", "Porto", "Alta", "Bassa", "Nuova", "Vecchia"],
  germanic: ["Mitte", "Nord", "Süd", "Hafen", "Höhe", "Unter", "Neu", "Alt"],
  french: ["Centre", "Nord", "Sud", "Port", "Haut", "Bas", "Nouveau", "Vieux"],
  dutch: ["Centrum", "Noord", "Zuid", "Haven", "Hoog", "Laag", "Nieuw", "Oud"],
  turkish: ["Merkez", "Kuzey", "Güney", "Liman", "Yüksek", "Aşağı", "Yeni", "Eski"],
  polish: ["Centrum", "Północ", "Południe", "Port", "Góra", "Dół", "Nowe", "Stare"],
  czech: ["Střed", "Sever", "Jih", "Přístav", "Horní", "Dolní", "Nové", "Staré"],
  balkan: ["Centar", "Sever", "Jug", "Luka", "Gornji", "Donji", "Novi", "Stari"],
  greek: ["Kentro", "Voreia", "Notia", "Limani", "Ano", "Kato", "Nea", "Palia"],
  nordic: ["Sentrum", "Nord", "Syd", "Havn", "Høy", "Lav", "Ny", "Gammel"],
  east_slavic: ["Tsentr", "Pivnich", "Pivden", "Port", "Verkh", "Nyz", "Novyi", "Staryi"],
  romanian: ["Centru", "Nord", "Sud", "Port", "Sus", "Jos", "Nou", "Vechi"],
  japanese: ["Chuo", "Kita", "Minami", "Minato", "Taka", "Shita", "Shin", "Kyu"],
  korean: ["Jung", "Buk", "Nam", "Hang", "Sang", "Ha", "Sin", "Gu"],
  arabic: ["Wasat", "Shamal", "Janub", "Mina", "Ulya", "Sufla", "Jadida", "Qadima"],
  persian: ["Markaz", "Shomal", "Jonub", "Bandar", "Bala", "Payin", "Now", "Kohneh"],
  chinese: ["Zhong", "Bei", "Nan", "Gang", "Shang", "Xia", "Xin", "Jiu"],
  indian: ["Kendriya", "Uttar", "Dakshin", "Bandar", "Upar", "Neeche", "Naya", "Purana"],
  thai: ["Klang", "Neua", "Tai", "Tha", "Bon", "Lang", "Mai", "Kao"],
  west_african: ["Centre", "Nord", "Sud", "Port", "Haut", "Bas", "Nouveau", "Ancien"],
  southern_african: ["Central", "North", "South", "Harbour", "Heights", "Lower", "New", "Old"],
};

function slugCode(value: string, index: number): string {
  const letters = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  return (letters.slice(0, 4) || `L${index + 1}`).padEnd(3, "X").slice(0, 4);
}

/**
 * Local places under an admin-1 region.
 * For curated pyramids (e.g. RS functional regions), `countryCode` unlocks
 * real planning-region overlays; otherwise places are synthesized.
 */
export function placesForRegion(
  region: Admin1Def,
  culture: CultureId,
  count: number,
  countryCode?: string,
): PlaceDef[] {
  if (countryCode && isBraRsRegion(countryCode, region.code)) {
    const curated = braRsFunctionalPlaces();
    return curated.slice(0, Math.max(count, curated.length));
  }

  const suffixes = PLACE_SUFFIXES[culture] ?? PLACE_SUFFIXES.english;
  const out: PlaceDef[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const suffix = suffixes[i % suffixes.length] ?? `District ${i + 1}`;
    const name = i === 0 ? `${region.shortName} ${suffix}` : `${suffix} ${region.shortName}`;
    let code = slugCode(`${region.code}${suffix}`, i);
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

/** Geographic club seeds for a league drawn from place names + region context. */
export function geographicClubNames(
  places: readonly string[],
  needed: number,
  culture: CultureId,
  regionLabel: string,
): Array<{ name: string; shortName: string; regionName: string }> {
  const suffixes = PLACE_SUFFIXES[culture] ?? PLACE_SUFFIXES.english;
  const descriptors =
    culture === "english" || culture === "southern_african"
      ? ["Borough", "District", "County", "Parish", "Town", "Ward", "Heights", "Commons"]
      : culture === "lusophone"
        ? ["Município", "Distrito", "Bairro", "Comarca", "Vila", "Serra", "Vale", "Costa"]
        : culture.startsWith("hispanic") || culture === "spanish_es"
          ? ["Municipio", "Distrito", "Comarca", "Barrio", "Villa", "Sierra", "Valle", "Costa"]
          : culture === "french" || culture === "west_african"
            ? [
                "Commune",
                "Arrondissement",
                "Quartier",
                "Canton",
                "Ville",
                "Vallée",
                "Côte",
                "Plateau",
              ]
            : ["District", "Borough", "Municipio", "Comarca", "Ward", "Parish", "Vale", "Costa"];

  const out: Array<{ name: string; shortName: string; regionName: string }> = [];
  const used = new Set<string>();
  let i = 0;
  while (out.length < needed) {
    let name: string;
    let shortName: string;
    if (i < places.length) {
      name = places[i]!;
      shortName = name.length > 16 ? name.slice(0, 14).trim() : name;
    } else {
      const place = places[i % Math.max(1, places.length)] ?? regionLabel;
      const desc = descriptors[i % descriptors.length]!;
      const suf = suffixes[i % suffixes.length]!;
      name = `${desc} de ${place} ${suf}`.replace(/\s+/g, " ").trim();
      shortName = `${place} ${suf}`.slice(0, 16).trim();
    }
    if (!used.has(name)) {
      used.add(name);
      out.push({ name, shortName, regionName: regionLabel });
    }
    i += 1;
    if (i > needed * 8) break;
  }
  while (out.length < needed) {
    const n = out.length + 1;
    out.push({
      name: `${regionLabel} District ${n}`,
      shortName: `${regionLabel.slice(0, 10)} ${n}`,
      regionName: regionLabel,
    });
  }
  return out;
}
