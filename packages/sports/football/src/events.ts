// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ParticipantId, Rng } from "@stadion-engine/kernel";
import { samplePoisson } from "./poisson.js";
import { DEFAULT_FOOTBALL_TACTICS, normalizeTactics, type FootballTactics } from "./tactics.js";

export const FOOTBALL_EVENT_KINDS = ["chance", "shot", "goal", "yellowCard", "redCard"] as const;

export type FootballEventKind = (typeof FOOTBALL_EVENT_KINDS)[number];

export interface FootballMatchEvent {
  minute: number;
  kind: FootballEventKind;
  participantId: ParticipantId;
}

/** Minute weights favoring late first half and final 15 minutes. */
const MINUTE_WEIGHTS: number[] = (() => {
  const weights = Array.from({ length: 90 }, (_, index) => {
    const minute = index + 1;
    if (minute <= 15) return 0.85;
    if (minute <= 30) return 1;
    if (minute <= 45) return 1.15;
    if (minute <= 60) return 1;
    if (minute <= 75) return 1.05;
    return 1.25;
  });
  return weights;
})();

const MINUTE_WEIGHT_TOTAL = MINUTE_WEIGHTS.reduce((sum, weight) => sum + weight, 0);

function sampleMinute(rng: Rng): number {
  let roll = rng.next() * MINUTE_WEIGHT_TOTAL;
  for (let index = 0; index < MINUTE_WEIGHTS.length; index += 1) {
    roll -= MINUTE_WEIGHTS[index] ?? 0;
    if (roll <= 0) {
      return index + 1;
    }
  }
  return 90;
}

function pushTimedEvents(
  events: FootballMatchEvent[],
  count: number,
  kind: FootballEventKind,
  participantId: ParticipantId,
  rng: Rng,
): void {
  for (let i = 0; i < count; i += 1) {
    events.push({
      minute: sampleMinute(rng),
      kind,
      participantId,
    });
  }
}

function axisOffset(value: number): number {
  return (value - 50) / 50;
}

/**
 * Volume / discipline multipliers from tactics.
 * Kept modest so equal balanced sides stay near Level-1 event bands.
 */
export function computeEventRateModifiers(
  own: FootballTactics,
  opponent: FootballTactics,
): { shotRate: number; chanceRate: number; yellowRate: number; redRate: number } {
  const us = normalizeTactics(own);
  const them = normalizeTactics(opponent);
  const mentality = axisOffset(us.mentality);
  const pressing = axisOffset(us.pressing);
  const width = axisOffset(us.width);
  const vertical = axisOffset(us.verticalSpread);
  const ourLine = axisOffset(us.defensiveLine);
  const theirLine = axisOffset(them.defensiveLine);
  const theirPress = axisOffset(them.pressing);
  const theirVertical = axisOffset(them.verticalSpread);

  // Mentality + amplitudes create volume; stretched/wide opponents concede more.
  const shotRate = Math.max(
    0.55,
    Math.min(
      1.55,
      1 +
        0.22 * mentality +
        0.1 * width +
        0.12 * vertical +
        0.1 * theirLine +
        0.06 * theirPress +
        0.05 * theirVertical,
    ),
  );
  const chanceRate = Math.max(
    0.55,
    Math.min(1.55, shotRate * (1 + 0.05 * mentality + 0.04 * vertical - 0.03 * ourLine)),
  );
  // Pressing and high lines create fouls; ultra-attacking also risks cards.
  const yellowRate = Math.max(
    0.5,
    Math.min(1.8, 1 + 0.35 * pressing + 0.12 * ourLine + 0.08 * mentality),
  );
  const redRate = Math.max(0.4, Math.min(2.2, 1 + 0.45 * pressing + 0.15 * ourLine));

  return { shotRate, chanceRate, yellowRate, redRate };
}

export interface EventBuildInput {
  homeId: ParticipantId;
  awayId: ParticipantId;
  homeGoals: number;
  awayGoals: number;
  homeTactics?: FootballTactics;
  awayTactics?: FootballTactics;
  /** When false, ignore tactics (Level 1 event volume). */
  applyTactics?: boolean;
  /** Squad readiness multipliers (~1 = normal), dampen volume when fatigued. */
  homeReadiness?: number;
  awayReadiness?: number;
}

/**
 * Builds a chronological event list from scored goals plus supporting
 * chances/shots/cards. Counts are stochastic but driven only by `rng`.
 */
export function buildMatchEvents(input: EventBuildInput, rng: Rng): FootballMatchEvent[] {
  const events: FootballMatchEvent[] = [];
  const applyTactics = input.applyTactics === true;
  const homeTactics = normalizeTactics(input.homeTactics ?? DEFAULT_FOOTBALL_TACTICS);
  const awayTactics = normalizeTactics(input.awayTactics ?? DEFAULT_FOOTBALL_TACTICS);
  const homeMods = applyTactics
    ? computeEventRateModifiers(homeTactics, awayTactics)
    : { shotRate: 1, chanceRate: 1, yellowRate: 1, redRate: 1 };
  const awayMods = applyTactics
    ? computeEventRateModifiers(awayTactics, homeTactics)
    : { shotRate: 1, chanceRate: 1, yellowRate: 1, redRate: 1 };

  const homeReady = Math.max(0.7, Math.min(1.15, input.homeReadiness ?? 1));
  const awayReady = Math.max(0.7, Math.min(1.15, input.awayReadiness ?? 1));

  pushTimedEvents(events, input.homeGoals, "goal", input.homeId, rng);
  pushTimedEvents(events, input.awayGoals, "goal", input.awayId, rng);

  const homeShots = input.homeGoals + samplePoisson(3.2 * homeMods.shotRate * homeReady, rng);
  const awayShots = input.awayGoals + samplePoisson(3.2 * awayMods.shotRate * awayReady, rng);
  const homeChances = homeShots + samplePoisson(1.4 * homeMods.chanceRate * homeReady, rng);
  const awayChances = awayShots + samplePoisson(1.4 * awayMods.chanceRate * awayReady, rng);

  pushTimedEvents(events, homeChances, "chance", input.homeId, rng);
  pushTimedEvents(events, awayChances, "chance", input.awayId, rng);
  pushTimedEvents(events, homeShots, "shot", input.homeId, rng);
  pushTimedEvents(events, awayShots, "shot", input.awayId, rng);

  // Tired squads foul a bit more; fresh squads slightly fewer yellows.
  const homeDiscipline = Math.max(0.85, Math.min(1.2, 1.05 / homeReady));
  const awayDiscipline = Math.max(0.85, Math.min(1.2, 1.05 / awayReady));
  pushTimedEvents(
    events,
    samplePoisson(2.1 * homeMods.yellowRate * homeDiscipline, rng),
    "yellowCard",
    input.homeId,
    rng,
  );
  pushTimedEvents(
    events,
    samplePoisson(2.1 * awayMods.yellowRate * awayDiscipline, rng),
    "yellowCard",
    input.awayId,
    rng,
  );
  pushTimedEvents(
    events,
    samplePoisson(0.08 * homeMods.redRate, rng),
    "redCard",
    input.homeId,
    rng,
  );
  pushTimedEvents(
    events,
    samplePoisson(0.08 * awayMods.redRate, rng),
    "redCard",
    input.awayId,
    rng,
  );

  events.sort((a, b) => a.minute - b.minute || a.kind.localeCompare(b.kind));
  return events;
}
