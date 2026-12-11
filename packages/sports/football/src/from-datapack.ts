// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackCompetitionV1, DataPackV1 } from "@stadion-engine/data";
import {
  athleteId,
  competitionId,
  participantId,
  type Athlete,
  type Competition,
  type CrestAsset,
  type Participant,
  type TieBreakCriterion,
} from "@stadion-engine/kernel";
import { createDefaultFootballAttributes, type FootballAttributes } from "./attributes.js";
import type { FootballUniverse } from "./generate.js";

function attributesFromRow(row: Record<string, number>): FootballAttributes {
  const defaults = createDefaultFootballAttributes(10);
  return {
    finishing: row.finishing ?? defaults.finishing,
    shooting: row.shooting ?? defaults.shooting,
    passing: row.passing ?? defaults.passing,
    tackling: row.tackling ?? defaults.tackling,
    positioning: row.positioning ?? defaults.positioning,
    pace: row.pace ?? defaults.pace,
    stamina: row.stamina ?? defaults.stamina,
  };
}

const ALLOWED_TIE_BREAKERS = new Set<TieBreakCriterion>([
  "points",
  "scoreDifference",
  "scoreFor",
  "headToHead",
  "participantName",
]);

function competitionFromPack(source: DataPackCompetitionV1): Competition {
  const tieBreakers = source.tieBreakers.filter((value): value is TieBreakCriterion =>
    ALLOWED_TIE_BREAKERS.has(value as TieBreakCriterion),
  );

  return {
    id: competitionId(source.id),
    name: source.name,
    format:
      source.format === "knockout"
        ? { kind: "knockout", legs: source.legs }
        : { kind: "roundRobin", legs: source.legs },
    participantIds: source.teamIds.map((id) => participantId(id)),
    tieBreakers:
      tieBreakers.length > 0
        ? tieBreakers
        : ["points", "scoreDifference", "scoreFor", "headToHead", "participantName"],
    ...(source.tier === undefined ? {} : { tier: source.tier }),
    ...(source.promotionSlots === undefined ? {} : { promotionSlots: source.promotionSlots }),
    ...(source.relegationSlots === undefined ? {} : { relegationSlots: source.relegationSlots }),
    ...(source.logo === undefined ? {} : { logo: source.logo as CrestAsset }),
  };
}

/** Converts a validated football Data Pack into a playable universe (all competitions). */
export function footballUniverseFromDataPack(
  pack: DataPackV1,
  options?: { seasonYear?: number; competitionId?: string },
): FootballUniverse {
  if (pack.manifest.sport !== "football") {
    throw new Error(`Expected football pack, got "${pack.manifest.sport}"`);
  }

  const seasonYear = options?.seasonYear ?? 2026;
  if (pack.competitions.length === 0) {
    throw new Error("Data Pack has no competitions");
  }

  const athletes: Record<string, Athlete<FootballAttributes>> = {};
  const participants: Participant[] = pack.teams.map((team) => {
    const squadIds = pack.athletes
      .filter((athlete) => athlete.teamId === team.id)
      .map((athlete) => athleteId(athlete.id));

    return {
      id: participantId(team.id),
      name: team.name,
      reputation: team.reputation,
      squad: squadIds,
      defaultStrategyId: team.strategyId,
      finances: {
        balance: team.balance,
        transferBudget: team.transferBudget,
        wageBudget: team.wageBudget,
      },
    };
  });

  for (const row of pack.athletes) {
    athletes[row.id] = {
      id: athleteId(row.id),
      name: row.name,
      birthDate: row.birthDate,
      positions: row.positions,
      attributes: attributesFromRow(row.attributes),
      currentAbility: row.currentAbility,
      potentialAbility: row.potentialAbility,
      contract: {
        participantId: participantId(row.teamId),
        wage: row.wage,
        expiresOn: row.contractExpires,
      },
      form: 1,
      fatigue: 0,
      injuryDaysRemaining: 0,
      consistency: 50,
      bigGame: 50,
    };
  }

  let competitions = pack.competitions.map(competitionFromPack);
  // Optional filter: keep only the named competition (legacy single-league import).
  if (options?.competitionId) {
    const selected = competitions.find((competition) => competition.id === options.competitionId);
    if (!selected) {
      throw new Error(`Data Pack has no competition "${options.competitionId}"`);
    }
    competitions = [selected];
  }

  return {
    seasonYear,
    participants,
    athletes,
    competitions,
  };
}
