// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackCrestAsset } from "@stadion-engine/data";
import { ATLAS_COUNTRIES, CONTINENT_DEFS, type ContinentCode } from "@stadion-engine/default-world";
import type { ClubCrestView } from "../worker/messages";

export const OTHER_PLAYABLE_CONTINENT = "OTHER" as const;
export type PlayableContinentKey = ContinentCode | typeof OTHER_PLAYABLE_CONTINENT;

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((country) => [country.code, country]));
const CONTINENT_CODES = new Set<string>(CONTINENT_DEFS.map((continent) => continent.code));

export interface PlayableNationOption {
  /** Nation slug used by the Rust sim / pack country codes. */
  slug: string;
  name: string;
  code?: string;
  flag?: ClubCrestView;
  continent?: ContinentCode;
}

export interface PlayableNationContinentGroup {
  key: PlayableContinentKey;
  nations: PlayableNationOption[];
}

function normalizeSlug(raw: string): string {
  return raw.trim().toUpperCase();
}

function toFlagView(flag: DataPackCrestAsset | undefined): ClubCrestView | undefined {
  if (!flag) return undefined;
  if (flag.kind === "image") {
    const src = flag.src ?? flag.path;
    if (src) return { kind: "image", src };
  }
  if (flag.kind === "svg" && flag.markup) {
    return { kind: "svg", markup: flag.markup };
  }
  return undefined;
}

function asContinentCode(raw: string | undefined): ContinentCode | undefined {
  const code = raw?.trim().toUpperCase();
  if (!code || !CONTINENT_CODES.has(code)) return undefined;
  return code as ContinentCode;
}

/** Continent for a nation slug, using pack region first and the default-world atlas next. */
export function resolvePlayableContinent(
  slug: string,
  code?: string,
  region?: string,
): ContinentCode | undefined {
  const fromRegion = asContinentCode(region);
  if (fromRegion) return fromRegion;
  const atlas =
    ATLAS_BY_CODE.get(normalizeSlug(slug)) ??
    (code ? ATLAS_BY_CODE.get(normalizeSlug(code)) : undefined);
  return atlas?.continent;
}

function countryMeta(
  pack: DataPack,
  slug: string,
): { name: string; code?: string; flag?: ClubCrestView; continent?: ContinentCode } {
  const lower = slug.toLowerCase();
  const hit = (pack.countries ?? []).find(
    (c) => c.id.toLowerCase() === lower || (c.code !== undefined && c.code.toLowerCase() === lower),
  );
  if (hit) {
    const flag = toFlagView(hit.flag);
    const continent = resolvePlayableContinent(slug, hit.code, hit.region);
    return {
      name: hit.shortName ?? hit.name,
      ...(hit.code !== undefined ? { code: hit.code } : { code: slug }),
      ...(flag ? { flag } : {}),
      ...(continent ? { continent } : {}),
    };
  }
  const continent = resolvePlayableContinent(slug);
  return { name: slug, code: slug, ...(continent ? { continent } : {}) };
}

function nationOptionFromCountry(
  slug: string,
  hit: NonNullable<DataPack["countries"]>[number],
): PlayableNationOption {
  const flag = toFlagView(hit.flag);
  const continent = resolvePlayableContinent(slug, hit.code, hit.region);
  return {
    slug,
    name: hit.shortName ?? hit.name,
    ...(hit.code !== undefined ? { code: hit.code } : { code: slug }),
    ...(flag ? { flag } : {}),
    ...(continent ? { continent } : {}),
  };
}

function nationOptionFromMeta(
  slug: string,
  meta: { name: string; code?: string; flag?: ClubCrestView; continent?: ContinentCode },
): PlayableNationOption {
  return {
    slug,
    name: meta.name,
    ...(meta.code !== undefined ? { code: meta.code } : {}),
    ...(meta.flag ? { flag: meta.flag } : {}),
    ...(meta.continent ? { continent: meta.continent } : {}),
  };
}

