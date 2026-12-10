// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  MatchEngine,
  MatchInput,
  MatchOutcome,
  ParticipantId,
  Rng,
} from "@stadion-engine/kernel";
import type { FootballMatchEvent } from "./events.js";
import { buildMatchEvents } from "./events.js";
import { samplePoisson } from "./poisson.js";
import type { FootballMatchSheet } from "./sheet.js";
import {
  applyTacticsToStrength,
  averageLineupReadiness,
  computeExpectedGoals,
  computeTeamStrength,
  DEFAULT_LEVEL1_PARAMS,
  type ExpectedGoals,
  type Level1Params,
} from "./strength.js";
import { DEFAULT_FOOTBALL_TACTICS, normalizeTactics, type FootballTactics } from "./tactics.js";

export interface FootballMatchResult extends MatchOutcome {
  expectedGoals: ExpectedGoals;
  events: FootballMatchEvent[];
  homeTactics: FootballTactics;
  awayTactics: FootballTactics;
}

function requireTwoParticipants(
  participants: readonly ParticipantId[],
): [ParticipantId, ParticipantId] {
  const home = participants[0];
  const away = participants[1];
  if (!home || !away || participants.length !== 2) {
    throw new Error("football match engine requires exactly two participants");
  }
  return [home, away];
}

function resolveWinner(
  homeId: ParticipantId,
  awayId: ParticipantId,
  homeGoals: number,
  awayGoals: number,
): ParticipantId | "draw" {
  if (homeGoals > awayGoals) return homeId;
  if (awayGoals > homeGoals) return awayId;
  return "draw";
}

function resolveSheetTactics(sheet: FootballMatchSheet): {
  homeTactics: FootballTactics;
  awayTactics: FootballTactics;
} {
  return {
    homeTactics: normalizeTactics(sheet.homeTactics ?? DEFAULT_FOOTBALL_TACTICS),
    awayTactics: normalizeTactics(sheet.awayTactics ?? DEFAULT_FOOTBALL_TACTICS),
  };
}

export function simulateFootballMatch(
  input: MatchInput<FootballMatchSheet>,
  rng: Rng,
  params: Level1Params = DEFAULT_LEVEL1_PARAMS,
  options: { applyTactics: boolean } = { applyTactics: false },
): FootballMatchResult {
  const [homeId, awayId] = requireTwoParticipants(input.participants);
  const { homeTactics, awayTactics } = resolveSheetTactics(input.sheet);

  const occasion = input.sheet.occasion ?? 0;
  let homeStrength = computeTeamStrength(input.sheet.home, { occasion });
  let awayStrength = computeTeamStrength(input.sheet.away, { occasion });
  if (options.applyTactics) {
    homeStrength = applyTacticsToStrength(
      homeStrength,
      homeTactics,
      input.sheet.homePreparation ?? 0,
    );
    awayStrength = applyTacticsToStrength(
      awayStrength,
      awayTactics,
      input.sheet.awayPreparation ?? 0,
    );
  }

  const expectedGoals = computeExpectedGoals(homeStrength, awayStrength, params);
  const homeGoals = samplePoisson(expectedGoals.home, rng);
  const awayGoals = samplePoisson(expectedGoals.away, rng);
  const events = buildMatchEvents(
    {
      homeId,
      awayId,
      homeGoals,
      awayGoals,
      homeTactics,
      awayTactics,
      applyTactics: options.applyTactics,
      homeReadiness: averageLineupReadiness(input.sheet.home, { occasion }),
      awayReadiness: averageLineupReadiness(input.sheet.away, { occasion }),
    },
    rng,
  );

  return {
    scores: {
      [homeId]: homeGoals,
      [awayId]: awayGoals,
    },
    winner: resolveWinner(homeId, awayId, homeGoals, awayGoals),
    expectedGoals,
    events,
    homeTactics,
    awayTactics,
  };
}

export function createFootballLevel1Engine(
  params: Level1Params = DEFAULT_LEVEL1_PARAMS,
): MatchEngine<FootballMatchSheet, FootballMatchResult> {
  return {
    id: "football-level-1",
    version: "0.2.0",
    simulate(input, rng) {
      return simulateFootballMatch(input, rng, params, { applyTactics: false });
    },
  };
}

/** Level 2: Poisson core + tactical λ modifiers + tactic-aware match events. */
export function createFootballLevel2Engine(
  params: Level1Params = DEFAULT_LEVEL1_PARAMS,
): MatchEngine<FootballMatchSheet, FootballMatchResult> {
  return {
    id: "football-level-2",
    version: "0.2.1",
    simulate(input, rng) {
      return simulateFootballMatch(input, rng, params, { applyTactics: true });
    },
  };
}
