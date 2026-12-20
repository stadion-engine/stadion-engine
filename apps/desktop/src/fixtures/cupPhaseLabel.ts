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

export type CupPhaseId = "final" | "semi" | "quarter" | "r16" | "r32" | "r64" | "r128" | "roundOf";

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
    case 128:
      return "r128";
    default:
      return "roundOf";
  }
}

/** Named knockout phase for a 1-based round, counting back from the final. */
export function cupPhaseLabelForRound(
  participantCount: number,
  round: number,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const teams = teamsRemainingAtRound(participantCount, round);
  const phase = cupPhaseId(teams);
  return phase === "roundOf"
    ? t(cupPhaseMessageKey(phase), { teams })
    : t(cupPhaseMessageKey(phase));
}

/** Teams still in a knockout at `round` (1-based), padded to the next power of two. */
export function teamsRemainingAtRound(participantCount: number, round: number): number {
  if (participantCount < 2 || round < 1) return 2;
  let field = 1;
  while (field < participantCount) field *= 2;
  let remaining = field;
  for (let step = 1; step < round; step += 1) {
    remaining = Math.max(2, Math.floor(remaining / 2));
  }
  return remaining;
}

export function competitionFieldSizes(
  competitions: readonly { id: string; participantIds: readonly string[] }[],
): Record<string, number> {
  return Object.fromEntries(
    competitions.map((competition) => [competition.id, competition.participantIds.length]),
  );
}

/** i18n key under desktop.fixtureGrid.cupPhase.* */
export function cupPhaseMessageKey(phase: CupPhaseId): string {
  return `desktop.fixtureGrid.cupPhase.${phase}`;
}

export type CupLegMark = 1 | 2 | "mixed";

/** First/return legs present in a fixture group, or null when the round is a single match. */
export function cupLegMark(fixtures: readonly FixtureView[]): CupLegMark | null {
  let first = false;
  let second = false;
  for (const fixture of fixtures) {
    if (fixture.leg === 1) first = true;
    if (fixture.leg === 2) second = true;
  }
  if (first && second) return "mixed";
  if (second) return 2;
  if (first) return 1;
  return null;
}

/** i18n key under desktop.fixtureGrid.cupLeg.* */
export function cupLegMessageKey(mark: CupLegMark): string {
  if (mark === "mixed") return "desktop.fixtureGrid.cupLeg.both";
  if (mark === 2) return "desktop.fixtureGrid.cupLeg.second";
  return "desktop.fixtureGrid.cupLeg.first";
}

/** Appends ida/volta to a cup round title when the fixtures belong to a two-legged tie. */
export function withCupLegLabel(
  stage: string,
  fixtures: readonly FixtureView[],
  translate: (key: string) => string,
): string {
  const mark = cupLegMark(fixtures);
  if (!mark) return stage;
  return `${stage} · ${translate(cupLegMessageKey(mark))}`;
}
