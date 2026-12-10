// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  MatchEngine,
  MatchInput,
  MatchOutcome,
  ParticipantId,
  Rng,
} from "@stadion-engine/kernel";
import type { FootballMatchEvent } from "./events.js";
import {
  placeLineupOnPitch,
  PITCH_LENGTH,
  PITCH_WIDTH,
  shapePlayersForBall,
  type PitchPlayer,
} from "./pitch.js";
import type { FootballMatchSheet } from "./sheet.js";
import {
  applyTacticsToStrength,
  averageLineupReadiness,
  computeTeamStrength,
  DEFAULT_LEVEL1_PARAMS,
  type Level1Params,
  type TeamStrength,
} from "./strength.js";
import { DEFAULT_FOOTBALL_TACTICS, normalizeTactics, type FootballTactics } from "./tactics.js";

export interface PitchFrame {
  minute: number;
  ballX: number;
  ballY: number;
  possession: "home" | "away";
  phase: "buildup" | "progress" | "final";
  homeScore: number;
  awayScore: number;
  players: PitchPlayer[];
}

export interface FootballTickMatchResult extends MatchOutcome {
  frames: PitchFrame[];
  kickoffPlayers: PitchPlayer[];
  events: FootballMatchEvent[];
  homeTactics: FootballTactics;
  awayTactics: FootballTactics;
  engineId: "football-level-3";
}

