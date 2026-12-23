// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackCompetition, DataPackSlotLink } from "@stadion-engine/data";
import { CONTINENT_DEFS } from "../atlas-data.js";
import { CONTINENTAL_BY_CODE } from "../continental-data.js";
import {
  continentalPackId,
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  TIE_BREAKERS,
} from "../constants.js";
import { buildClubs } from "../data/club-helper.js";
import { RESOLVED_COUNTRY_PACKS } from "../geo/countries.js";
import { densityForCountry } from "../geo/density-for-country.js";
import type { ContinentCode, CultureId } from "../types.js";
import {
  assignStrategies,
  generateAthletesForTeams,
  graphicsForTeams,
  hashSeed,
  teamRowsFromClubs,
} from "./common.js";
import { buildCountryPack } from "./country.js";

const CONTINENT_CULTURE: Record<ContinentCode, CultureId> = {
  SA: "hispanic_latam",
  EU: "english",
  NA: "english",
  AS: "arabic",
  AF: "west_african",
  OC: "english",
};

/** Group-stage places by country, of the main South American club competition. */
const SOUTH_AMERICA_SLOTS: Readonly<Record<string, number>> = {
  BRA: 7,
  ARG: 6,
  COL: 3,
  CHI: 2,
  URU: 2,
  PAR: 2,
  ECU: 2,
  PER: 2,
  BOL: 2,
  VEN: 2,
  GUY: 1,
  SUR: 1,
};

function countryLinksForContinent(continent: ContinentCode): DataPackSlotLink[] {
  const def = CONTINENTAL_BY_CODE.get(continent);
  if (!def) return [];
  return RESOLVED_COUNTRY_PACKS.filter((c) => c.continent === continent)
    .filter((c) => {
      const slots =
        c.continentalSlots > 0 ? c.continentalSlots : densityForCountry(c.code).continentalSlots;
      return slots > 0;
    })
    .map((country) => {
      const slots =
        country.continentalSlots > 0
          ? country.continentalSlots
          : densityForCountry(country.code).continentalSlots;
      return {
        competitionId: def.competition.id,
        targetType: "country" as const,
        targetScope: country.code,
        slots:
          continent === "SA" && SOUTH_AMERICA_SLOTS[country.code] !== undefined
            ? SOUTH_AMERICA_SLOTS[country.code]!
            : Math.min(slots, continent === "EU" ? 4 : 3),
        mode: "qualification" as const,
        source: { kind: "ranking" as const, competitionId: country.div1.id, offset: 0 },
        initialResolution: "exports" as const,
      };
    })
    .sort((a, b) => {
      const densA = densityForCountry(a.targetScope);
      const densB = densityForCountry(b.targetScope);
      return densB.countryDiv1 - densA.countryDiv1 || a.targetScope.localeCompare(b.targetScope);
    });
}

/** Knockout bracket that starts at the first power-of-two round for `qualified` teams. */
function knockoutRoundsForQualifiers(
  qualified: number,
  twoLegged: boolean,
): Array<{
  round: "round_of_16" | "quarter" | "semi" | "final";
  teams: number;
  twoLegged: boolean;
}> {
  const rounds: Array<{
    round: "round_of_16" | "quarter" | "semi" | "final";
    teams: number;
    twoLegged: boolean;
  }> = [];
  if (qualified >= 16) rounds.push({ round: "round_of_16", teams: 16, twoLegged });
  if (qualified >= 8) rounds.push({ round: "quarter", teams: 8, twoLegged });
  if (qualified >= 4) rounds.push({ round: "semi", teams: 4, twoLegged });
  rounds.push({ round: "final", teams: 2, twoLegged: false });
  return rounds;
}

/**
 * Seed the continental field with top national city-clubs (by Div. 1 ranking),
 * not competition-named placeholders like "Copa América Sul Slot N".
 */
