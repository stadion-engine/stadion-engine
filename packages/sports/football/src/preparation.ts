// SPDX-License-Identifier: AGPL-3.0-or-later
import { clampTacticAxis, normalizeTactics, type FootballTactics } from "./tactics.js";

export interface IdealTacticsContext {
  opponentTactics: FootballTactics;
  /** True when computing the ideal for the home side. */
  isHome: boolean;
  ownReputation: number;
  opponentReputation: number;
}

const AXIS_KEYS = [
  "mentality",
  "pressing",
  "defensiveLine",
  "width",
  "verticalSpread",
] as const satisfies readonly (keyof FootballTactics)[];

/** Soft blend toward a target (weight on the pull value). */
function blend(base: number, pull: number, weight: number): number {
  return base * (1 - weight) + pull * weight;
}

/**
 * Contextual “ideal” setup for a match: mirror / counter the opponent,
 * nudged by venue and reputation gap.
 */
export function computeIdealTactics(ctx: IdealTacticsContext): FootballTactics {
  const them = normalizeTactics(ctx.opponentTactics);
  const repGap = clampTacticAxis(ctx.ownReputation) - clampTacticAxis(ctx.opponentReputation);
  // Favorites (~+rep) push a bit more; underdogs stay cautious/compact.
  const favoriteNudge = Math.max(-12, Math.min(12, repGap * 0.35));
  const homeNudge = ctx.isHome ? 6 : -3;

  const mentality = blend(100 - them.mentality, 50, 0.35) + homeNudge + favoriteNudge;
  const pressing = blend(them.pressing, 50, 0.25);
  const defensiveLine = blend(100 - them.defensiveLine, 50, 0.4) + homeNudge * 0.5;
  const width = blend(them.width, 50, 0.2);
  const verticalSpread = blend(100 - them.verticalSpread, 50, 0.35) - favoriteNudge * 0.25;

  return normalizeTactics({
    mentality,
    pressing,
    defensiveLine,
    width,
    verticalSpread,
  });
}

/** Mean normalized distance across all tactic axes (0 = identical, ~1 = opposite). */
export function tacticsAxisDistance(chosen: FootballTactics, ideal: FootballTactics): number {
  const a = normalizeTactics(chosen);
  const b = normalizeTactics(ideal);
  let sum = 0;
  for (const key of AXIS_KEYS) {
    sum += Math.abs(a[key] - b[key]) / 100;
  }
  return sum / AXIS_KEYS.length;
}

/**
 * Preparation quality 0–1 from proximity to the ideal setup.
 * Distance beyond ~0.55 saturates at 0.
 */
export function preparationScore(chosen: FootballTactics, ideal: FootballTactics): number {
  const distance = tacticsAxisDistance(chosen, ideal);
  return Math.max(0, Math.min(1, 1 - distance / 0.55));
}

/** Positive-only performance multiplier from preparation (1.00 … 1.08). */
export function preparationFactor(score: number): number {
  const prep = Math.max(0, Math.min(1, score));
  return 1 + 0.08 * prep;
}

export function preparationFactorFromTactics(
  chosen: FootballTactics,
  ideal: FootballTactics,
): number {
  return preparationFactor(preparationScore(chosen, ideal));
}
