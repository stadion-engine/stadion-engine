// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  CalendarType,
  DataPack,
  DataPackCompetition,
  DataPackSlotLink,
  DataPackTeamRow,
} from "@stadion-engine/data";
import {
  countryPackId,
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  regionPackId,
} from "../constants.js";
import { buildClubs } from "../data/club-helper.js";
import { admin1ForCountry, braUfCodeForRegionName } from "../geo/admin1.js";
import { buildBraNationalClubs } from "../geo/bra-national-cities.js";
import { curatedCitiesForScope, curatedRegionalCitiesOnly } from "../geo/cities.js";
import {
  ensureNationalDivisionNames,
  RESOLVED_COUNTRY_BY_CODE,
  tierForCountry,
} from "../geo/countries.js";
import { densityForCountry } from "../geo/density-for-country.js";
import { brazilCompensationScale } from "../geo/population-scale.js";
import { buildSaNationalClubs, hasSaNationalCityRanking } from "../geo/sa-national-cities.js";
import { buildWorldCityClubs, hasWorldCities } from "../geo/world-cities.js";
import {
  divisionSizeForTier,
  nationalClubSlots,
  nationalTierForIndex,
  type NationalDivisionTier,
  type TierDensitySpec,
} from "../geo/tiers.js";
import type { ClubSeedDef, CompetitionNameSpec, CountryPackDef } from "../types.js";
import {
  assignStrategies,
  cupCompetition,
  generateAthletesForTeams,
  graphicsForTeamsWithRegionFlags,
  hashSeed,
  leagueCompetition,
  superCupCompetition,
  teamRowsFromClubs,
} from "./common.js";
import {
  competitionFormatName,
  genericCupName,
  genericDivisionName,
  genericSuperCupName,
  phasesForFormat,
  seasonProfileFor,
} from "./season-formats.js";

const NATIONAL_TIERS: readonly NationalDivisionTier[] = [1, 2, 3, 4, 5, 6];

/**
 * Optional country→region link helpers for **custom** packs that extend a nation.
 * Shipped default-world country packs intentionally declare no region links
 * (national-clean baseline; regionals only via user Data Packs).
 */
export function countryRegionLinks(countryCode: string): DataPackSlotLink[] {
  const country = RESOLVED_COUNTRY_BY_CODE.get(countryCode);
  if (!country) return [];
  const density = densityForCountry(countryCode);
  const regions = admin1ForCountry(countryCode, tierForCountry(countryCode), density.regions);
  const links: DataPackSlotLink[] = [];
  for (const region of regions) {
    const scope = `${countryCode}-${region.code}`;
    links.push({
      competitionId: country.div1.id,
      targetType: "region",
      targetScope: scope,
      slots: 1,
      mode: "qualification",
      source: { kind: "champion", competitionId: `${scope.toLowerCase()}_a` },
      initialResolution: "exports",
    });
  }
  return links;
}

function competitionForTier(
  country: CountryPackDef,
  tier: NationalDivisionTier,
): CompetitionNameSpec | undefined {
  if (tier === 1) return country.div1;
  if (tier === 2) return country.div2;
  if (tier === 3) return country.div3;
  if (tier === 4) return country.div4;
  if (tier === 5) return country.div5;
  return country.div6;
}

function withBraUfCodes(clubs: readonly ClubSeedDef[]): ClubSeedDef[] {
  return clubs.map((club) => {
    const uf = braUfCodeForRegionName(club.regionName);
    return uf ? { ...club, code: uf } : club;
  });
}

/**
 * Fill missing national slots by round-robin across admin-1 regions so lower
 * divisions (e.g. BRA divisions 5/6) are not stacked with a single UF.
 */
