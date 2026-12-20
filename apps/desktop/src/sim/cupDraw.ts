// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CupDrawDayView, SeasonView } from "../worker/messages";

/** Pause on the pots and rules before the first pairing appears. */
export const CUP_DRAW_INTRO_MS = 1100;
/** Time each pairing stays as the current reveal. */
export const CUP_DRAW_TIE_MS = 420;

/** Draws whose calendar date has arrived and still need the ceremony. */
export function pendingCupDraws(season: SeasonView): CupDrawDayView[] {
  return (season.drawDays ?? []).filter((draw) => !draw.done && draw.date <= season.currentDate);
}

export function drawsOnDate(season: SeasonView, date: string): CupDrawDayView[] {
  return (season.drawDays ?? []).filter((draw) => draw.date === date);
}

export function cupDrawRevealMs(tieCount: number, skipAll: boolean): number {
  if (skipAll || tieCount <= 0) return 0;
  return CUP_DRAW_INTRO_MS + tieCount * CUP_DRAW_TIE_MS;
}
