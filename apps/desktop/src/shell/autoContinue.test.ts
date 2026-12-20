// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  DEFAULT_AUTO_CONTINUE_SECONDS,
  autoContinueDelayMs,
  canAutoContinue,
  clampAutoContinueSeconds,
} from "./autoContinue";

describe("clampAutoContinueSeconds", () => {
  it("defaults invalid values to 2 seconds", () => {
    expect(clampAutoContinueSeconds(Number.NaN)).toBe(DEFAULT_AUTO_CONTINUE_SECONDS);
    expect(DEFAULT_AUTO_CONTINUE_SECONDS).toBe(2);
  });

  it("snaps the delay to 2, 5 or 10 seconds", () => {
    expect(clampAutoContinueSeconds(2)).toBe(2);
    expect(clampAutoContinueSeconds(5)).toBe(5);
    expect(clampAutoContinueSeconds(10)).toBe(10);
    expect(clampAutoContinueSeconds(3)).toBe(2);
    expect(clampAutoContinueSeconds(8)).toBe(10);
    expect(clampAutoContinueSeconds(45)).toBe(10);
  });
});

describe("autoContinueDelayMs", () => {
  it("converts the configured seconds into milliseconds", () => {
    expect(autoContinueDelayMs(2)).toBe(2000);
  });
});

describe("canAutoContinue", () => {
  const ready = {
    enabled: true,
    busy: false,
    canContinue: true,
    isMatchDay: false,
    isDrawDay: false,
    dayAdvanceOpen: false,
    matchDayFlowOpen: false,
    cupDrawOpen: false,
    blocked: false,
    error: null,
  };

  it("runs only while Continue can advance a non-match day", () => {
    expect(canAutoContinue(ready)).toBe(true);
    expect(canAutoContinue({ ...ready, isMatchDay: true })).toBe(false);
    expect(canAutoContinue({ ...ready, isDrawDay: true })).toBe(false);
    expect(canAutoContinue({ ...ready, cupDrawOpen: true })).toBe(false);
    expect(canAutoContinue({ ...ready, busy: true })).toBe(false);
    expect(canAutoContinue({ ...ready, enabled: false })).toBe(false);
  });
});
