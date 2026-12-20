// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf } from "@stadion-engine/football";
import type { FixtureView } from "../worker/messages";
import type { CalendarDay } from "./calendarDays";

export interface RoundScrollMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
  thresholdPx?: number;
}

export interface FixtureDateOffset {
  iso: string;
  top: number;
}

function compareFixtures(a: FixtureView, b: FixtureView): number {
  const byDate = (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "");
  if (byDate !== 0) return byDate;
  const byCompetition = a.competitionName.localeCompare(b.competitionName, undefined, {
    sensitivity: "base",
  });
  if (byCompetition !== 0) return byCompetition;
  return a.id.localeCompare(b.id);
}

/** Keep one row per fixture id, ordered by date so rounds stay contiguous. */
export function mergeFixturesById(
  current: readonly FixtureView[],
  incoming: readonly FixtureView[],
): FixtureView[] {
  const byId = new Map<string, FixtureView>();
  for (const fixture of current) byId.set(fixture.id, fixture);
  for (const fixture of incoming) byId.set(fixture.id, fixture);
  return [...byId.values()].sort(compareFixtures);
}

export function loadedFixtureDates(
  fixtures: readonly Pick<FixtureView, "scheduledOn">[],
): Set<string> {
  const dates = new Set<string>();
  for (const fixture of fixtures) {
    if (fixture.scheduledOn) dates.add(fixture.scheduledOn);
  }
  return dates;
}

/** Match days that can anchor a round query. */
export function matchCalendarIsos(days: readonly CalendarDay[]): string[] {
  return days.filter((day) => !day.provisional && day.count > 0).map((day) => day.iso);
}

/**
 * Next calendar date whose round is still outside the loaded window.
 * `direction` 1 looks forward, -1 looks backward.
 */
export function nextRoundQueryDate(
  calendarIsos: readonly string[],
  loadedDates: ReadonlySet<string>,
  queriedDates: ReadonlySet<string>,
  direction: -1 | 1,
): string | null {
  if (loadedDates.size === 0) return null;
  const ordered = [...loadedDates].sort();
  if (direction === 1) {
    const last = ordered[ordered.length - 1]!;
    return calendarIsos.find((iso) => iso > last && !queriedDates.has(iso)) ?? null;
  }
  const first = ordered[0]!;
  return [...calendarIsos].reverse().find((iso) => iso < first && !queriedDates.has(iso)) ?? null;
}

/** Load the next round before the list ends; load the previous round near the top. */
export function roundScrollLoadIntent(metrics: RoundScrollMetrics): {
  next: boolean;
  previous: boolean;
} {
  const threshold = metrics.thresholdPx ?? metrics.clientHeight;
  const remaining = metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight;
  const fills = metrics.scrollHeight > metrics.clientHeight + 1;
  return {
    next: !fills || remaining <= threshold,
    previous: fills && metrics.scrollTop <= threshold,
  };
}

/**
 * Previous rounds load only after the user scrolls up.
 * Landing a date at the top leaves scrollTop near 0; treating that as
 * "reached the start" prepends the previous round and shoves the date away.
 */
export function canLoadPreviousRound(input: {
  navigating: boolean;
  userMovedList: boolean;
  userScrolledUp: boolean;
  previousIntent: boolean;
}): boolean {
  return !input.navigating && input.userMovedList && input.userScrolledUp && input.previousIntent;
}

export function userDidScrollUp(previousTop: number, nextTop: number): boolean {
  return nextTop < previousTop - 2;
}

/**
 * First date of the rounds that have a match on `playedDate`.
 * A round can span several days; pinning this date puts the whole round at the top.
 */
export function firstDateOfRoundsOn(
  fixtures: readonly Pick<FixtureView, "scheduledOn" | "competitionId" | "round" | "leg">[],
  playedDate: string,
): string | null {
  const keys = new Set<string>();
  for (const fixture of fixtures) {
    if (fixture.scheduledOn !== playedDate) continue;
    keys.add(`${baseCompetitionIdOf(fixture.competitionId)}:${fixture.round}:${fixture.leg ?? 0}`);
  }
  if (keys.size === 0) return playedDate;
  let first: string | null = null;
  for (const fixture of fixtures) {
    if (!fixture.scheduledOn) continue;
    const key = `${baseCompetitionIdOf(fixture.competitionId)}:${fixture.round}:${fixture.leg ?? 0}`;
    if (!keys.has(key)) continue;
    if (first == null || fixture.scheduledOn < first) first = fixture.scheduledOn;
  }
  return first ?? playedDate;
}

/** Date group sitting at the top of the fixture list. */
export function fixtureDateAtScroll(
  groups: readonly FixtureDateOffset[],
  scrollOffset = 12,
): string | null {
  if (groups.length === 0) return null;
  let current = groups[0]!.iso;
  for (const group of groups) {
    if (group.top <= scrollOffset) current = group.iso;
    else break;
  }
  return current;
}