function collectPadCities(
  country: CountryPackDef,
  neededExtra: number,
  usedNames: Set<string>,
): { name: string; regionName: string }[] {
  if (neededExtra <= 0) return [];
  const regions = admin1ForCountry(country.code, tierForCountry(country.code), 27);
  const queues = regions.map((region) => {
    const pool =
      country.code === "BRA"
        ? curatedRegionalCitiesOnly(country.code, region.code)
        : curatedCitiesForScope(country.code, region.code);
    const cities = pool.filter((city) => !usedNames.has(city.toLowerCase()));
    return { regionName: region.name, cities: [...cities] };
  });

  const extras: { name: string; regionName: string }[] = [];
  let progressed = true;
  while (extras.length < neededExtra && progressed) {
    progressed = false;
    for (const queue of queues) {
      if (extras.length >= neededExtra) break;
      while (queue.cities.length > 0) {
        const city = queue.cities.shift()!;
        const key = city.toLowerCase();
        if (usedNames.has(key)) continue;
        usedNames.add(key);
        extras.push({ name: city, regionName: queue.regionName });
        progressed = true;
        break;
      }
    }
  }

  if (extras.length < neededExtra) {
    for (const city of curatedCitiesForScope(country.code)) {
      if (extras.length >= neededExtra) break;
      const key = city.toLowerCase();
      if (usedNames.has(key)) continue;
      usedNames.add(key);
      extras.push({ name: city, regionName: country.name });
    }
  }
  return extras;
}

function padClubsToDensity(country: CountryPackDef, density: TierDensitySpec): ClubSeedDef[] {
  const needed = nationalClubSlots(density);

  if (hasWorldCities(country.code)) {
    const cities = buildWorldCityClubs(country.code, density, needed);
    if (cities.length >= needed) return cities;

    const used = new Set(cities.map((club) => club.name.toLowerCase()));
    const usedSlugs = new Set(cities.map((club) => club.slug));
    const previous = previousClubsForDensity(country, density).filter((club) => {
      const key = club.name.toLowerCase();
      if (used.has(key) || usedSlugs.has(club.slug)) return false;
      used.add(key);
      usedSlugs.add(club.slug);
      return true;
    });
    const filled = [...cities, ...previous].slice(0, needed);
    return filled.map((club, idx) => {
      const tier = nationalTierForIndex(idx, density);
      const uf = country.code === "BRA" ? braUfCodeForRegionName(club.regionName) : null;
      return {
        ...club,
        tier,
        ...(uf && !club.regionFlagId ? { code: uf, regionFlagId: `BRA-UF-${uf}` } : {}),
      };
    });
  }

  return previousClubsForDensity(country, density);
}

function previousClubsForDensity(country: CountryPackDef, density: TierDensitySpec): ClubSeedDef[] {
  const needed = nationalClubSlots(density);

  // Brazil: rank by municipality population (IBGE-approx), not hand order / UF round-robin.
  if (country.code === "BRA") {
    return withBraUfCodes(buildBraNationalClubs(density, needed));
  }

  // Other SA nations: same idea — largest cities open Div. 1, never alphabetical seed dumps.
  if (hasSaNationalCityRanking(country.code) && country.clubs.length === 0) {
    return buildSaNationalClubs(country.code, density, needed);
  }

  const used = new Set(country.clubs.map((c) => c.name.toLowerCase()));
  const extras = collectPadCities(country, Math.max(0, needed - country.clubs.length), used);

  const padded =
    extras.length > 0
      ? buildClubs(
          country.code.toLowerCase(),
          extras.map((entry, i) => {
            const idx = country.clubs.length + i;
            const tier = nationalTierForIndex(idx, density);
            return [
              entry.name,
              entry.name,
              tier,
              Math.max(3200, 7800 - tier * 420 - i * 12),
              entry.regionName,
            ] as const;
          }),
        )
      : [];

  return [...country.clubs, ...padded].slice(0, needed).map((club, idx) => {
    const tier = nationalTierForIndex(idx, density);
    return club.tier === tier ? club : { ...club, tier };
  });
}

function clubsByDivision(
  clubs: readonly ClubSeedDef[],
  density: TierDensitySpec,
): Record<NationalDivisionTier, ClubSeedDef[]> {
  const out: Record<NationalDivisionTier, ClubSeedDef[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
    5: [],
    6: [],
  };
  for (const club of clubs) {
    const tier = club.tier as NationalDivisionTier;
    if (!out[tier]) continue;
    if (out[tier].length < divisionSizeForTier(density, tier)) out[tier].push(club);
  }
  return out;
}