function continentalEntryClubs(
  continentCode: ContinentCode,
  links: readonly DataPackSlotLink[],
  totalTeams: number,
  seed: number,
) {
  const picked: Array<{
    name: string;
    shortName: string;
    reputation: number;
    countryCode: string;
  }> = [];
  const usedNames = new Set<string>();

  const orderedLinks = [...links].sort((a, b) => {
    const densA = densityForCountry(a.targetScope);
    const densB = densityForCountry(b.targetScope);
    return densB.countryDiv1 - densA.countryDiv1 || a.targetScope.localeCompare(b.targetScope);
  });

  for (const link of orderedLinks) {
    if (picked.length >= totalTeams) break;
    const countryPack = buildCountryPack(link.targetScope, seed);
    const div1 = countryPack.competitions.find((c) => !c.isCup && (c.tier ?? 1) === 1);
    const teamIds = div1?.teamIds ?? countryPack.teams.map((t) => t.id);
    const byId = new Map(countryPack.teams.map((t) => [t.id, t]));
    let taken = 0;
    for (const teamId of teamIds) {
      if (picked.length >= totalTeams || taken >= link.slots) break;
      const team = byId.get(teamId);
      if (!team) continue;
      const key = team.name.toLowerCase();
      if (usedNames.has(key)) continue;
      usedNames.add(key);
      picked.push({
        name: team.name,
        shortName: team.shortName || team.name,
        reputation: team.reputation,
        countryCode: link.targetScope,
      });
      taken += 1;
    }
  }

  // Top up round-robin if links didn't fill the bracket.
  let guard = 0;
  while (picked.length < totalTeams && orderedLinks.length > 0 && guard < 10_000) {
    guard += 1;
    const link = orderedLinks[picked.length % orderedLinks.length]!;
    const n = picked.length + 1;
    const label = `${link.targetScope} Q${n}`;
    if (usedNames.has(label.toLowerCase())) continue;
    usedNames.add(label.toLowerCase());
    picked.push({
      name: label,
      shortName: label,
      reputation: 5200 - picked.length * 20,
      countryCode: link.targetScope,
    });
  }

  return buildClubs(
    `cont_${continentCode.toLowerCase()}`,
    picked
      .slice(0, totalTeams)
      .map(
        (entry) =>
          [entry.name, entry.shortName, 1 as const, entry.reputation, entry.countryCode] as const,
      ),
  );
}