/** Group playable nations in continent order, with unknown geography last. */
export function groupPlayableNationsByContinent(
  options: readonly PlayableNationOption[],
): PlayableNationContinentGroup[] {
  const groups = new Map<PlayableContinentKey, PlayableNationOption[]>();
  for (const nation of options) {
    const key = nation.continent ?? OTHER_PLAYABLE_CONTINENT;
    const list = groups.get(key) ?? [];
    list.push(nation);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }
  const sections: PlayableNationContinentGroup[] = [];
  for (const continent of CONTINENT_DEFS) {
    const nations = groups.get(continent.code);
    if (nations && nations.length > 0) sections.push({ key: continent.code, nations });
  }
  const other = groups.get(OTHER_PLAYABLE_CONTINENT);
  if (other && other.length > 0) sections.push({ key: OTHER_PLAYABLE_CONTINENT, nations: other });
  return sections;
}

/** Prefer ISO-like country codes; drop continental region labels (e.g. state names). */
function looksLikeNationSlug(slug: string): boolean {
  return /^[A-Za-z]{2,4}$/.test(slug.trim());
}

/** Distinct nation slugs present on teams in the active pack. */
export function playableNationsFromPack(pack: DataPack | null | undefined): PlayableNationOption[] {
  if (!pack) return [];
  const bySlug = new Map<string, PlayableNationOption>();
  const fallback =
    pack.manifest.scope?.countryCode?.trim() ||
    pack.manifest.countryId?.trim() ||
    pack.manifest.country?.trim() ||
    undefined;

  // Index country rows once so we only walk teams for unique nation discovery.
  const countryByKey = new Map<string, NonNullable<DataPack["countries"]>[number]>();
  for (const country of pack.countries ?? []) {
    countryByKey.set(normalizeSlug(country.id), country);
    if (country.code) countryByKey.set(normalizeSlug(country.code), country);
  }

  for (const team of pack.teams) {
    const raw = team.countryId?.trim() || fallback;
    if (!raw) continue;
    const slug = normalizeSlug(raw);
    if (!looksLikeNationSlug(slug) || bySlug.has(slug)) continue;
    const hit = countryByKey.get(slug);
    if (hit) {
      bySlug.set(slug, nationOptionFromCountry(slug, hit));
    } else {
      bySlug.set(slug, nationOptionFromMeta(slug, countryMeta(pack, slug)));
    }
  }

  if (bySlug.size === 0 && fallback) {
    const slug = normalizeSlug(fallback);
    bySlug.set(slug, nationOptionFromMeta(slug, countryMeta(pack, slug)));
  }

  return [...bySlug.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** Default selection: only the managed club's nation (locked). */
export function defaultPlayableNations(
  available: readonly PlayableNationOption[],
  lockedSlug: string | null,
): string[] {
  return syncPlayableNations({
    available,
    selected: [],
    lockedSlug,
  });
}

/** Nation slug for a club id in the pack, if known. */
export function nationSlugForClub(
  pack: DataPack | null | undefined,
  clubId: string | null | undefined,
): string | null {
  if (!pack || !clubId) return null;
  const team = pack.teams.find((t) => t.id === clubId);
  const raw =
    team?.countryId?.trim() ||
    pack.manifest.scope?.countryCode?.trim() ||
    pack.manifest.countryId?.trim() ||
    pack.manifest.country?.trim();
  return raw ? normalizeSlug(raw) : null;
}

/** Ensure managed-club nation stays selected; drop unknown slugs. Locked cannot be removed. */
export function syncPlayableNations(options: {
  available: readonly PlayableNationOption[];
  selected: readonly string[];
  lockedSlug: string | null;
}): string[] {
  const allowed = new Map(options.available.map((n) => [normalizeSlug(n.slug), n.slug] as const));
  const next = new Set<string>();
  for (const slug of options.selected) {
    const canonical = allowed.get(normalizeSlug(slug));
    if (canonical) next.add(canonical);
  }
  if (options.lockedSlug) {
    const locked = allowed.get(normalizeSlug(options.lockedSlug));
    if (locked) next.add(locked);
  }
  return options.available.map((n) => n.slug).filter((slug) => next.has(slug));
}
