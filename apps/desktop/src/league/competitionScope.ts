// SPDX-License-Identifier: AGPL-3.0-or-later
import { ATLAS_COUNTRIES, CONTINENT_DEFS, type ContinentCode } from "@stadion-engine/default-world";
import { resolvePlayableContinent } from "../lobby/playableNations";
import type { CompetitionView, SeasonView } from "../worker/messages";

export const OTHER_LEAGUE_CONTINENT = "OTHER" as const;
export type LeagueContinentKey = ContinentCode | typeof OTHER_LEAGUE_CONTINENT;

export type LeagueScope =
  | { kind: "world" }
  | { kind: "continent"; continent: LeagueContinentKey }
  | { kind: "country"; countryCode: string }
  | { kind: "other" };

export interface LeagueCountryOption {
  code: string;
  name: string;
  continent: LeagueContinentKey;
}

export interface LeagueScopeCatalog {
  hasWorld: boolean;
  hasOther: boolean;
  continents: LeagueContinentKey[];
  countries: LeagueCountryOption[];
}

export interface CountryLeagueStructure {
  leagues: CompetitionView[];
  cups: CompetitionView[];
  regions: { id: string; competitions: CompetitionView[] }[];
}

const ATLAS_BY_CODE = new Map(ATLAS_COUNTRIES.map((country) => [country.code, country]));
const CONTINENT_ORDER = new Map(CONTINENT_DEFS.map((continent, index) => [continent.code, index]));

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function parsePyramidId(
  pyramidId: string | undefined,
): { kind: string; scope: string } | null {
  if (!pyramidId) return null;
  const split = pyramidId.indexOf(":");
  if (split <= 0) return null;
  const kind = pyramidId.slice(0, split).trim().toLowerCase();
  const scope = pyramidId.slice(split + 1).trim();
  if (!kind || !scope) return null;
  return { kind, scope };
}

function countryFromRegionScope(scope: string): string {
  return normalizeCode(scope.split("-")[0] ?? scope);
}

export function continentForCountryCode(countryCode: string): LeagueContinentKey {
  return resolvePlayableContinent(countryCode) ?? OTHER_LEAGUE_CONTINENT;
}

/** Geographic home of a competition: world, one continent, one country, or unscoped. */
export function competitionLeagueScope(competition: CompetitionView): LeagueScope {
  const parsed = parsePyramidId(competition.pyramidId);
  if (parsed?.kind === "world") return { kind: "world" };
  if (parsed?.kind === "continental") {
    const continent = parsed.scope.toUpperCase();
    if (CONTINENT_ORDER.has(continent as ContinentCode)) {
      return { kind: "continent", continent: continent as ContinentCode };
    }
    return { kind: "continent", continent: OTHER_LEAGUE_CONTINENT };
  }
  if (parsed?.kind === "country") {
    return { kind: "country", countryCode: normalizeCode(parsed.scope) };
  }
  if (parsed?.kind === "region" || parsed?.kind === "local") {
    return { kind: "country", countryCode: countryFromRegionScope(parsed.scope) };
  }
  const nation = competition.nationCode ?? competition.country?.code ?? competition.countryId;
  if (nation) return { kind: "country", countryCode: normalizeCode(nation) };
  return { kind: "other" };
}

export function countryDisplayName(season: SeasonView, countryCode: string): string {
  const code = normalizeCode(countryCode);
  const fromSeason = season.countries?.find(
    (country) => normalizeCode(country.code) === code || normalizeCode(country.id) === code,
  );
  if (fromSeason) {
    const label = fromSeason.shortName ?? fromSeason.name;
    if (label && normalizeCode(label) !== code) return label;
  }
  const atlas = ATLAS_BY_CODE.get(code);
  return atlas?.shortName ?? atlas?.name ?? code;
}

function compareCompetitions(left: CompetitionView, right: CompetitionView): number {
  const cupDiff = Number(left.kind === "knockout") - Number(right.kind === "knockout");
  if (cupDiff !== 0) return cupDiff;
  const tierDiff = (left.tier ?? 999) - (right.tier ?? 999);
  if (tierDiff !== 0) return tierDiff;
  return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
}

/**
 * Continental competitions all carry tier 1, so their level comes from the slug.
 * The continental super cup follows the competitions whose champions contest it.
 */
function continentalLevel(competition: CompetitionView): number {
  const id = competition.id;
  if (competition.format === "super_cup" || id.endsWith("_continental_supercup")) return 10;
  if (id.endsWith("_continental_cup")) return 1;
  if (id.endsWith("_club_cup") || id.endsWith("_sudamericana")) return 2;
  if (id.endsWith("_continental_trophy")) return 3;
  return 5;
}

function compareContinentalCompetitions(left: CompetitionView, right: CompetitionView): number {
  const levelDiff = continentalLevel(left) - continentalLevel(right);
  if (levelDiff !== 0) return levelDiff;
  return compareCompetitions(left, right);
}

function regionKeyForCompetition(competition: CompetitionView): string | null {
  const parsed = parsePyramidId(competition.pyramidId);
  if (parsed?.kind === "region" || parsed?.kind === "local") return parsed.scope;
  return null;
}

