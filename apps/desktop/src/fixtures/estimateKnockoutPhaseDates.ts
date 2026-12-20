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
  return nextWeekdayOnOrAfter(iso, 3);
}

/** Next `weekday` on or after `iso` (UTC). `0` = Sunday … `6` = Saturday. */
export function nextWeekdayOnOrAfter(iso: string, weekday: number): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  const day = date.getUTCDay();
  const target = ((weekday % 7) + 7) % 7;
  const daysUntil = (target - day + 7) % 7;
  return addDaysIso(iso, daysUntil);
}

function lastWeekdayOnOrBefore(iso: string, weekday: number): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  const day = date.getUTCDay();
  const target = ((weekday % 7) + 7) % 7;
  const daysBack = (day - target + 7) % 7;
  return addDaysIso(iso, -daysBack);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function monthStartIso(year: number, month: number): string {
  return `${year}-${pad2(month)}-01`;
}

function monthEndIso(year: number, month: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad2(month)}-${pad2(lastDay)}`;
}

function seasonYearOf(currentDate: string, startDate?: string): number {
  const source = startDate && startDate.length >= 4 ? startDate : currentDate;
  return Number(source.slice(0, 4));
}

function legsForRound(
  round: number,
  endRound: number,
  roundLegs: readonly number[] | undefined,
  legs: number | undefined,
): number {
  const packed = roundLegs?.[round - 1];
  if (packed !== undefined && packed > 0) return packed;
  if (round >= endRound) return 1;
  return legs !== undefined && legs > 0 ? legs : 2;
}

/** First preferred weekday of the programmed month, matching the engine slot. */
export function knockoutMonthSlotDate(
  year: number,
  month: number,
  weekday: number,
  windowStart?: string,
): string {
  const start = monthStartIso(year, month);
  const end = monthEndIso(year, month);
  const from = windowStart && windowStart > start ? windowStart : start;
  let first = nextWeekdayOnOrAfter(from, weekday);
  if (first > end) {
    first = lastWeekdayOnOrBefore(end, weekday);
    if (first < start) first = start;
  }
  return first;
}

function monthRoundDates(
  round: number,
  endRound: number,
  year: number,
  weekday: number,
  rules: {
    startDate?: string;
    endDate?: string;
    roundMonths: readonly number[];
    roundLegs?: readonly number[];
    legs?: number;
  },
  lastScheduled?: string,
): string[] {
  const month = rules.roundMonths[round - 1];
  if (month === undefined || month < 1 || month > 12) return [];
  if (round >= endRound && rules.endDate) return [rules.endDate];

  let first = knockoutMonthSlotDate(year, month, weekday, rules.startDate);
  if (lastScheduled && first <= lastScheduled) {
    first = nextWeekdayOnOrAfter(addDaysIso(lastScheduled, 1), weekday);
  }

  const dates = [first];
  if (legsForRound(round, endRound, rules.roundLegs, rules.legs) < 2) return dates;
  // The engine pins the return two weeks after the first-leg slot.
  dates.push(nextWeekdayOnOrAfter(addDaysIso(first, 14), weekday));
  return dates;
}

/** Season-wide cup progress. The open day alone does not list every round. */
export interface KnockoutScheduleHint {
  scheduledRounds: number;
  lastFixtureDate?: string;
}

/**
 * Midweek dates for knockout rounds that are not scheduled yet.
 * Prefer `participantCount` so bye clubs still get later-phase dates.
 * Prefer `hint` from the season shell: the fixture list on screen is often one day.
 */
export function estimateKnockoutPhaseDates(
  fixtures: readonly FixtureView[],
  notBefore: string,
  participantCount?: number,
  hint?: KnockoutScheduleHint,
  preferredWeekday = 3,
): string[] {
  let maxRound = 0;
  let lastScheduled = notBefore;
  const scheduledRounds = new Set<number>();

  if (hint) {
    maxRound = hint.scheduledRounds;
    if (hint.lastFixtureDate && hint.lastFixtureDate > lastScheduled) {
      lastScheduled = hint.lastFixtureDate;
    }
    for (let round = 1; round <= maxRound; round += 1) scheduledRounds.add(round);
  } else {
    for (const fixture of fixtures) {
      if (fixture.round > maxRound) maxRound = fixture.round;
      if (fixture.scheduledOn && fixture.scheduledOn > lastScheduled) {
        lastScheduled = fixture.scheduledOn;
      }
      scheduledRounds.add(fixture.round);
    }
  }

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
  if (hint && maxRound === 0) return [];

  const dates: string[] = [];
  let cursor = nextWeekdayOnOrAfter(
    lastScheduled > notBefore ? addDaysIso(lastScheduled, 1) : notBefore,
    preferredWeekday,
  );

  for (let round = startRound; round <= endRound; round += 1) {
    if (scheduledRounds.has(round)) continue;
    if (cursor >= notBefore) dates.push(cursor);
    cursor = addDaysIso(cursor, 7);
  }

  return dates;
}

/** Later cup dates from the season shell, independent of the open day's fixtures. */
export function provisionalKnockoutDates(
  competition: {
    kind: string;
    participantIds: readonly string[];
    scheduledRounds?: number;
    lastFixtureDate?: string;
    preferredWeekday?: number;
    rules?: {
      startDate?: string;
      endDate?: string;
      preferredWeekday?: number;
      roundMonths?: number[];
      roundLegs?: number[];
      legs?: number;
    };
  },
  currentDate: string,
): string[] {
  if (competition.kind !== "knockout") return [];
  if (competition.scheduledRounds === undefined && competition.lastFixtureDate === undefined) {
    return [];
  }

  const scheduledRounds = competition.scheduledRounds ?? 0;
  const roundMonths = competition.rules?.roundMonths;
  if (roundMonths && roundMonths.length > 0) {
    if (scheduledRounds === 0) return [];
    const participantCount = competition.participantIds.length;
    const endRound = knockoutRoundCount(participantCount);
    if (endRound < scheduledRounds + 1) return [];
    const weekday = competition.rules?.preferredWeekday ?? competition.preferredWeekday ?? 3;
    const year = seasonYearOf(currentDate, competition.rules?.startDate);
    const dates: string[] = [];
    for (let round = scheduledRounds + 1; round <= endRound; round += 1) {
      dates.push(
        ...monthRoundDates(
          round,
          endRound,
          year,
          weekday,
          {
            roundMonths,
            ...(competition.rules?.startDate !== undefined
              ? { startDate: competition.rules.startDate }
              : {}),
            ...(competition.rules?.endDate !== undefined
              ? { endDate: competition.rules.endDate }
              : {}),
            ...(competition.rules?.roundLegs !== undefined
              ? { roundLegs: competition.rules.roundLegs }
              : {}),
            ...(competition.rules?.legs !== undefined ? { legs: competition.rules.legs } : {}),
          },
          competition.lastFixtureDate,
        ),
      );
    }
    return dates.filter((date, index) => dates.indexOf(date) === index);
  }

  return estimateKnockoutPhaseDates(
    [],
    currentDate,
    competition.participantIds.length,
    {
      scheduledRounds,
      ...(competition.lastFixtureDate !== undefined
        ? { lastFixtureDate: competition.lastFixtureDate }
        : {}),
    },
    competition.preferredWeekday ?? 3,
  );
}
