// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FixtureView } from "../worker/messages";
import { countKnockoutTies } from "./cupPhaseLabel";

function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Next Wednesday on or after `iso` (UTC). */
export function nextWednesdayOnOrAfter(iso: string): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  const day = date.getUTCDay(); // 0 Sun .. 3 Wed
  const daysUntilWed = (3 - day + 7) % 7;
  return addDaysIso(iso, daysUntilWed);
}

/**
 * Midweek dates for knockout rounds that are not scheduled yet.
 * Uses the current round's tie count to project semis → final, etc.
 */
export function estimateKnockoutPhaseDates(
  fixtures: readonly FixtureView[],
  notBefore: string,
): string[] {
  if (fixtures.length === 0) return [];

  let maxRound = 0;
  let lastScheduled = notBefore;
  for (const fixture of fixtures) {
    if (fixture.round > maxRound) maxRound = fixture.round;
    if (fixture.scheduledOn && fixture.scheduledOn > lastScheduled) {
      lastScheduled = fixture.scheduledOn;
    }
  }

  const roundFixtures = fixtures.filter((fixture) => fixture.round === maxRound);
  let ties = countKnockoutTies(roundFixtures);
  if (ties < 2) return [];

  const scheduledRounds = new Set(fixtures.map((fixture) => fixture.round));
  const dates: string[] = [];
  let cursor = nextWednesdayOnOrAfter(
    lastScheduled > notBefore ? addDaysIso(lastScheduled, 1) : notBefore,
  );
  let nextRound = maxRound + 1;

  while (ties > 1) {
    ties = Math.floor(ties / 2);
    if (ties < 1) break;
    if (!scheduledRounds.has(nextRound)) {
      dates.push(cursor);
      cursor = addDaysIso(cursor, 7);
    }
    nextRound += 1;
  }

  return dates;
}
