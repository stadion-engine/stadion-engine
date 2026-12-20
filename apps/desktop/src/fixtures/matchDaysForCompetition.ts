// SPDX-License-Identifier: AGPL-3.0-or-later
import { isFixtureOfCompetition } from "@stadion-engine/football";
import type { FixtureDayView } from "../worker/messages";

export interface CalendarMatchDay {
  iso: string;
  count: number;
  competitions?: readonly string[];
}

function competitionCount(day: FixtureDayView, competitionId: string): number {
  const counts = day.countsByCompetitionId;
  if (!counts) {
    const onlyThisCompetition = day.competitionIds.every((id) =>
      isFixtureOfCompetition(id, competitionId),
    );
    return onlyThisCompetition ? day.count : 0;
  }
  let total = 0;
  for (const [id, count] of Object.entries(counts)) {
    if (isFixtureOfCompetition(id, competitionId)) total += count;
  }
  return total;
}

/** Calendar chips for one competition, or for the whole day when no competition is set. */
export function matchDaysForCompetition(
  days: readonly FixtureDayView[] | undefined,
  competitionId: string | null,
): CalendarMatchDay[] {
  if (!days || days.length === 0) return [];
  const scoped: CalendarMatchDay[] = [];
  for (const day of days) {
    if (
      competitionId &&
      !day.competitionIds.some((id) => isFixtureOfCompetition(id, competitionId))
    ) {
      continue;
    }
    scoped.push({
      iso: day.date,
      count: competitionId ? competitionCount(day, competitionId) : day.count,
      competitions: day.competitionNames,
    });
  }
  return scoped;
}
