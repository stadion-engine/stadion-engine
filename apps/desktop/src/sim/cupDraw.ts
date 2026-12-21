// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf } from "@stadion-engine/football";
import type { CompetitionView, CupDrawDayView, SeasonView } from "../worker/messages";

/** Pause on the pots and rules before the first pairing appears. */
export const CUP_DRAW_INTRO_MS = 1100;
/** Time each pairing stays as the current reveal. */
export const CUP_DRAW_TIE_MS = 420;

function competitionForDraw(season: SeasonView, draw: CupDrawDayView): CompetitionView | undefined {
  const competitionId = baseCompetitionIdOf(draw.competitionId);
  return season.competitions.find((competition) => competition.id === competitionId);
}

/** Club the UI is following: the managed club, or the focused club in observer mode. */
export function followedClubId(season: SeasonView, focusedClubId?: string | null): string | null {
  return season.managedClubId ?? focusedClubId ?? null;
}

function resolveClubId(season: SeasonView, clubId?: string | null): string | null {
  return clubId !== undefined ? clubId : (season.managedClubId ?? null);
}

/** Whether the managed club is in this draw's pots, ties, bye, or competition field. */
export function clubInvolvedInCupDraw(
  draw: CupDrawDayView,
  clubId: string,
  competition?: CompetitionView | null,
): boolean {
  if (draw.bye?.id === clubId) return true;
  if (draw.ties.some((tie) => tie.homeId === clubId || tie.awayId === clubId)) return true;
  if (draw.pots?.some((pot) => pot.clubs.some((club) => club.id === clubId))) return true;
  if ((draw.pots?.length ?? 0) === 0 && draw.ties.length === 0) {
    return Boolean(competition?.participantIds.includes(clubId));
  }
  return false;
}

export function drawInvolvesManagedClub(
  season: SeasonView,
  draw: CupDrawDayView,
  clubId?: string | null,
): boolean {
  const id = resolveClubId(season, clubId);
  if (!id) return true;
  return clubInvolvedInCupDraw(draw, id, competitionForDraw(season, draw));
}

/** Draws whose calendar date has arrived and still need the ceremony. */
export function pendingCupDraws(season: SeasonView): CupDrawDayView[] {
  return (season.drawDays ?? []).filter((draw) => !draw.done && draw.date <= season.currentDate);
}

/** Pending draws the followed club is in. With no club, every pending draw stays visible. */
export function pendingClubCupDraws(season: SeasonView, clubId?: string | null): CupDrawDayView[] {
  return pendingCupDraws(season).filter((draw) => drawInvolvesManagedClub(season, draw, clubId));
}

/** Pending draws that should finish without the ceremony. */
export function pendingBackgroundCupDraws(
  season: SeasonView,
  clubId?: string | null,
): CupDrawDayView[] {
  const id = resolveClubId(season, clubId);
  if (!id) return [];
  return pendingCupDraws(season).filter((draw) => !drawInvolvesManagedClub(season, draw, id));
}

export function drawsOnDate(season: SeasonView, date: string): CupDrawDayView[] {
  return (season.drawDays ?? []).filter((draw) => draw.date === date);
}

export function clubDrawsOnDate(
  season: SeasonView,
  date: string,
  clubId?: string | null,
): CupDrawDayView[] {
  return drawsOnDate(season, date).filter((draw) => drawInvolvesManagedClub(season, draw, clubId));
}

export function cupDrawRevealMs(tieCount: number, skipAll: boolean): number {
  if (skipAll || tieCount <= 0) return 0;
  return CUP_DRAW_INTRO_MS + tieCount * CUP_DRAW_TIE_MS;
}
