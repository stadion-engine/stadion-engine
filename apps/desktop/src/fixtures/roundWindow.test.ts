// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { FixtureView } from "../worker/messages";
import {
  canLoadPreviousRound,
  firstDateOfRoundsOn,
  fixtureDateAtScroll,
  loadedFixtureDates,
  matchCalendarIsos,
  mergeFixturesById,
  nextRoundQueryDate,
  roundScrollLoadIntent,
  userDidScrollUp,
} from "./roundWindow";

function fixture(id: string, scheduledOn: string, competitionName = "Série A"): FixtureView {
  return {
    id,
    competitionId: "bra-serie-a",
    competitionName,
    round: 1,
    homeId: "home",
    awayId: "away",
    homeName: "Home",
    awayName: "Away",
    homeScore: null,
    awayScore: null,
    scheduledOn,
  };
}

describe("mergeFixturesById", () => {
  it("appends the next round without duplicating shared matches", () => {
    const merged = mergeFixturesById(
      [fixture("a", "2026-04-11"), fixture("b", "2026-04-12")],
      [fixture("b", "2026-04-12"), fixture("c", "2026-04-18")],
    );
    expect(merged.map((row) => row.id)).toEqual(["a", "b", "c"]);
  });
});

describe("nextRoundQueryDate", () => {
  const calendar = ["2026-04-11", "2026-04-12", "2026-04-15", "2026-04-18"];
  const loaded = loadedFixtureDates([fixture("a", "2026-04-11"), fixture("b", "2026-04-12")]);

  it("asks for the first match day after the loaded round", () => {
    expect(nextRoundQueryDate(calendar, loaded, new Set(["2026-04-11"]), 1)).toBe("2026-04-15");
  });

  it("asks for the previous match day before the loaded round", () => {
    expect(nextRoundQueryDate(calendar, loaded, new Set(["2026-04-11"]), -1)).toBeNull();
    const later = loadedFixtureDates([fixture("c", "2026-04-18")]);
    expect(nextRoundQueryDate(calendar, later, new Set(["2026-04-18"]), -1)).toBe("2026-04-15");
  });

  it("skips a date that was already queried", () => {
    expect(nextRoundQueryDate(calendar, loaded, new Set(["2026-04-11", "2026-04-15"]), 1)).toBe(
      "2026-04-18",
    );
  });
});

describe("matchCalendarIsos", () => {
  it("keeps playable match days and drops provisional placeholders", () => {
    expect(
      matchCalendarIsos([
        { iso: "2026-04-11", count: 10, provisional: false, competitions: [], draw: false },
        { iso: "2026-05-06", count: 0, provisional: true, competitions: [], draw: false },
      ]),
    ).toEqual(["2026-04-11"]);
  });
});

describe("roundScrollLoadIntent", () => {
  it("preloads the next round before the list reaches the end", () => {
    expect(
      roundScrollLoadIntent({
        scrollTop: 420,
        clientHeight: 400,
        scrollHeight: 900,
      }),
    ).toEqual({ next: true, previous: false });
  });

  it("loads the previous round near the top", () => {
    expect(
      roundScrollLoadIntent({
        scrollTop: 40,
        clientHeight: 400,
        scrollHeight: 1200,
      }),
    ).toEqual({ next: false, previous: true });
  });

  it("keeps loading forward while the list does not fill the viewport", () => {
    expect(
      roundScrollLoadIntent({
        scrollTop: 0,
        clientHeight: 400,
        scrollHeight: 280,
      }),
    ).toEqual({ next: true, previous: false });
  });
});

describe("canLoadPreviousRound", () => {
  it("waits for an upward user scroll before prepending the previous round", () => {
    expect(
      canLoadPreviousRound({
        navigating: false,
        userMovedList: false,
        userScrolledUp: true,
        previousIntent: true,
      }),
    ).toBe(false);
    expect(
      canLoadPreviousRound({
        navigating: true,
        userMovedList: true,
        userScrolledUp: true,
        previousIntent: true,
      }),
    ).toBe(false);
    expect(
      canLoadPreviousRound({
        navigating: false,
        userMovedList: true,
        userScrolledUp: true,
        previousIntent: true,
      }),
    ).toBe(true);
  });
});

describe("userDidScrollUp", () => {
  it("detects an upward move and ignores tiny jitter", () => {
    expect(userDidScrollUp(80, 40)).toBe(true);
    expect(userDidScrollUp(80, 79)).toBe(false);
    expect(userDidScrollUp(40, 80)).toBe(false);
  });
});

describe("firstDateOfRoundsOn", () => {
  it("returns the first day of a round that spilled across dates", () => {
    const saturday = { ...fixture("a", "2026-04-11"), round: 10 };
    const sunday = { ...fixture("b", "2026-04-12"), round: 10 };
    const next = { ...fixture("c", "2026-04-18"), round: 11 };
    expect(firstDateOfRoundsOn([saturday, sunday, next], "2026-04-12")).toBe("2026-04-11");
  });

  it("keeps the played date when that round starts on the same day", () => {
    expect(firstDateOfRoundsOn([fixture("a", "2026-04-15")], "2026-04-15")).toBe("2026-04-15");
  });
});

describe("fixtureDateAtScroll", () => {
  it("picks the date group that reached the top of the list", () => {
    expect(
      fixtureDateAtScroll([
        { iso: "2026-04-11", top: -80 },
        { iso: "2026-04-12", top: 8 },
        { iso: "2026-04-18", top: 240 },
      ]),
    ).toBe("2026-04-12");
  });
});
