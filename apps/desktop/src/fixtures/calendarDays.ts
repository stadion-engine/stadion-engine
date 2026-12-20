// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf } from "@stadion-engine/football";
import type { FixtureView } from "../worker/messages";
import type { CalendarMatchDay } from "./matchDaysForCompetition";

export interface CalendarDay {
  iso: string;
  count: number;
  provisional: boolean;
  competitions: string[];
  draw: boolean;
}

export interface BuildCalendarDaysInput {
  fixtures: readonly FixtureView[];
  matchDays?: readonly CalendarMatchDay[];
  currentDate: string;
  provisionalDates?: readonly string[];
  showCompetitions?: boolean;
  drawDates?: readonly string[];
}

/** Match days with fixtures, plus future provisional cup dates. */
export function buildCalendarDays({
  fixtures,
  matchDays,
  currentDate,
  provisionalDates = [],
  showCompetitions = false,
  drawDates = [],
}: BuildCalendarDaysInput): CalendarDay[] {
  const counts = new Map<string, number>();
  const comps = new Map<string, Map<string, string>>();
  const provisional = new Set(provisionalDates);
  const draws = new Set(drawDates);

  if (matchDays && matchDays.length > 0) {
    for (const day of matchDays) {
      counts.set(day.iso, day.count);
      if (!showCompetitions || !day.competitions) continue;
      const byId = new Map<string, string>();
      for (const name of day.competitions) byId.set(name, name);
      comps.set(day.iso, byId);
    }
  } else {
    for (const fixture of fixtures) {
      const day = fixture.scheduledOn;
      if (!day) continue;
      counts.set(day, (counts.get(day) ?? 0) + 1);
      provisional.delete(day);
      if (!showCompetitions) continue;
      const byId = comps.get(day) ?? new Map<string, string>();
      byId.set(baseCompetitionIdOf(fixture.competitionId), fixture.competitionName);
      comps.set(day, byId);
    }
  }

  for (const day of provisional) {
    if (day < currentDate) continue;
    if (!counts.has(day)) counts.set(day, 0);
  }

  for (const day of draws) {
    if (!counts.has(day)) counts.set(day, 0);
  }

  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([iso, count]) => ({
      iso,
      count,
      provisional: count === 0 && provisionalDates.includes(iso) && !draws.has(iso),
      competitions: [...(comps.get(iso)?.values() ?? [])],
      draw: draws.has(iso),
    }));
}

/** Keep the chosen day when it is on the calendar; otherwise today, then the next date. */
export function resolveSelectedCalendarDate(
  days: readonly CalendarDay[],
  selectedDate: string | null | undefined,
  currentDate: string,
): string | null {
  if (days.length === 0) return null;
  if (selectedDate && days.some((day) => day.iso === selectedDate)) return selectedDate;
  if (days.some((day) => day.iso === currentDate)) return currentDate;
  return days.find((day) => day.iso >= currentDate)?.iso ?? days[days.length - 1]!.iso;
}

/** Last completed match day on this calendar; otherwise today or the next date. */
export function resolveLastPlayedCalendarDate(
  days: readonly CalendarDay[],
  lastPlayedDate: string | null | undefined,
  currentDate: string,
): string | null {
  if (lastPlayedDate) {
    const played = [...days].reverse().find((day) => !day.provisional && day.iso <= lastPlayedDate);
    if (played) return played.iso;
  }
  return resolveSelectedCalendarDate(days, null, currentDate);
}

export function adjacentCalendarDate(
  days: readonly CalendarDay[],
  selectedDate: string | null,
  delta: -1 | 1,
): string | null {
  if (!selectedDate || days.length === 0) return null;
  const index = days.findIndex((day) => day.iso === selectedDate);
  if (index < 0) return null;
  return days[index + delta]?.iso ?? null;
}

/**
 * Prefer centering the selected date, then clamp so the list never
 * opens empty space before the first day or after the last day.
 */
export function scrollTopToCenterItem(
  itemOffsetTop: number,
  itemHeight: number,
  viewportHeight: number,
  scrollHeight = viewportHeight,
): number {
  const desired = itemOffsetTop - viewportHeight / 2 + itemHeight / 2;
  const maxScroll = Math.max(0, scrollHeight - viewportHeight);
  return Math.min(maxScroll, Math.max(0, desired));
}

/** Merge per-competition match days into one calendar, summing counts on shared dates. */
export function mergeCalendarMatchDays(
  groups: readonly (readonly CalendarMatchDay[])[],
): CalendarMatchDay[] {
  const byIso = new Map<string, { count: number; competitions: Set<string> }>();
  for (const days of groups) {
    for (const day of days) {
      const current = byIso.get(day.iso) ?? { count: 0, competitions: new Set<string>() };
      current.count += day.count;
      for (const name of day.competitions ?? []) current.competitions.add(name);
      byIso.set(day.iso, current);
    }
  }
  return [...byIso.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([iso, value]) => ({
      iso,
      count: value.count,
      competitions: [...value.competitions],
    }));
}
