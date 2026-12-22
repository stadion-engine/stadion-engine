// SPDX-License-Identifier: AGPL-3.0-or-later

export const CAMPAIGN_BASE_YEAR = 2027;
export const MAX_HISTORY_YEARS = 40;
export const DEFAULT_HISTORY_YEARS = 5;

export type HistoryOffsetDirection = "now" | "past" | "future";

export function clampHistoryYears(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_HISTORY_YEARS;
  return Math.min(MAX_HISTORY_YEARS, Math.max(1, Math.round(value)));
}

export function landingSeasonYear(direction: HistoryOffsetDirection, years: number): number {
  if (direction === "future") return CAMPAIGN_BASE_YEAR + clampHistoryYears(years);
  return CAMPAIGN_BASE_YEAR;
}

export function historyStartPayload(
  direction: HistoryOffsetDirection,
  years: number,
): { history_years: number; history_direction: "past" | "future" } {
  if (direction === "now") {
    return { history_years: 0, history_direction: "future" };
  }
  return {
    history_years: clampHistoryYears(years),
    history_direction: direction,
  };
}

export function simulatesHistory(direction: HistoryOffsetDirection, years: number): boolean {
  return direction !== "now" && clampHistoryYears(years) > 0;
}
