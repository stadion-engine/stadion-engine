// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CalendarContractError, parseCalendarStack, parseWorldCalendar } from "./calendar.js";
import type { ContinentId, MmDd } from "./calendar-schema.js";

function file(name: string): unknown {
  const path = fileURLToPath(new URL(`../../../data/${name}`, import.meta.url));
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  return parsed;
}

function files(): { world: unknown; continental: unknown; overrides: unknown; fallbacks: unknown } {
  return {
    world: file("world_calendar.json"),
    continental: file("continental_calendars.json"),
    overrides: file("national_overrides.json"),
    fallbacks: file("national_fallback_ranges.json"),
  };
}

describe("calendar files", () => {
  it("follow the contracts of calendar-schema.ts", () => {
    const stack = parseCalendarStack(files());
    expect(stack.continents).toHaveLength(6);
    expect(stack.overrides).toHaveLength(60);
    expect(stack.fallbacks).toHaveLength(13);
    const expected = stack.fallbacks.reduce((sum, profile) => sum + profile.expectedCountries, 0);
    expect(stack.overrides.length + expected).toBe(
      stack.world.nationalRolloverConstraints.defaultTotalCountriesTarget,
    );
  });

  it("keep the tick, the world rollover and each continental rollover apart", () => {
    const stack = parseCalendarStack(files());
    const tick: MmDd = stack.world.calendarBase.globalCalendarYearTick.date;
    const world: MmDd = stack.world.calendarBase.worldFootballSeasonRollover.date;
    expect(tick).toBe("01-01");
    expect(world).toBe("07-01");
    const rollovers = new Map<ContinentId, MmDd>(
      stack.continents.map((item) => [item.id, item.continentalRolloverDate]),
    );
    expect(Object.fromEntries(rollovers)).toEqual({
      SA: "01-05",
      OC: "01-10",
      NA: "06-16",
      EU: "06-20",
      AS: "06-25",
      AF: "06-28",
    });
    const reserved = new Set<MmDd>([tick, world, ...rollovers.values()]);
    expect(reserved.size).toBe(8);
    const loads = new Map<MmDd, number>();
    for (const country of stack.overrides) {
      expect(reserved.has(country.rolloverDate)).toBe(false);
      loads.set(country.rolloverDate, (loads.get(country.rolloverDate) ?? 0) + 1);
    }
    const cap = stack.world.nationalRolloverConstraints.maxCountriesPerRolloverDay;
    expect(cap).toBe(5);
    expect(Math.max(...loads.values())).toBeLessThanOrEqual(cap);
  });

  it("reject values outside the contract", () => {
    const badDate = structuredClone(files());
    const world = badDate.world as { calendarBase: { globalCalendarYearTick: { date: string } } };
    world.calendarBase.globalCalendarYearTick.date = "1-1";
    expect(() => parseWorldCalendar(badDate.world)).toThrow(CalendarContractError);

    const sharedRollover = structuredClone(files());
    const continental = sharedRollover.continental as {
      continents: { continentalRolloverDate: string }[];
    };
    const first = continental.continents[0];
    if (first === undefined) {
      throw new Error("no continent");
    }
    first.continentalRolloverDate = "07-01";
    expect(() => parseCalendarStack(sharedRollover)).toThrow(/world or continental rollover date/);
  });
});
