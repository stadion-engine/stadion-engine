// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClubView, CompetitionView, SeasonView } from "../worker/messages";
import {
  buildLeagueScopeCatalog,
  competitionLeagueScope,
  competitionsForScope,
  countryLeagueStructure,
  parsePyramidId,
  type LeagueScopeCatalog,
} from "./competitionScope";

export interface ClubScopeSelection {
  countryCode: string;
  divisionId: string;
}

export interface ClubDivisionOption {
  id: string;
  name: string;
  shortName?: string;
  tier?: number;
  countryCode: string;
  regionId: string | null;
  clubIds: string[];
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

const knownClubsBySeason = new WeakMap<SeasonView, Set<string>>();
const divisionsBySeason = new WeakMap<SeasonView, Map<string, ClubDivisionOption[]>>();

function knownClubIds(season: SeasonView): Set<string> {
  let known = knownClubsBySeason.get(season);
  if (!known) {
    known = new Set(season.clubs.map((club) => club.id));
    knownClubsBySeason.set(season, known);
  }
  return known;
}

function clubIdsOf(season: SeasonView, competition: CompetitionView): string[] {
  const known = knownClubIds(season);
  const ids = new Set<string>();
  for (const id of competition.participantIds ?? []) {
    if (known.has(id)) ids.add(id);
  }
  for (const row of season.standingsByCompetitionId[competition.id] ?? []) {
    if (known.has(row.participantId)) ids.add(row.participantId);
  }
  return [...ids];
}

function toDivision(season: SeasonView, competition: CompetitionView): ClubDivisionOption | null {
  const scope = competitionLeagueScope(competition);
  if (scope.kind !== "country" || competition.kind !== "roundRobin") return null;
  const parsed = parsePyramidId(competition.pyramidId);
  const regionId = parsed?.kind === "region" || parsed?.kind === "local" ? parsed.scope : null;
  return {
    id: competition.id,
    name: competition.name,
    shortName: competition.shortName,
    tier: competition.tier,
    countryCode: scope.countryCode,
    regionId,
    clubIds: clubIdsOf(season, competition),
  };
}

/** Countries that have clubs or national/regional divisions in this season. */
export function clubScopeCatalog(season: SeasonView): LeagueScopeCatalog {
  const extraCountries = season.clubs.flatMap((club) => {
    if (!club.nationId) return [];
    const code = normalizeCode(club.nationId);
    return [{ id: code, name: code, code }];
  });
  return buildLeagueScopeCatalog({
    ...season,
    countries: [...(season.countries ?? []), ...extraCountries],
  });
}

export function divisionsForCountry(season: SeasonView, countryCode: string): ClubDivisionOption[] {
  const code = normalizeCode(countryCode);
  let byCountry = divisionsBySeason.get(season);
  if (!byCountry) {
    byCountry = new Map();
    divisionsBySeason.set(season, byCountry);
  }
  const cached = byCountry.get(code);
  if (cached) return cached;
  const divisions = computeDivisionsForCountry(season, code);
  byCountry.set(code, divisions);
  return divisions;
}

function computeDivisionsForCountry(season: SeasonView, countryCode: string): ClubDivisionOption[] {
  const scoped = competitionsForScope(season.competitions, {
    kind: "country",
    countryCode: normalizeCode(countryCode),
  });
  const structure = countryLeagueStructure(scoped);
  const ordered = [
    ...structure.leagues,
    ...structure.regions.flatMap((region) => region.competitions),
  ];
  return ordered
    .map((competition) => toDivision(season, competition))
    .filter((division): division is ClubDivisionOption => Boolean(division));
}

export function clubsForDivision(season: SeasonView, divisionId: string): ClubView[] {
  const competition = season.competitions.find((item) => item.id === divisionId);
  if (!competition) return [];
  const ids = new Set(clubIdsOf(season, competition));
  return season.clubs
    .filter((club) => ids.has(club.id))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));
}

export function clubCountryCode(season: SeasonView, club: ClubView): string | null {
  if (club.nationId) return normalizeCode(club.nationId);
  for (const competition of season.competitions) {
    if (!(competition.participantIds ?? []).includes(club.id)) continue;
    const scope = competitionLeagueScope(competition);
    if (scope.kind === "country") return scope.countryCode;
  }
  return null;
}

/** National division first; otherwise the regional league that contains the club. */
export function clubHomeScope(season: SeasonView, clubId: string): ClubScopeSelection | null {
  const club = season.clubs.find((item) => item.id === clubId);
  if (!club) return null;
  const countryCode = clubCountryCode(season, club);
  const countries = countryCode
    ? [countryCode]
    : clubScopeCatalog(season).countries.map((country) => country.code);

  const matches: ClubDivisionOption[] = [];
  for (const code of countries) {
    for (const division of divisionsForCountry(season, code)) {
      if (division.clubIds.includes(clubId)) matches.push(division);
    }
  }
  matches.sort((left, right) => {
    const regionDiff = Number(Boolean(left.regionId)) - Number(Boolean(right.regionId));
    if (regionDiff !== 0) return regionDiff;
    return (left.tier ?? 999) - (right.tier ?? 999);
  });
  const home = matches[0];
  if (home) return { countryCode: home.countryCode, divisionId: home.id };
  if (!countryCode) return null;
  const fallback = divisionsForCountry(season, countryCode)[0];
  return fallback ? { countryCode, divisionId: fallback.id } : null;
}