/** National pyramid first, then cups, then regional/local groups. */
export function countryLeagueStructure(
  competitions: readonly CompetitionView[],
): CountryLeagueStructure {
  const leagues: CompetitionView[] = [];
  const cups: CompetitionView[] = [];
  const regions = new Map<string, CompetitionView[]>();

  for (const competition of competitions) {
    const region = regionKeyForCompetition(competition);
    if (region) {
      const list = regions.get(region) ?? [];
      list.push(competition);
      regions.set(region, list);
      continue;
    }
    if (competition.kind === "knockout") cups.push(competition);
    else leagues.push(competition);
  }

  leagues.sort(compareCompetitions);
  cups.sort(compareCompetitions);
  const regionSections = [...regions.entries()]
    .sort(([left], [right]) => left.localeCompare(right, undefined, { sensitivity: "base" }))
    .map(([id, list]) => ({
      id,
      competitions: [...list].sort(compareCompetitions),
    }));

  return { leagues, cups, regions: regionSections };
}

export function competitionsForScope(
  competitions: readonly CompetitionView[],
  scope: LeagueScope,
): CompetitionView[] {
  const matched = competitions.filter((competition) => {
    const home = competitionLeagueScope(competition);
    if (scope.kind === "world") return home.kind === "world";
    if (scope.kind === "other") return home.kind === "other";
    if (scope.kind === "continent") {
      return home.kind === "continent" && home.continent === scope.continent;
    }
    return home.kind === "country" && home.countryCode === scope.countryCode;
  });

  if (scope.kind === "continent") return [...matched].sort(compareContinentalCompetitions);
  if (scope.kind !== "country") return [...matched].sort(compareCompetitions);

  const structure = countryLeagueStructure(matched);
  return [
    ...structure.leagues,
    ...structure.cups,
    ...structure.regions.flatMap((region) => region.competitions),
  ];
}

export function buildLeagueScopeCatalog(season: SeasonView): LeagueScopeCatalog {
  const countryCodes = new Set<string>();
  const continents = new Set<LeagueContinentKey>();
  let hasWorld = false;
  let hasOther = false;

  for (const competition of season.competitions) {
    const scope = competitionLeagueScope(competition);
    if (scope.kind === "world") hasWorld = true;
    else if (scope.kind === "other") hasOther = true;
    else if (scope.kind === "continent") continents.add(scope.continent);
    else {
      countryCodes.add(scope.countryCode);
      continents.add(continentForCountryCode(scope.countryCode));
    }
  }

  for (const country of season.countries ?? []) {
    const code = normalizeCode(country.code || country.id);
    if (!code) continue;
    countryCodes.add(code);
    continents.add(continentForCountryCode(code));
  }

  const countries = [...countryCodes]
    .map((code) => ({
      code,
      name: countryDisplayName(season, code),
      continent: continentForCountryCode(code),
    }))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));

  const orderedContinents = [...continents].sort((left, right) => {
    if (left === OTHER_LEAGUE_CONTINENT) return 1;
    if (right === OTHER_LEAGUE_CONTINENT) return -1;
    return (CONTINENT_ORDER.get(left) ?? 99) - (CONTINENT_ORDER.get(right) ?? 99);
  });

  return { hasWorld, hasOther, continents: orderedContinents, countries };
}

export function scopeForCompetition(competition: CompetitionView | null): LeagueScope {
  if (!competition) return { kind: "other" };
  return competitionLeagueScope(competition);
}

/** Whether a competition sits inside a world, continent, country, or other scope. */
export function competitionBelongsToScope(
  competition: CompetitionView,
  scope: LeagueScope,
): boolean {
  const home = competitionLeagueScope(competition);
  if (scope.kind === "world") return true;
  if (scope.kind === "other") return home.kind === "other";
  if (scope.kind === "continent") {
    if (home.kind === "continent") return home.continent === scope.continent;
    if (home.kind === "country") {
      return continentForCountryCode(home.countryCode) === scope.continent;
    }
    return false;
  }
  return home.kind === "country" && home.countryCode === scope.countryCode;
}

export function defaultCompetitionForScope(
  season: SeasonView,
  scope: LeagueScope,
): CompetitionView | null {
  return competitionsForScope(season.competitions, scope)[0] ?? null;
}

/** Prefer the managed club's top division; otherwise the first league in the world. */
export function defaultLeagueCompetitionId(season: SeasonView): string | null {
  const managed = season.managedClubId
    ? season.clubs.find((club) => club.id === season.managedClubId)
    : undefined;
  const nation = managed?.nationId ? normalizeCode(managed.nationId) : null;
  if (nation) {
    const home = defaultCompetitionForScope(season, { kind: "country", countryCode: nation });
    if (home) return home.id;
  }
  return (
    season.competitions.find((competition) => competition.kind === "roundRobin")?.id ??
    season.competitions[0]?.id ??
    null
  );
}

export function countriesInContinent(
  catalog: LeagueScopeCatalog,
  continent: LeagueContinentKey | null,
): LeagueCountryOption[] {
  if (!continent) return catalog.countries;
  return catalog.countries.filter((country) => country.continent === continent);
}
