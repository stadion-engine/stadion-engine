// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FixtureView } from "../worker/messages";

type ScoreBits = Pick<
  FixtureView,
  "homeScore" | "awayScore" | "homePens" | "awayPens" | "leg" | "firstLegHome" | "firstLegAway"
>;

/** Regulation score of the match. */
export function formatFixtureScore(fixture: ScoreBits): string | null {
  if (fixture.homeScore === null || fixture.awayScore === null) return null;
  return `${fixture.homeScore}–${fixture.awayScore}`;
}

/** Penalty shoot-out score, when the tie was decided that way. */
export function formatFixturePens(fixture: ScoreBits): string | null {
  if (fixture.homePens == null || fixture.awayPens == null) return null;
  return `(${fixture.homePens}–${fixture.awayPens}) p`;
}

/** First-leg score on a return fixture, from this match's home/away. */
export function formatFixtureFirstLeg(fixture: ScoreBits): string | null {
  if (fixture.leg !== 2) return null;
  if (fixture.firstLegHome == null || fixture.firstLegAway == null) return null;
  return `${fixture.firstLegHome}–${fixture.firstLegAway}`;
}
