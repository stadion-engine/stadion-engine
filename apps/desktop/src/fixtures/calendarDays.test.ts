// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  adjacentCalendarDate,
  buildCalendarDays,
  mergeCalendarMatchDays,
  resolveLastPlayedCalendarDate,
  resolveSelectedCalendarDate,
  scrollTopToCenterItem,
} from "./calendarDays";

describe("buildCalendarDays", () => {
  it("keeps match days and future provisional cup dates", () => {
    const days = buildCalendarDays({
      fixtures: [],
      matchDays: [
        { iso: "2026-04-11", count: 10 },
        { iso: "2026-04-18", count: 10 },
      ],
      currentDate: "2026-04-12",
      provisionalDates: ["2026-04-01", "2026-05-06"],
    });
    expect(days.map((day) => day.iso)).toEqual(["2026-04-11", "2026-04-18", "2026-05-06"]);
    expect(days[2]?.provisional).toBe(true);
  });

  it("keeps a cup draw date even when that day has no fixtures", () => {
    const days = buildCalendarDays({
      fixtures: [],
      matchDays: [{ iso: "2026-04-18", count: 10 }],
      currentDate: "2026-04-12",
      drawDates: ["2026-04-04"],
    });
    expect(days.map((day) => day.iso)).toEqual(["2026-04-04", "2026-04-18"]);
    expect(days[0]?.draw).toBe(true);
  });
});

describe("resolveSelectedCalendarDate", () => {
  const days = buildCalendarDays({
    fixtures: [],
    matchDays: [
      { iso: "2026-04-11", count: 10 },
      { iso: "2026-04-18", count: 10 },
    ],
    currentDate: "2026-04-12",
  });

  it("prefers the selected day, then today, then the next match day", () => {
    expect(resolveSelectedCalendarDate(days, "2026-04-18", "2026-04-12")).toBe("2026-04-18");
    expect(resolveSelectedCalendarDate(days, null, "2026-04-11")).toBe("2026-04-11");
    expect(resolveSelectedCalendarDate(days, null, "2026-04-12")).toBe("2026-04-18");
  });
});

describe("resolveLastPlayedCalendarDate", () => {
  const days = buildCalendarDays({
    fixtures: [],
    matchDays: [
      { iso: "2026-04-11", count: 10 },
      { iso: "2026-04-18", count: 10 },
    ],
    currentDate: "2026-04-12",
  });

  it("opens on the last completed match day", () => {
    expect(resolveLastPlayedCalendarDate(days, "2026-04-11", "2026-04-12")).toBe("2026-04-11");
  });

  it("falls back to today or the next match day before any result", () => {
    expect(resolveLastPlayedCalendarDate(days, undefined, "2026-04-12")).toBe("2026-04-18");
  });
});

describe("adjacentCalendarDate", () => {
  const days = buildCalendarDays({
    fixtures: [],
    matchDays: [
      { iso: "2026-04-11", count: 10 },
      { iso: "2026-04-18", count: 10 },
      { iso: "2026-04-25", count: 10 },
    ],
    currentDate: "2026-04-18",
  });

  it("moves to the previous or next match day", () => {
    expect(adjacentCalendarDate(days, "2026-04-18", -1)).toBe("2026-04-11");
    expect(adjacentCalendarDate(days, "2026-04-18", 1)).toBe("2026-04-25");
    expect(adjacentCalendarDate(days, "2026-04-11", -1)).toBeNull();
  });
});

describe("scrollTopToCenterItem", () => {
  it("centers the selected date when the list can scroll both ways", () => {
    expect(scrollTopToCenterItem(200, 40, 200, 600)).toBe(120);
  });

  it("keeps the first and last dates against the edges", () => {
    expect(scrollTopToCenterItem(0, 40, 200, 600)).toBe(0);
    expect(scrollTopToCenterItem(560, 40, 200, 600)).toBe(400);
  });
});

describe("mergeCalendarMatchDays", () => {
  it("sums matches that share a date across competitions", () => {
    expect(
      mergeCalendarMatchDays([
        [{ iso: "2026-04-11", count: 10, competitions: ["Série A"] }],
        [
          { iso: "2026-04-11", count: 1, competitions: ["Copa"] },
          { iso: "2026-04-15", count: 1, competitions: ["Copa"] },
        ],
      ]),
    ).toEqual([
      { iso: "2026-04-11", count: 11, competitions: ["Série A", "Copa"] },
      { iso: "2026-04-15", count: 1, competitions: ["Copa"] },
    ]);
  });
});
