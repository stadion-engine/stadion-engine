// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClubSeedDef } from "../types.js";

export type CompactClubInput = readonly [
  name: string,
  shortName: string,
  tier: 1 | 2,
  reputation: number,
  regionName?: string,
];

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

/** Converts compact geographic club tuples into deterministic `ClubSeedDef[]` with unique slugs & codes. */
export function buildClubs(
  countryPrefix: string,
  items: readonly CompactClubInput[],
): ClubSeedDef[] {
  const usedSlugs = new Set<string>();
  const usedCodes = new Set<string>();
  const prefix = countryPrefix.toLowerCase();

  return items.map(([name, shortName, tier, reputation, regionName], idx) => {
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
