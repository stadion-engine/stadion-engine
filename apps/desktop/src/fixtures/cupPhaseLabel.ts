// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FixtureView } from "../worker/messages";

/** Unique ties in a knockout round (handles 1- or 2-leg pairings). */
export function countKnockoutTies(fixtures: readonly FixtureView[]): number {
  const keys = new Set<string>();
  for (const fixture of fixtures) {
    const a = fixture.homeId;
    const b = fixture.awayId;
    keys.add(a < b ? `${a}:${b}` : `${b}:${a}`);
  }
  return keys.size;
}

/**
 * Knockout phase from the number of ties still in this round
 * (1 tie → final, 2 → semis, 4 → quarters, …).
 */
export function cupPhaseTeamsRemaining(tieCount: number): number {
  return Math.max(2, tieCount * 2);
}

export type CupPhaseId = "final" | "semi" | "quarter" | "r16" | "r32" | "r64" | "roundOf";

export function cupPhaseId(teamsRemaining: number): CupPhaseId {
  switch (teamsRemaining) {
    case 2:
      return "final";
    case 4:
      return "semi";
    case 8:
      return "quarter";
    case 16:
      return "r16";
    case 32:
      return "r32";
    case 64:
      return "r64";
    default:
      return "roundOf";
  }
}

/** i18n key under desktop.fixtureGrid.cupPhase.* */
export function cupPhaseMessageKey(phase: CupPhaseId): string {
  return `desktop.fixtureGrid.cupPhase.${phase}`;
}
