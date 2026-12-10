// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FixtureView } from "../worker/messages";
import { countKnockoutTies } from "./cupPhaseLabel";

function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function nextPowerOfTwo(value: number): number {
  let power = 1;
  while (power < value) power *= 2;
  return power;
}

/** Knockout rounds needed for a field (byes pad to the next power of two). */
export function knockoutRoundCount(participantCount: number): number {
  if (participantCount < 2) return 0;
  let rounds = 0;
  let size = nextPowerOfTwo(participantCount);
  while (size > 1) {
    size /= 2;
    rounds += 1;
  }
  return rounds;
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
 * Prefer `participantCount` so bye clubs still get later-phase dates.
 */
export function estimateKnockoutPhaseDates(
  fixtures: readonly FixtureView[],
  notBefore: string,
  participantCount?: number,
): string[] {
  let maxRound = 0;
  let lastScheduled = notBefore;
  for (const fixture of fixtures) {
    if (fixture.round > maxRound) maxRound = fixture.round;
    if (fixture.scheduledOn && fixture.scheduledOn > lastScheduled) {
      lastScheduled = fixture.scheduledOn;
    }
  }

  const scheduledRounds = new Set(fixtures.map((fixture) => fixture.round));
  let endRound = 0;

  if (participantCount !== undefined && participantCount >= 2) {
    endRound = knockoutRoundCount(participantCount);
  } else if (maxRound > 0) {
    // Fallback without field size: halve current-round ties (ignores byes).
    const roundFixtures = fixtures.filter((fixture) => fixture.round === maxRound);
    let ties = countKnockoutTies(roundFixtures);
    let projected = maxRound;
    while (ties > 1) {
      ties = Math.floor(ties / 2);
      if (ties < 1) break;
      projected += 1;
    }
    endRound = projected;
  }

  const startRound = maxRound > 0 ? maxRound + 1 : 1;
  if (endRound < startRound) return [];

  const dates: string[] = [];
  let cursor = nextWednesdayOnOrAfter(
    lastScheduled > notBefore ? addDaysIso(lastScheduled, 1) : notBefore,
  );

  for (let round = startRound; round <= endRound; round += 1) {
    if (scheduledRounds.has(round)) continue;
    dates.push(cursor);
    cursor = addDaysIso(cursor, 7);
  }

  return dates;
}