function requireTwoParticipants(
  participants: readonly ParticipantId[],
): [ParticipantId, ParticipantId] {
  const home = participants[0];
  const away = participants[1];
  if (!home || !away || participants.length !== 2) {
    throw new Error("football level-3 engine requires exactly two participants");
  }
  return [home, away];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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

function axisOffset(value: number): number {
  return (value - 50) / 50;
}

export type PossessionPhase = "buildup" | "progress" | "final";

/** Own third → buildup, middle → progress, attacking third → final. */
export function possessionPhase(possession: "home" | "away", ballX: number): PossessionPhase {
  const third = PITCH_LENGTH / 3;
  if (possession === "home") {
    if (ballX < third) return "buildup";
    if (ballX < third * 2) return "progress";
    return "final";
  }
  if (ballX > third * 2) return "buildup";
  if (ballX > third) return "progress";
  return "final";
}

function resetKickoff(rng: Rng): {
  ballX: number;
  ballY: number;
  possession: "home" | "away";
} {
  return {
    ballX: PITCH_LENGTH / 2,
    ballY: PITCH_WIDTH / 2,
    possession: rng.next() < 0.5 ? "home" : "away",
  };
}

/**
 * Level 3: minute ticks with phased possession (buildup → progress → final third),
 * progressive ball advance, and chance/shot/goal attempts shaped by tactics,
 * readiness, and occasion-aware strength.
 */
export function createFootballLevel3Engine(
  params: Level1Params = DEFAULT_LEVEL1_PARAMS,
): MatchEngine<FootballMatchSheet, FootballTickMatchResult> {
  return {
    id: "football-level-3",
    version: "0.3.0",
    simulate(input: MatchInput<FootballMatchSheet>, rng: Rng): FootballTickMatchResult {
      const [homeId, awayId] = requireTwoParticipants(input.participants);
      const homeTactics = normalizeTactics(input.sheet.homeTactics ?? DEFAULT_FOOTBALL_TACTICS);
      const awayTactics = normalizeTactics(input.sheet.awayTactics ?? DEFAULT_FOOTBALL_TACTICS);

      const occasion = input.sheet.occasion ?? 0;
      const homeStrength = applyTacticsToStrength(
        computeTeamStrength(input.sheet.home, { occasion }),
        homeTactics,
        input.sheet.homePreparation ?? 0,
      );
      const awayStrength = applyTacticsToStrength(
        computeTeamStrength(input.sheet.away, { occasion }),
        awayTactics,
        input.sheet.awayPreparation ?? 0,
      );
      const homeReady = averageLineupReadiness(input.sheet.home, { occasion });
      const awayReady = averageLineupReadiness(input.sheet.away, { occasion });

      const homeLambda =
        params.gBase *
        Math.exp(params.k * (homeStrength.atk - awayStrength.def)) *
        params.homeAdvantage;
      const awayLambda =
        (params.gBase * Math.exp(params.k * (awayStrength.atk - homeStrength.def))) /
        params.homeAdvantage;

      // Per-minute chance attempt rates (scaled so 90 ticks ≈ λ goals * attempts).
      const homeChanceRate = (homeLambda / 90) * homeReady;
      const awayChanceRate = (awayLambda / 90) * awayReady;

      const kickoffPlayers = [
        ...placeLineupOnPitch(input.sheet.home, "home"),
        ...placeLineupOnPitch(input.sheet.away, "away"),
      ];

      let { ballX, ballY, possession } = resetKickoff(rng);
      // First kickoff slightly home-favored like L1 H.
      if (rng.next() < 0.55) possession = "home";

      let homeScore = 0;
      let awayScore = 0;
      const frames: PitchFrame[] = [];
      const events: FootballMatchEvent[] = [];

      for (let minute = 1; minute <= 90; minute += 1) {
        const phase = possessionPhase(possession, ballX);
        const onBallTactics = possession === "home" ? homeTactics : awayTactics;
        const offBallTactics = possession === "home" ? awayTactics : homeTactics;
        const onBallStrength: TeamStrength = possession === "home" ? homeStrength : awayStrength;
        const offBallStrength: TeamStrength = possession === "home" ? awayStrength : homeStrength;
        const onBallId = possession === "home" ? homeId : awayId;
        const chanceRate = possession === "home" ? homeChanceRate : awayChanceRate;

        // Turnover: opponent press vs possession hold (atk edge).
        const press = axisOffset(offBallTactics.pressing);
        const holdEdge = onBallStrength.atk - offBallStrength.def;
        const turnoverChance = clamp(0.14 + press * 0.08 - holdEdge * 0.03, 0.06, 0.32);
        if (rng.next() < turnoverChance) {
          possession = possession === "home" ? "away" : "home";
          // Loose ball stays roughly where it was.
          ballY = clamp(ballY + (rng.next() - 0.5) * 6, 4, PITCH_WIDTH - 4);
        } else {
          // Progressive advance by phase.
          const attackDir = possession === "home" ? 1 : -1;
          const mentality = axisOffset(onBallTactics.mentality);
          const width = axisOffset(onBallTactics.width);
          const vertical = axisOffset(onBallTactics.verticalSpread);
          const line = axisOffset(onBallTactics.defensiveLine);

          const baseAdvance =
            phase === "buildup"
              ? 2.2 + rng.next() * 3.5 + mentality * 0.8 + vertical * 0.35
              : phase === "progress"
                ? 3.5 + rng.next() * 5.5 + mentality * 1.4 + width * 0.6 + vertical * 0.5
                : // Final third: slower carry, more lateral, set up a chance.
                  1.2 + rng.next() * 2.8 + mentality * 0.5 + vertical * 0.25;

          // High defensive line from the attacker pushes higher; opponent low block slows.
          const advance = baseAdvance + line * 0.5 - axisOffset(offBallTactics.defensiveLine) * 0.4;

          ballX = clamp(ballX + attackDir * advance, 4, PITCH_LENGTH - 4);
          ballY = clamp(
            ballY + (rng.next() - 0.5) * (6 + Math.abs(width) * 4 + (phase === "final" ? 3 : 0)),
            4,
            PITCH_WIDTH - 4,
          );

          const nowPhase = possessionPhase(possession, ballX);
          if (nowPhase === "final") {
            // Chance ladder: chance → shot → goal.
            const attemptBoost = 1.4 + mentality * 0.25 + width * 0.12 + vertical * 0.14;
            if (rng.next() < chanceRate * attemptBoost) {
              events.push({ minute, kind: "chance", participantId: onBallId });
              const shotProb = 0.55 + mentality * 0.08;
              if (rng.next() < shotProb) {
                events.push({ minute, kind: "shot", participantId: onBallId });
                const conversion =
                  0.22 + clamp((onBallStrength.atk - offBallStrength.def) * 0.04, -0.08, 0.12);
                if (rng.next() < conversion) {
                  events.push({ minute, kind: "goal", participantId: onBallId });
                  if (possession === "home") homeScore += 1;
                  else awayScore += 1;
                  const restart = resetKickoff(rng);
                  ballX = restart.ballX;
                  ballY = restart.ballY;
                  possession = restart.possession;
                }
              }
            }
          }

          // Pressing sides pick up occasional yellows.
          if (rng.next() < 0.012 + press * 0.01) {
            const fouler = possession === "home" ? awayId : homeId;
            events.push({ minute, kind: "yellowCard", participantId: fouler });
          }
        }

        const framePhase = possessionPhase(possession, ballX);
        frames.push({
          minute,
          ballX,
          ballY,
          possession,
          phase: framePhase,
          homeScore,
          awayScore,
          players: shapePlayersForBall(kickoffPlayers, ballX, ballY, possession),
        });
      }

      events.sort((a, b) => a.minute - b.minute || a.kind.localeCompare(b.kind));

      return {
        scores: {
          [homeId]: homeScore,
          [awayId]: awayScore,
        },
        winner: resolveWinner(homeId, awayId, homeScore, awayScore),
        frames,
        kickoffPlayers,
        events,
        homeTactics,
        awayTactics,
        engineId: "football-level-3",
      };
    },
  };
}
