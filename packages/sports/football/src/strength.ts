// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ATTACK_SECTOR_WEIGHT,
  DEFENSE_SECTOR_WEIGHT,
  type FootballAttributes,
} from "./attributes.js";
import { hiddenReadinessFactor } from "./hidden.js";
import type { FootballLineupPlayer } from "./sheet.js";
import {
  computeTacticalModifiers,
  DEFAULT_FOOTBALL_TACTICS,
  normalizeTactics,
  type FootballTactics,
} from "./tactics.js";

export interface StrengthOptions {
  /** Big-occasion intensity 0–1. */
  occasion?: number;
}

function playerReadiness(player: FootballLineupPlayer, occasion: number): number {
  const form = player.form ?? 1;
  const fatigue = Math.max(0, Math.min(100, player.fatigue ?? 0));
  const freshness = 1 - (fatigue / 100) * 0.25;
  const base = form * freshness;
  return base * hiddenReadinessFactor(player.consistency, player.bigGame, occasion);
}

function attackRaw(attributes: FootballAttributes): number {
  return attributes.finishing * 0.45 + attributes.shooting * 0.35 + attributes.passing * 0.2;
}

function defenseRaw(attributes: FootballAttributes): number {
  return attributes.tackling * 0.45 + attributes.positioning * 0.4 + attributes.pace * 0.15;
}

export interface TeamStrength {
  atk: number;
  def: number;
}

/** Weighted attack/defense ratings from the starting eleven. */
export function computeTeamStrength(
  lineup: readonly FootballLineupPlayer[],
  options: StrengthOptions = {},
): TeamStrength {
  if (lineup.length === 0) {
    return { atk: 0, def: 0 };
  }

  const occasion = options.occasion ?? 0;
  let atkSum = 0;
  let atkWeight = 0;
  let defSum = 0;
  let defWeight = 0;

  for (const player of lineup) {
    const readiness = playerReadiness(player, occasion);
    const attackWeight = ATTACK_SECTOR_WEIGHT[player.position];
    const defenseWeight = DEFENSE_SECTOR_WEIGHT[player.position];

    atkSum += attackRaw(player.attributes) * attackWeight * readiness;
    atkWeight += attackWeight;
    defSum += defenseRaw(player.attributes) * defenseWeight * readiness;
    defWeight += defenseWeight;
  }

  return {
    atk: atkWeight === 0 ? 0 : atkSum / atkWeight,
    def: defWeight === 0 ? 0 : defSum / defWeight,
  };
}

export interface ExpectedGoals {
  home: number;
  away: number;
}

export interface Level1Params {
  /** Baseline expected goals per team before strength and home adjustments. */
  gBase: number;
  /** Sensitivity of expected goals to (atk - def) differences. */
  k: number;
  /** Home advantage multiplier H. */
  homeAdvantage: number;
}

/** Default parameters tuned toward Milestone 1 equal-team bands. */
export const DEFAULT_LEVEL1_PARAMS: Level1Params = {
  gBase: 1.3,
  k: 0.18,
  homeAdvantage: 1.12,
};

/** Applies Level-2 tactical modifiers onto base team strength. */
export function applyTacticsToStrength(
  strength: TeamStrength,
  tactics: FootballTactics = DEFAULT_FOOTBALL_TACTICS,
  preparation = 0,
): TeamStrength {
  const modifiers = computeTacticalModifiers(normalizeTactics(tactics));
  // Matches preparation.preparationFactor (1 + 0.08 * score) — positive-only.
  const prep = 1 + 0.08 * Math.max(0, Math.min(1, preparation));
  return {
    atk: strength.atk * modifiers.attackFactor * prep,
    def: strength.def * modifiers.defenseFactor * prep,
  };
}

/** Mean readiness (~1) from form, fatigue, and hidden traits for event volume. */
export function averageLineupReadiness(
  lineup: readonly FootballLineupPlayer[],
  options: StrengthOptions = {},
): number {
  if (lineup.length === 0) return 1;
  const occasion = options.occasion ?? 0;
  let sum = 0;
  for (const player of lineup) {
    sum += playerReadiness(player, occasion);
  }
  return sum / lineup.length;
}

/**
 * λ_home = G_base * exp(k * (atk_home - def_away)) * H
 * λ_away = G_base * exp(k * (atk_away - def_home)) / H
 */
export function computeExpectedGoals(
  home: TeamStrength,
  away: TeamStrength,
  params: Level1Params = DEFAULT_LEVEL1_PARAMS,
): ExpectedGoals {
  const { gBase, k, homeAdvantage } = params;
  return {
    home: gBase * Math.exp(k * (home.atk - away.def)) * homeAdvantage,
    away: (gBase * Math.exp(k * (away.atk - home.def))) / homeAdvantage,
  };
}