export function buildCountryPack(countryCode: string, seed = 1): DataPack {
  const raw = RESOLVED_COUNTRY_BY_CODE.get(countryCode);
  if (!raw) {
    throw new Error(`Unknown country code: ${countryCode}`);
  }
  const density = densityForCountry(countryCode);
  const country = ensureNationalDivisionNames(raw, density);
  const packId = countryPackId(countryCode);
  const pyramidId = `country:${countryCode}`;
  const promo = density.promotionSlots;

  const clubs = padClubsToDensity(country, density);
  const byTier = clubsByDivision(clubs, density);
  const allClubs = NATIONAL_TIERS.flatMap((tier) => byTier[tier]);
  let teams: DataPackTeamRow[] = teamRowsFromClubs(allClubs, {
    countryId: countryCode,
    territoryId: countryCode,
    // SA peers: budgets scaled vs Brazil to offset the 16-club floor boost.
    balanceScale: brazilCompensationScale(countryCode),
  }).map((team, idx): DataPackTeamRow => {
    const club = allClubs[idx];
    const uf =
      countryCode === "BRA"
        ? ((club?.code && /^[A-Z]{2}$/.test(club.code) ? club.code : null) ??
          braUfCodeForRegionName(club?.regionName))
        : null;
    const regionFlagId = club?.regionFlagId ?? (uf ? `BRA-UF-${uf}` : undefined);
    if (!uf && !regionFlagId) return team;
    const next: DataPackTeamRow = { ...team };
    if (uf) next.code = uf;
    if (uf) next.regionId = `${countryCode}-${uf}`;
    else if (regionFlagId) next.regionId = regionFlagId;
    return next;
  });
  teams = assignStrategies(teams, hashSeed(packId, seed));

  const competitions: DataPackCompetition[] = [];
  const rankingsByCompetition: Record<string, string[]> = {};
  const champions: Record<string, string> = {};

  for (const tier of NATIONAL_TIERS) {
    const spec = competitionForTier(country, tier);
    const tierClubs = byTier[tier];
    if (!spec || tierClubs.length === 0 || divisionSizeForTier(density, tier) <= 0) continue;

    const hasLower = NATIONAL_TIERS.some((t) => t > tier && divisionSizeForTier(density, t) > 0);
    const hasUpper = tier > 1;

    competitions.push(
      leagueCompetition({
        id: spec.id,
        name: spec.name,
        shortName: spec.shortName,
        code: spec.code,
        teamIds: tierClubs.map((c) => c.slug),
        tier,
        calendarType: country.calendarType,
        startMonth: country.startMonth,
        endMonth: country.endMonth,
        ...(hasUpper && promo > 0 ? { promotionSlots: promo } : {}),
        ...(hasLower && promo > 0 ? { relegationSlots: promo } : {}),
        pyramidId,
        countryId: countryCode,
        territoryId: countryCode,
      }),
    );
    rankingsByCompetition[spec.id] = tierClubs.map((c) => c.slug);
    champions[spec.id] = tierClubs[0]?.slug ?? "";
  }

  competitions.push(
    cupCompetition({
      id: country.cup.id,
      name: country.cup.name,
      shortName: country.cup.shortName,
      code: country.cup.code,
      teamIds: allClubs.map((c) => c.slug),
      calendarType: country.calendarType,
      startMonth: country.cupStartMonth,
      endMonth: country.cupEndMonth,
      pyramidId,
      countryId: countryCode,
      territoryId: countryCode,
      legs: 2,
    }),
  );

  if (countryCode === "BRA") {
    applyBrazilSeasonCalendar(competitions, country.calendarType, pyramidId);
  }
  applyNationSeasonProfile(competitions, country, pyramidId);

  const ranking = byTier[1].map((c) => c.slug);
  const athletes = generateAthletesForTeams(
    teams,
    country.culture,
    hashSeed(packId, seed, "ath"),
    countryCode,
  );

  return {
    manifest: {
      schemaVersion: 2,
      id: packId,
      name: country.name,
      shortName: country.shortName,
      code: countryCode,
      version: DEFAULT_WORLD_VERSION,
      type: "country",
      scope: {
        code: countryCode,
        countryCode,
        continentCode: country.continent,
        territoryId: countryCode,
        parentScope: country.continent,
      },
      playable: true,
      standalone: true,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description: `Geographic national pyramid for ${country.name} (divisions + cup only). Clubs are cities/districts/municipalities — no club trademarks. Regionals arrive via custom Data Packs.`,
      links: [],
      exports: {
        ranking,
        champions: {
          ...champions,
          ...(ranking[0] ? { [country.div1.id]: ranking[0] } : {}),
        },
        cupWinners: { [country.cup.id]: ranking[0] ?? "" },
        rankingsByCompetition,
      },
      files: {
        teams: "teams.csv",
        athletes: "athletes.csv",
        competitions: "competitions.json",
        graphics: "graphics.json",
      },
      competitionSchemaVersion: 2,
    },
    teams,
    athletes,
    competitions,
    graphics: graphicsForTeamsWithRegionFlags(teams),
  };
}

