// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_BASE_YEAR,
  clampHistoryYears,
  historyStartPayload,
  landingSeasonYear,
  MAX_HISTORY_YEARS,
  simulatesHistory,
} from "./historyOffset";

describe("historyOffset", () => {
  it("starts immediately when the player chooses now", () => {
    expect(historyStartPayload("now", 12)).toEqual({
      history_years: 0,
      history_direction: "future",
    });
    expect(simulatesHistory("now", 12)).toBe(false);
    expect(landingSeasonYear("now", 12)).toBe(CAMPAIGN_BASE_YEAR);
  });

  it("keeps past campaigns on the base year and future campaigns ahead", () => {
    expect(historyStartPayload("past", 8)).toEqual({
      history_years: 8,
      history_direction: "past",
    });
    expect(landingSeasonYear("past", 8)).toBe(CAMPAIGN_BASE_YEAR);
    expect(historyStartPayload("future", 8)).toEqual({
      history_years: 8,
      history_direction: "future",
    });
    expect(landingSeasonYear("future", 8)).toBe(CAMPAIGN_BASE_YEAR + 8);
  });

  it("clamps the year count to the allowed range", () => {
    expect(clampHistoryYears(0)).toBe(1);
    expect(clampHistoryYears(99)).toBe(MAX_HISTORY_YEARS);
    expect(clampHistoryYears(Number.NaN)).toBe(5);
  });
});
