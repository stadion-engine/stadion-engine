// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  FOOTBALL_STRATEGY_PRESETS,
  type FootballStrategyId,
  type FootballTactics,
} from "@stadion-engine/football";

export type TacticAxisKey = keyof FootballTactics;

export interface AxisEstimate {
  /** Midpoint of the scouted range (noisy perception of the true value). */
  estimate: number;
  low: number;
  high: number;
  margin: number;
}

export interface OpponentTacticsEstimate {
  axes: Record<TacticAxisKey, AxisEstimate>;
  /** Nearest strategy preset to the estimated midpoints. */
  approachId: FootballStrategyId;
}

const AXIS_KEYS: TacticAxisKey[] = [
  "mentality",
  "pressing",
  "defensiveLine",
  "width",
  "verticalSpread",
];

/** FNV-1a style 32-bit hash for stable UI noise. */
export function hashScoutSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampAxis(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function nearestPreset(axes: FootballTactics): FootballStrategyId {
  let bestId: FootballStrategyId = "balanced";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [id, preset] of Object.entries(FOOTBALL_STRATEGY_PRESETS) as Array<
    [FootballStrategyId, FootballTactics]
  >) {
    let distance = 0;
    for (const key of AXIS_KEYS) {
      distance += Math.abs(axes[key] - preset[key]);
    }
    if (distance < bestDistance) {
      bestDistance = distance;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Scout fog: deterministic noise around true axes so the UI never shows exact values.
 * Margin is ±8–12; estimate drifts by ±6 from truth.
 */
export function estimateOpponentTactics(
  trueAxes: FootballTactics,
  seedKey: string,
): OpponentTacticsEstimate {
  const rng = mulberry32(hashScoutSeed(seedKey));
  const axes = {} as Record<TacticAxisKey, AxisEstimate>;
  const midpoints = {} as FootballTactics;

  for (const key of AXIS_KEYS) {
    const truth = trueAxes[key];
    const drift = Math.floor(rng() * 13) - 6; // -6..+6
    const margin = 8 + Math.floor(rng() * 5); // 8..12
    const estimate = clampAxis(truth + drift);
    const low = clampAxis(estimate - margin);
    const high = clampAxis(estimate + margin);
    axes[key] = { estimate, low, high, margin };
    midpoints[key] = estimate;
  }

  return {
    axes,
    approachId: nearestPreset(midpoints),
  };
}
