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
import { TIER_DENSITY, densityTierFor } from "../geo/tiers.js";
import type { ContinentCode, CultureId } from "../types.js";
import {
  assignStrategies,
  generateAthletesForTeams,
  graphicsForTeams,
  hashSeed,
  teamRowsFromClubs,
} from "./common.js";

const CONTINENT_CULTURE: Record<ContinentCode, CultureId> = {
  SA: "hispanic_latam",
  EU: "english",
  NA: "english",
  AS: "arabic",
  AF: "west_african",
  OC: "english",
};

function countryLinksForContinent(continent: ContinentCode): DataPackSlotLink[] {
  const def = CONTINENTAL_BY_CODE.get(continent);
  if (!def) return [];
  return RESOLVED_COUNTRY_PACKS.filter((c) => c.continent === continent)
    .filter((c) => {
      const slots =
        c.continentalSlots > 0
          ? c.continentalSlots
          : TIER_DENSITY[densityTierFor(c.code)].continentalSlots;
      return slots > 0;
    })
    .map((country) => {
      const slots =
        country.continentalSlots > 0
          ? country.continentalSlots
          : TIER_DENSITY[densityTierFor(country.code)].continentalSlots;
      return {
        competitionId: def.competition.id,
        targetType: "country" as const,
        targetScope: country.code,
        slots: Math.min(slots, continent === "EU" ? 4 : 3),
        mode: "qualification" as const,
        source: { kind: "ranking" as const, competitionId: country.div1.id, offset: 0 },
        initialResolution: "exports" as const,
      };
    });
}

export function buildContinentalPack(continentCode: ContinentCode, seed = 1): DataPack {
  const def = CONTINENTAL_BY_CODE.get(continentCode);
  if (!def) throw new Error(`Unknown continent: ${continentCode}`);

  const packId = continentalPackId(continentCode);
  const links = countryLinksForContinent(continentCode);

  const placeholderClubs = buildClubs(
    `cont_${continentCode.toLowerCase()}`,
    Array.from({ length: def.totalTeams }, (_, i) => {
      const country = links[i % Math.max(1, links.length)];
      const label = country?.targetScope ?? continentCode;
      return [
        `${def.shortName} Slot ${i + 1} (${label})`,
        `${label}${i + 1}`,
        1 as const,
        7800 - i * 40,
        def.name,
      ] as const;
    }),
  );

  let teams = teamRowsFromClubs(placeholderClubs, {
    territoryId: `cont_${continentCode}`,
    balanceScale: 1.4,
  });
  teams = assignStrategies(teams, hashSeed(packId, seed));

  const competition: DataPackCompetition = {
    id: def.competition.id,
    name: def.competition.name,
    shortName: def.competition.shortName,
    code: def.competition.code,
    format: def.groupCount ? "league_cup_hybrid" : "pure_knockout",
    legs: def.legs,
    teamIds: teams.map((t) => t.id),
    tieBreakers: [...TIE_BREAKERS],
    calendar: {
      type: def.calendarType,
      startMonth: def.startMonth,
      endMonth: def.endMonth,
      phases: def.groupCount
        ? [
            {
              type: "group_stage",
              name: "Group Stage",
              order: 1,
              format: "groups",
              groupStage: {
                groupCount: def.groupCount,
                teamsPerGroup: def.teamsPerGroup ?? 4,
                advancePerGroup: def.advancePerGroup ?? 2,
                format: "round_robin",
              },
              teamsQualify: (def.groupCount ?? 4) * (def.advancePerGroup ?? 2),
              pointsCarryOver: false,
              tieBreakers: [...TIE_BREAKERS],
            },
            {
              type: "knockout",
              name: "Knockout",
              order: 2,
              format: "knockout",
              knockoutRounds: [
                { round: "round_of_16", teams: 16, twoLegged: def.legs === 2 },
                { round: "quarter", teams: 8, twoLegged: def.legs === 2 },
                { round: "semi", teams: 4, twoLegged: def.legs === 2 },
                { round: "final", teams: 2, twoLegged: def.legs === 2 },
              ],
              teamsQualify: 1,
              pointsCarryOver: false,
              tieBreakers: [...TIE_BREAKERS],
            },
          ]
        : [
            {
              type: "knockout",
              name: "Knockout",
              order: 1,
              format: "knockout",
              knockoutRounds: [
                { round: "quarter", teams: 8, twoLegged: false },
                { round: "semi", teams: 4, twoLegged: false },
                { round: "final", teams: 2, twoLegged: false },
              ],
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
      name: `${link.targetScope} Continental Qualifier ${index + 1}`,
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
