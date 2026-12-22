// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackCompetition, DataPackSlotLink } from "@stadion-engine/data";
import {
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  TIE_BREAKERS,
  WORLD_PACK_ID,
} from "../constants.js";
import { buildClubs } from "../data/club-helper.js";
import { WORLD_COMP_ID, WORLD_LINK_ALLOCATIONS } from "../world-data.js";
import {
  assignStrategies,
  generateAthletesForTeams,
  graphicsForTeams,
  hashSeed,
  teamRowsFromClubs,
} from "./common.js";

export function buildWorldPack(seed = 1): DataPack {
  const totalTeams = WORLD_LINK_ALLOCATIONS.reduce((sum, a) => sum + a.slots, 0);
  const links: DataPackSlotLink[] = WORLD_LINK_ALLOCATIONS.map((alloc) => ({
    competitionId: WORLD_COMP_ID,
    targetType: "continental",
    targetScope: alloc.continent,
    slots: alloc.slots,
    mode: "qualification",
    source: { kind: "champion", competitionId: alloc.continentalCompId },
    initialResolution: "exports",
  }));

  const clubs = buildClubs(
    "world_cup",
    Array.from({ length: totalTeams }, (_, i) => {
      const alloc = WORLD_LINK_ALLOCATIONS[i % WORLD_LINK_ALLOCATIONS.length]!;
      return [
        `World Slot ${i + 1} (${alloc.continent})`,
        `W${alloc.continent}${i + 1}`,
        1 as const,
        8600 - i * 50,
        "World",
      ] as const;
    }),
  );

  let teams = teamRowsFromClubs(clubs, { territoryId: "WORLD", balanceScale: 2 });
  teams = assignStrategies(teams, hashSeed(WORLD_PACK_ID, seed));

  const competition: DataPackCompetition = {
    id: WORLD_COMP_ID,
    name: "World Clubs Cup",
    shortName: "World Clubs",
    code: "WCC",
    format: "league_cup_hybrid",
    legs: 1,
    teamIds: teams.map((t) => t.id),
    tieBreakers: [...TIE_BREAKERS],
    calendar: {
      type: "calendar_year",
      startMonth: 6,
      endMonth: 7,
      phases: [
        {
          type: "group_stage",
          name: "Fase de Grupos",
          order: 1,
          format: "groups",
          groupStage: {
            groupCount: 4,
            teamsPerGroup: 4,
            advancePerGroup: 2,
            format: "round_robin",
          },
          teamsQualify: 8,
          pointsCarryOver: false,
          tieBreakers: [...TIE_BREAKERS],
        },
        {
          type: "knockout",
          name: "Mata-mata",
          order: 2,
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
    pyramidId: "world:WORLD",
    territoryId: "WORLD",
  };

  const athletes = generateAthletesForTeams(teams, "english", hashSeed(WORLD_PACK_ID, seed, "ath"));

  const fallbackTeams: Record<string, typeof teams> = {};
  for (const link of links) {
    fallbackTeams[link.targetScope] = teams.slice(0, link.slots).map((team, index) => ({
      ...team,
      id: `fb_world_${link.targetScope.toLowerCase()}_${index + 1}`,
      name: `${link.targetScope} World Qualifier ${index + 1}`,
      shortName: `${link.targetScope} W${index + 1}`,
      canonicalId: `fb_world_${link.targetScope.toLowerCase()}_${index + 1}`,
    }));
  }

  return {
    manifest: {
      schemaVersion: 2,
      id: WORLD_PACK_ID,
      name: "Mundo",
      shortName: "Mundo",
      code: "WORLD",
      version: DEFAULT_WORLD_VERSION,
      type: "world",
      scope: { code: "WORLD", territoryId: "WORLD" },
      playable: true,
      standalone: true,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description:
        "Nível mundial (FIFA): copas globais de clubes alimentadas pelos campeões continentais.",
      links,
      fallbackTeams,
      exports: {
        ranking: teams.map((t) => t.id),
        champions: { [WORLD_COMP_ID]: teams[0]?.id ?? "" },
        rankingsByCompetition: { [WORLD_COMP_ID]: teams.map((t) => t.id) },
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