export function buildContinentalPack(continentCode: ContinentCode, seed = 1): DataPack {
  const def = CONTINENTAL_BY_CODE.get(continentCode);
  if (!def) throw new Error(`Unknown continent: ${continentCode}`);

  const packId = continentalPackId(continentCode);
  const links = countryLinksForContinent(continentCode);
  const entryClubs = continentalEntryClubs(continentCode, links, def.totalTeams, seed);

  let teams = teamRowsFromClubs(entryClubs, {
    territoryId: `cont_${continentCode}`,
    balanceScale: 1.4,
  }).map((team, idx) => {
    const club = entryClubs[idx];
    return club?.regionName
      ? { ...team, countryId: club.regionName, territoryId: club.regionName }
      : team;
  });
  teams = assignStrategies(teams, hashSeed(packId, seed));

  const competition: DataPackCompetition = {
    id: def.competition.id,
    name: def.competition.name,
    shortName: def.competition.shortName,
    code: def.competition.code,
    format: "league_cup_hybrid",
    legs: def.legs,
    teamIds: teams.map((t) => t.id),
    tieBreakers: [...TIE_BREAKERS],
    calendar: {
      type: def.calendarType,
      startMonth: def.startMonth,
      endMonth: def.endMonth,
      phases:
        continentCode === "EU"
          ? [
              {
                type: "regular_season" as const,
                name: "Fase de Liga",
                order: 1,
                format: "league_phase" as const,
                matchesPerTeam: 8,
                teamsQualify: 24,
                pointsCarryOver: false,
                tieBreakers: [...TIE_BREAKERS],
              },
              {
                type: "playoff_championship" as const,
                name: "Repescagem",
                order: 2,
                format: "playoff_range" as const,
                teamsQualify: 8,
                pointsCarryOver: false,
                tieBreakers: [...TIE_BREAKERS],
              },
              {
                type: "knockout" as const,
                name: "Mata-mata",
                order: 3,
                format: "merge_knockout" as const,
                knockoutRounds: knockoutRoundsForQualifiers(16, true),
                teamsQualify: 1,
                pointsCarryOver: false,
                tieBreakers: [...TIE_BREAKERS],
              },
            ]
          : continentCode === "NA"
            ? [
                {
                  type: "knockout" as const,
                  name: "Primeira Rodada",
                  order: 1,
                  format: "preliminary_knockout" as const,
                  teamsQualify: 11,
                  pointsCarryOver: false,
                  tieBreakers: [...TIE_BREAKERS],
                },
                {
                  type: "knockout" as const,
                  name: "Mata-mata",
                  order: 2,
                  format: "seeded_knockout" as const,
                  knockoutRounds: knockoutRoundsForQualifiers(16, true),
                  teamsQualify: 1,
                  pointsCarryOver: false,
                  tieBreakers: [...TIE_BREAKERS],
                },
              ]
            : def.groupCount
              ? (() => {
                  const advance = (def.groupCount ?? 4) * (def.advancePerGroup ?? 2);
                  return [
                    {
                      type: "group_stage" as const,
                      name: "Fase de Grupos",
                      order: 1,
                      format:
                        continentCode === "AS"
                          ? ("regional_leagues" as const)
                          : ("groups" as const),
                      ...(continentCode === "AS" ? { matchesPerTeam: 8 } : {}),
                      groupStage: {
                        groupCount: def.groupCount!,
                        teamsPerGroup: def.teamsPerGroup ?? 4,
                        advancePerGroup: def.advancePerGroup ?? 2,
                        format: "round_robin" as const,
                      },
                      teamsQualify: advance,
                      pointsCarryOver: false,
                      tieBreakers: [...TIE_BREAKERS],
                    },
                    {
                      type: "knockout" as const,
                      name: "Mata-mata",
                      order: 2,
                      format: "knockout" as const,
                      knockoutRounds: knockoutRoundsForQualifiers(advance, def.legs === 2),
                      teamsQualify: 1,
                      pointsCarryOver: false,
                      tieBreakers: [...TIE_BREAKERS],
                    },
                  ];
                })()
              : [
                  {
                    type: "knockout" as const,
                    name: "Mata-mata",
                    order: 1,
                    format: "knockout" as const,
                    knockoutRounds: knockoutRoundsForQualifiers(def.totalTeams, false),
                    teamsQualify: 1,
                    pointsCarryOver: false,
                    tieBreakers: [...TIE_BREAKERS],
                  },
                ],
    },
    pyramidId: `continental:${continentCode}`,
    territoryId: `cont_${continentCode}`,
  };

  const culture = CONTINENT_CULTURE[continentCode];
  const athletes = generateAthletesForTeams(teams, culture, hashSeed(packId, seed, "ath"));

  const fallbackTeams: Record<string, typeof teams> = {};
  for (const link of links) {
    fallbackTeams[link.targetScope] = teams.slice(0, link.slots).map((team, index) => ({
      ...team,
      id: `fb_${continentCode.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
      name: `${link.targetScope} Q${index + 1}`,
      shortName: `${link.targetScope} Q${index + 1}`,
      canonicalId: `fb_${continentCode.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
    }));
  }

  const geo = CONTINENT_DEFS.find((c) => c.code === continentCode);

  return {
    manifest: {
      schemaVersion: 2,
      id: packId,
      name: geo?.name ?? def.name,
      shortName: geo?.shortName ?? def.shortName,
      code: continentCode,
      version: DEFAULT_WORLD_VERSION,
      type: "continental",
      scope: {
        code: continentCode,
        continentCode,
        territoryId: `cont_${continentCode}`,
        parentScope: "WORLD",
      },
      playable: true,
      standalone: true,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description: `Nível continental (${geo?.name ?? continentCode}): ${def.competition.name}.`,
      links,
      fallbackTeams,
      exports: {
        ranking: teams.map((t) => t.id),
        champions: { [def.competition.id]: teams[0]?.id ?? "" },
        rankingsByCompetition: { [def.competition.id]: teams.map((t) => t.id) },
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
    competitions: [competition],
    graphics: graphicsForTeams(teams),
  };
}
