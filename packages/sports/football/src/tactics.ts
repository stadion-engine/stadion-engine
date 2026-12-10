// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Level-2 tactical axes on a 0–100 scale (50 = balanced).
 * The match engine maps these into modest attack/defense modifiers.
 */
export interface FootballTactics {
  /** Cautious (0) ↔ attacking (100). */
  mentality: number;
  /** Sit off (0) ↔ high press (100). */
  pressing: number;
  /** Deep line (0) ↔ high line (100). */
  defensiveLine: number;
  /** Narrow (0) ↔ wide (100) — horizontal amplitude. */
  width: number;
  /** Compact block (0) ↔ stretched in depth (100) — vertical amplitude. */
  verticalSpread: number;
}

export const DEFAULT_FOOTBALL_TACTICS: FootballTactics = {
  mentality: 50,
  pressing: 50,
  defensiveLine: 50,
  width: 50,
  verticalSpread: 50,
};

export const FOOTBALL_STRATEGY_PRESETS = {
  balanced: DEFAULT_FOOTBALL_TACTICS,
  attacking: {
    mentality: 72,
    pressing: 62,
    defensiveLine: 60,
    width: 58,
    verticalSpread: 72,
  },
  defensive: {
    mentality: 28,
    pressing: 38,
    defensiveLine: 32,
    width: 42,
    verticalSpread: 34,
  },
  counter: {
    mentality: 40,
    pressing: 30,
    defensiveLine: 28,
    width: 55,
    verticalSpread: 40,
  },
} as const satisfies Record<string, FootballTactics>;

export type FootballStrategyId = keyof typeof FOOTBALL_STRATEGY_PRESETS;

export function clampTacticAxis(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, value));
}

export function normalizeTactics(
  tactics: Partial<FootballTactics> | undefined = DEFAULT_FOOTBALL_TACTICS,
): FootballTactics {
  return {
    mentality: clampTacticAxis(tactics.mentality ?? 50),
    pressing: clampTacticAxis(tactics.pressing ?? 50),
    defensiveLine: clampTacticAxis(tactics.defensiveLine ?? 50),
    width: clampTacticAxis(tactics.width ?? 50),
    verticalSpread: clampTacticAxis(tactics.verticalSpread ?? 50),
  };
}

/** Resolve a club strategy label into Level-2 tactics. */
export function tacticsFromStrategyId(strategyId: string | undefined): FootballTactics {
  if (strategyId && strategyId in FOOTBALL_STRATEGY_PRESETS) {
    return { ...FOOTBALL_STRATEGY_PRESETS[strategyId as FootballStrategyId] };
  }
  return { ...DEFAULT_FOOTBALL_TACTICS };
}

/**
 * Per-club override of any tactic axes (legacy saves may only include width/verticalSpread).
 * Missing fields fall back to the strategy preset.
 */
export type FootballTacticsAxesOverride = Partial<FootballTactics>;

/** Merge strategy preset with optional per-axis overrides for match simulation. */
export function resolveClubTactics(
  strategyId: string | undefined,
  override?: FootballTacticsAxesOverride | null,
): FootballTactics {
  const base = tacticsFromStrategyId(strategyId);
  if (!override) return base;
  return normalizeTactics({ ...base, ...override });
}

/** Snapshot of all axes for UI / persistence. */
export function tacticsAxesSnapshot(tactics: FootballTactics): Required<FootballTactics> {
  return normalizeTactics(tactics);
}

function axisOffset(value: number): number {
  return (clampTacticAxis(value) - 50) / 50;
}

export interface TacticalStrengthModifiers {
  attackFactor: number;
  defenseFactor: number;
}

/**
 * Converts tactics into multiplicative strength factors.
 * Kept modest so equal balanced sides still pass Level-1 calibration bands.
 * Stretched vertical shape creates volume but opens gaps; width does the same laterally.
 */
export function computeTacticalModifiers(tactics: FootballTactics): TacticalStrengthModifiers {
  const t = normalizeTactics(tactics);
  const mentality = axisOffset(t.mentality);
  const pressing = axisOffset(t.pressing);
  const line = axisOffset(t.defensiveLine);
  const width = axisOffset(t.width);
  const vertical = axisOffset(t.verticalSpread);

  const attackFactor =
    1 + 0.09 * mentality + 0.045 * pressing + 0.03 * line + 0.04 * width + 0.055 * vertical;
  const defenseFactor =
    1 - 0.07 * mentality + 0.035 * pressing - 0.055 * line - 0.03 * width - 0.05 * vertical;

  return {
    attackFactor: Math.max(0.75, Math.min(1.3, attackFactor)),
    defenseFactor: Math.max(0.75, Math.min(1.3, defenseFactor)),
  };
}
