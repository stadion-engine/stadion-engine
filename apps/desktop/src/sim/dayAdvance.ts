// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf } from "@stadion-engine/football";
import { competitionLeagueScope } from "../league/competitionScope";
import { drawInvolvesManagedClub } from "./cupDraw";
import type { FixtureDayView, FixtureView, SeasonView } from "../worker/messages";

/** Reading time given to each simulated match in the day-advance drawer. */
export const DAY_ADVANCE_PER_MATCH_MS = 800;
/** Shorter hold on empty days, when there is no score reveal to watch. */
export const DAY_ADVANCE_EMPTY_MIN_MS = 700;
/** Empty stretches can jump ahead, but never more than a week in one click. */
export const DAY_ADVANCE_MAX_SKIP = 7;
/** Minimum odd window of matches in the day-advance drawer, with the current one centered. */
export const DAY_ADVANCE_VISIBLE_MATCHES = 3;

/** Odd number of match rows that fit in the drawer window, at least 3. */
export function dayAdvanceVisibleCount(
  windowHeight: number,
  rowHeight: number,
  gap: number,
): number {
  if (windowHeight <= 0 || rowHeight <= 0) return DAY_ADVANCE_VISIBLE_MATCHES;
  const fitted = Math.floor((windowHeight + gap) / (rowHeight + gap));
  const odd = fitted % 2 === 0 ? fitted - 1 : fitted;
  return Math.max(DAY_ADVANCE_VISIBLE_MATCHES, odd);
}

/** Match currently centered in the day-advance window. */
export function dayAdvanceFocusIndex(revealedCount: number, matchCount: number): number {
  if (matchCount <= 0) return 0;
  if (revealedCount <= 0) return 0;
  return Math.min(revealedCount - 1, matchCount - 1);
}

export function dayAdvanceMinMs(matchCount: number): number {
  return matchCount > 0 ? matchCount * DAY_ADVANCE_PER_MATCH_MS : DAY_ADVANCE_EMPTY_MIN_MS;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/** Each simulated match stays centered long enough to read the score. */
export function revealStepMs(matchCount: number): number {
  return matchCount > 0 ? DAY_ADVANCE_PER_MATCH_MS : 0;
}

export function dayHasMatches(season: SeasonView, date: string): boolean {
  const day = season.fixtureDays?.find((entry: FixtureDayView) => entry.date === date);
  if (day) return day.count > 0;
  return season.fixtures.some(
    (fixture) => fixture.scheduledOn === date && fixture.homeScore === null,
  );
}

export function fixturesOnDate(fixtures: readonly FixtureView[], date: string): FixtureView[] {
  return fixtures.filter((fixture) => fixture.scheduledOn === date);
}

function normalizeCountry(raw: string | undefined): string | null {
  const code = raw?.trim().toUpperCase();
  return code ? code : null;
}

/** Matches shown while the date advances: competitions of the followed club's country. */
export function fixturesForClubCountry(
  season: SeasonView,
  fixtures: readonly FixtureView[],
  clubId?: string | null,
): FixtureView[] {
  const club = clubId ? season.clubs.find((item) => item.id === clubId) : undefined;
  const country = normalizeCountry(club?.nationId);
  if (!country) return [...fixtures];

  const nationByClub = new Map(
    season.clubs.map((item) => [item.id, normalizeCountry(item.nationId)] as const),
  );
  const competitionById = new Map(
    season.competitions.map((competition) => [competition.id, competition] as const),
  );

  return fixtures.filter((fixture) => {
    const competition =
      competitionById.get(fixture.competitionId) ??
      competitionById.get(baseCompetitionIdOf(fixture.competitionId));
    if (!competition) {
      return (
        nationByClub.get(fixture.homeId) === country || nationByClub.get(fixture.awayId) === country
      );
    }
    const scope = competitionLeagueScope(competition);
    if (scope.kind === "country") return scope.countryCode === country;
    return (
      nationByClub.get(fixture.homeId) === country || nationByClub.get(fixture.awayId) === country
    );
  });
}

export function addIsoDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** A day the player should land on: matches, or the winter date. */
export function dayHasEvent(season: SeasonView, date: string, clubId?: string | null): boolean {
  if (dayHasMatches(season, date)) return true;
  if (
    season.drawDays?.some(
      (draw) => draw.date === date && !draw.done && drawInvolvesManagedClub(season, draw, clubId),
    )
  ) {
    return true;
  }
  return Boolean(season.winterDate) && season.winterDate === date;
}

/**
 * How many days one continue click should simulate.
 * Match or event days still move one day. Empty stretches jump ahead,
 * stopping on the next event and never passing more than 7 days.
 */
export function daysToAdvance(season: SeasonView, clubId?: string | null): number {
  if (dayHasEvent(season, season.currentDate, clubId)) return 1;
  if (!season.fixtureDays) return 1;
  let days = 1;
  while (days < DAY_ADVANCE_MAX_SKIP) {
    const next = addIsoDays(season.currentDate, days);
    if (dayHasEvent(season, next, clubId)) break;
    days += 1;
  }
  return days;
}

export async function waitRemaining(startedAt: number, minimumMs: number): Promise<void> {
  const left = minimumMs - (Date.now() - startedAt);
  if (left > 0) await sleep(left);
}

/** Lets the closed modal leave the screen before the season view refreshes. */
export function afterModalPaint(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}