function applyNationSeasonProfile(
  competitions: DataPackCompetition[],
  country: CountryPackDef,
  pyramidId: string,
): void {
  const countryCode = country.code;
  const label = country.shortName || country.name;
  const profile = seasonProfileFor(countryCode, country.continent);

  for (const competition of competitions) {
    if (competition.format === "super_cup") continue;
    if (competition.calendar) {
      competition.calendar = {
        ...competition.calendar,
        type: profile.calendarType,
        ...(countryCode === "BRA"
          ? {}
          : {
              startMonth:
                competition.format === "pure_knockout" ? profile.startMonth : profile.startMonth,
              endMonth: profile.endMonth,
              preferredWeekday: profile.calendarType === "european" ? "saturday" : "sunday",
            }),
      };
    }
    const division = /_(?:div_|serie_)([a-f1-6])$/.exec(competition.id);
    if (division && competition.format !== "pure_knockout") {
      const letter = division[1]!;
      const tier = /[1-6]/.test(letter) ? Number(letter) : letter.charCodeAt(0) - 96;
      competition.name = genericDivisionName(label, tier);
      competition.shortName = `Divisão ${tier}`;
    } else if (competition.format === "pure_knockout") {
      competition.name = genericCupName(label);
      competition.shortName = "Copa Nacional";
    }
  }

  const top = competitions.find(
    (competition) =>
      competition.tier === 1 &&
      competition.format !== "pure_knockout" &&
      competition.format !== "super_cup" &&
      !competition.isCup,
  );
  if (top?.calendar) {
    top.format = competitionFormatName(profile.format);
    top.calendar.phases = phasesForFormat(profile.format, top.teamIds.length, top.legs ?? 2);
    if (top.calendar.phases.length > 1) {
      // Several phases share one season window, so each round robin is played once.
      top.legs = 1;
    }
  }

  if (countryCode === "BRA") {
    const serieC = competitions.find((competition) => competition.id === "bra_serie_c");
    if (serieC?.calendar) {
      serieC.format = "group_knockout";
      serieC.calendar.phases = phasesForFormat("quadrangular_stage", serieC.teamIds.length, 1);
      serieC.legs = 1;
    }
    const serieD = competitions.find((competition) => competition.id === "bra_serie_d");
    if (serieD?.calendar) {
      serieD.format = "group_knockout";
      serieD.calendar.phases = phasesForFormat("groups_knockout", serieD.teamIds.length, 1);
      serieD.legs = 1;
    }
  }

  const existingSuperCup = competitions.find((competition) => competition.format === "super_cup");
  if (existingSuperCup) {
    existingSuperCup.name = genericSuperCupName(label);
    existingSuperCup.shortName = "Supercopa";
    return;
  }

  const openers = (top?.teamIds ?? []).slice(0, 2);
  if (openers.length < 2) return;
  const superCupId = `${countryCode.toLowerCase()}_supercopa`;
  for (const competition of competitions) {
    if (!competition.calendar || competition.format === "super_cup") continue;
    if (competition.id === top?.id || competition.format === "pure_knockout") {
      competition.calendar = {
        ...competition.calendar,
        startAfter: superCupId,
        startOffsetDays: 7,
      };
    }
  }
  competitions.unshift(
    superCupCompetition({
      id: superCupId,
      name: genericSuperCupName(label),
      shortName: "Supercopa",
      code: "SCN",
      teamIds: openers,
      calendarType: profile.calendarType,
      pyramidId,
      countryId: countryCode,
      territoryId: countryCode,
      startMonth: countryCode === "BRA" ? 1 : profile.startMonth,
      startDay: countryCode === "BRA" ? 15 : 1,
    }),
  );
}

