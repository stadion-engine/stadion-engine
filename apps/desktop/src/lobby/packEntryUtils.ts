// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ATLAS_COUNTRIES,
  CONTINENT_DEFS,
  flagAssetForCode,
  isBuiltinDefaultWorldPath,
  regionFlagSpec,
  renderFlagSvg,
  type ContinentCode,
} from "@stadion-engine/default-world";
import type { ClubCrestView } from "../worker/messages";
import type { UserDataPackEntry } from "../userData/listDataPacks";

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((c) => [c.code, c]));
const CONTINENT_CODES = new Set<string>(CONTINENT_DEFS.map((continent) => continent.code));

export const OTHER_PACK_CONTINENT = "OTHER" as const;
export type PackContinentKey = ContinentCode | typeof OTHER_PACK_CONTINENT;

export interface CountryPackContinentSection {
  key: PackContinentKey;
  countries: UserDataPackEntry[];
}

function toFlagView(
  asset: { kind: string; markup?: string; src?: string } | null | undefined,
): ClubCrestView | null {
  if (!asset) return null;
  if (asset.kind === "image" && asset.src) return { kind: "image", src: asset.src };
  if (asset.kind === "svg" && asset.markup) return { kind: "svg", markup: asset.markup };
  return null;
}

/** Flag image or SVG for a pack entry scope, or null when unknown. */
export function flagViewForEntry(entry: UserDataPackEntry): ClubCrestView | null {
  const scopeCode = entry.scope?.code;
  if (scopeCode) {
    const shipped = toFlagView(flagAssetForCode(scopeCode));
    if (shipped) return shipped;
    const direct = ATLAS_BY_CODE.get(scopeCode);
    if (direct) return toFlagView(renderFlagSvg(direct.flag));
  }

  const countryCode = entry.scope?.countryCode;
  const regionKey = entry.scope?.code ?? entry.scope?.regionCode;
  if (countryCode && regionKey && regionKey !== countryCode) {
    const shipped = toFlagView(
      flagAssetForCode(regionKey) ?? flagAssetForCode(`${countryCode}-${regionKey}`),
    );
    if (shipped) return shipped;
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) return toFlagView(renderFlagSvg(regionFlagSpec(parent.flag, regionKey)));
  }

  if (countryCode) {
    const shipped = toFlagView(flagAssetForCode(countryCode));
    if (shipped) return shipped;
    const parent = ATLAS_BY_CODE.get(countryCode);
    if (parent) return toFlagView(renderFlagSvg(parent.flag));
  }

  return null;
}

/** Display title: regions keep the full place name; others prefer shortName. */
export function packEntryDisplayName(entry: UserDataPackEntry): string {
  if (entry.type === "region") return entry.name;
  return entry.shortName ?? entry.name;
}

export function isUserPackEntry(entry: UserDataPackEntry): boolean {
  return !isBuiltinDefaultWorldPath(entry.path);
}

export function partitionPackEntriesByOrigin(list: readonly UserDataPackEntry[]): {
  builtin: UserDataPackEntry[];
  custom: UserDataPackEntry[];
} {
  const builtin: UserDataPackEntry[] = [];
  const custom: UserDataPackEntry[] = [];
  for (const entry of list) {
    if (isUserPackEntry(entry)) custom.push(entry);
    else builtin.push(entry);
  }
  return { builtin, custom };
}

/** Case-insensitive filter across name, id, type, and scope code. */
export function filterPackEntries(
  entries: readonly UserDataPackEntry[],
  query: string,
): UserDataPackEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...entries];
  return entries.filter((entry) => {
    const hay =
      `${entry.name} ${entry.shortName ?? ""} ${entry.id} ${entry.type ?? ""} ${entry.scope?.code ?? ""}`.toLowerCase();
    return hay.includes(q);
  });
}

function asContinentCode(raw: string | undefined): ContinentCode | undefined {
  const code = raw?.trim().toUpperCase();
  if (!code || !CONTINENT_CODES.has(code)) return undefined;
  return code as ContinentCode;
}

/** Continent for a country pack: scope first, then the default-world atlas. */
export function continentKeyForCountryPack(entry: UserDataPackEntry): PackContinentKey {
  const fromScope = asContinentCode(entry.scope?.continentCode);
  if (fromScope) return fromScope;
  const code = entry.scope?.code ?? entry.scope?.countryCode;
  const atlas = code ? ATLAS_BY_CODE.get(code) : undefined;
  return atlas?.continent ?? OTHER_PACK_CONTINENT;
}

function sortPackEntriesByName(entries: readonly UserDataPackEntry[]): UserDataPackEntry[] {
  return [...entries].sort((a, b) =>
    packEntryDisplayName(a).localeCompare(packEntryDisplayName(b), undefined, {
      sensitivity: "base",
    }),
  );
}

/** Country packs in continent order, with unknown geography last. */
export function groupCountryPacksByContinent(
  entries: readonly UserDataPackEntry[],
): CountryPackContinentSection[] {
  const groups = new Map<PackContinentKey, UserDataPackEntry[]>();
  for (const entry of entries) {
    const key = continentKeyForCountryPack(entry);
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  const sections: CountryPackContinentSection[] = [];
  for (const continent of CONTINENT_DEFS) {
    const countries = groups.get(continent.code);
    if (countries && countries.length > 0) {
      sections.push({ key: continent.code, countries: sortPackEntriesByName(countries) });
    }
  }
  const other = groups.get(OTHER_PACK_CONTINENT);
  if (other && other.length > 0) {
    sections.push({ key: OTHER_PACK_CONTINENT, countries: sortPackEntriesByName(other) });
  }
  return sections;
}

/** Split an origin list into country packs and every other pack type. */
export function partitionCountryPacks(entries: readonly UserDataPackEntry[]): {
  countries: UserDataPackEntry[];
  others: UserDataPackEntry[];
} {
  const countries: UserDataPackEntry[] = [];
  const others: UserDataPackEntry[] = [];
  for (const entry of entries) {
    if (entry.type === "country") countries.push(entry);
    else others.push(entry);
  }
  return { countries, others: sortPackEntriesByName(others) };
}
