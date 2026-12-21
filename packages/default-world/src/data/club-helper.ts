// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClubSeedDef } from "../types.js";

export type CompactClubInput = readonly [
  name: string,
  shortName: string,
  tier: 1 | 2 | 3 | 4 | 5 | 6,
  reputation: number,
  regionName?: string,
];

/** Admin wrappers with a linking particle ("Cidade de X", "Borough of X", "Provincia di X"). */
const ADMIN_WRAPPER_PARTICLE =
  /^(?:Cidade|Município|Municipio|Região|Distrito|Ciudad|Comuna|Partido|Departamento|Comarca|Localidad|Borough|Arrondissement|Métropole|Ville|Vila|Serra|Vale|Provincia|Província|County|Parish|District|Town|City|Commune)\s+(?:de|do|da|das|dos|del|di|de\s+la|de\s+los|de\s+las|of|du|de\s+l'|d')\s+/iu;

/** Admin nouns used as a bare prefix without particle ("Bezirk Schwabing"). */
const ADMIN_WRAPPER_PREFIX =
  /^(?:Bezirk|Stadtteil|Ortsteil|Gemeinde|Kreis|Landkreis|Comune|Quartiere|Municipio|Distrito|Borough|County|Parish|District)\s+/iu;

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function uniqueThreeLetterCode(shortName: string, used: Set<string>, index: number): string {
  const letters = shortName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  const base = (letters.slice(0, 3) || "CLB").padEnd(3, "X");
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  for (let i = 0; i < alphabet.length; i += 1) {
    const candidate = `${base.slice(0, 2)}${alphabet[i]}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
  const fallback = `C${String(index).padStart(2, "0")}`;
  used.add(fallback);
  return fallback;
}

/**
 * Clubs are toponyms (ADR 0008). Strip redundant admin wrappers and
 * repair short labels that don't belong to the place name.
 */
export function normalizeClubToponym(
  name: string,
  shortName: string,
): { name: string; shortName: string } {
  let clean = name.replace(/\s+/g, " ").trim();
  clean = clean.replace(/\s+V\.$/u, "").trim();

  // "Ciudad del Este" is the city's own name, so the prefix stays.
  const keepFullName = /^ciudad del este$/iu.test(clean);

  if (!keepFullName && ADMIN_WRAPPER_PARTICLE.test(clean)) {
    const stripped = clean.replace(ADMIN_WRAPPER_PARTICLE, "").trim();
    if (stripped.length >= 2) clean = stripped;
  } else if (ADMIN_WRAPPER_PREFIX.test(clean)) {
    const stripped = clean.replace(ADMIN_WRAPPER_PREFIX, "").trim();
    if (stripped.length >= 2) clean = stripped;
  }

  let short = shortName.replace(/\s+/g, " ").trim();
  if (!short) {
    short = clean.length > 16 ? clean.slice(0, 14).trim() : clean;
  } else if (
    clean.toLowerCase() !== short.toLowerCase() &&
    !clean.toLowerCase().includes(short.toLowerCase())
  ) {
    // e.g. name "Bucaramanga" with shortName "Santander" (department) — keep the place.
    short = clean.length > 16 ? clean.slice(0, 14).trim() : clean;
  }

  return { name: clean, shortName: short };
}

/** Converts compact geographic club tuples into deterministic `ClubSeedDef[]` with unique slugs & codes. */
export function buildClubs(
  countryPrefix: string,
  items: readonly CompactClubInput[],
): ClubSeedDef[] {
  const usedSlugs = new Set<string>();
  const usedCodes = new Set<string>();
  const prefix = countryPrefix.toLowerCase();

  return items.map(([rawName, rawShort, tier, reputation, regionName], idx) => {
    const { name, shortName } = normalizeClubToponym(rawName, rawShort);

    let slug = `${prefix}_${slugify(shortName) || `c${idx + 1}`}`;
    if (usedSlugs.has(slug)) {
      slug = `${slug}_${idx + 1}`;
    }
    usedSlugs.add(slug);

    const code = uniqueThreeLetterCode(shortName, usedCodes, idx + 1);
    return {
      slug,
      name,
      shortName,
      code,
      tier,
      reputation,
      ...(regionName !== undefined ? { regionName } : {}),
    };
  });
}