function applyBrazilSeasonCalendar(
  competitions: DataPackCompetition[],
  calendarType: CalendarType,
  pyramidId: string,
): void {
  const serieA = competitions.find((competition) => competition.id === "bra_serie_a");
  const cup = competitions.find((competition) => competition.id === "bra_copa");
  if (serieA?.calendar) {
    serieA.calendar = {
      ...serieA.calendar,
      startMonth: 1,
      endMonth: 11,
      startAfter: "bra_supercopa",
      startOffsetDays: 7,
      startWeekday: "sunday",
      endWeek: "last",
      endWeekday: "sunday",
      endOffsetDays: -7,
      mondayMatches: 1,
      sundayLeadMin: 1,
      sundayLeadMax: 2,
      fridayOverflowMax: 3,
      lastRoundSameDay: true,
    };
  }
  for (const competition of competitions) {
    if (!competition.calendar || competition.format !== "league_round_robin") continue;
    if (competition.id === "bra_serie_a") continue;
    const lateStart = competition.id === "bra_serie_e" || competition.id === "bra_serie_f";
    competition.calendar = {
      ...competition.calendar,
      startMonth: lateStart ? 3 : 1,
      endMonth: 11,
      startAfter: "bra_supercopa",
      startOffsetDays: 7,
      startWeekday: "sunday",
      endWeek: "last",
      endWeekday: "sunday",
      endOffsetDays: -14,
      mondayMatches: 1,
      sundayLeadMin: 1,
      sundayLeadMax: 2,
      fridayOverflowMax: 3,
      lastRoundSameDay: true,
      ...(lateStart ? { startDate: "03-01" } : {}),
    };
  }
  if (cup?.calendar) {
    cup.calendar = {
      ...cup.calendar,
      startMonth: 1,
      endMonth: 11,
      startAfter: "bra_supercopa",
      startOffsetDays: 7,
      endWeek: "last",
      endWeekday: "sunday",
      endOffsetDays: 0,
      // 128 clubes: ida em fevereiro, abril e junho; voltas podem cair no mês
      // seguinte. Oitavas em agosto, quartas em setembro, semis em outubro e
      // final no último domingo de novembro.
      roundMonths: [2, 4, 6, 8, 9, 10, 11],
    };
  }
  const openers = (serieA?.teamIds ?? []).slice(0, 2);
  if (openers.length === 2) {
    competitions.unshift(
      superCupCompetition({
        id: "bra_supercopa",
        name: "Supercopa Nacional do Brasil",
        shortName: "Supercopa",
        code: "SCB",
        teamIds: openers,
        calendarType,
        pyramidId,
        countryId: "BRA",
        territoryId: "BRA",
      }),
    );
  }
}

export function listRegionScopesForCountry(countryCode: string): string[] {
  const density = densityForCountry(countryCode);
  return admin1ForCountry(countryCode, tierForCountry(countryCode), density.regions).map(
    (r) => `${countryCode}-${r.code}`,
  );
}

export function regionPackIdForScope(scope: string): string {
  const [country, region] = scope.split("-");
  if (!country || !region) return regionPackId(scope, "X");
  return regionPackId(country, region);
}
