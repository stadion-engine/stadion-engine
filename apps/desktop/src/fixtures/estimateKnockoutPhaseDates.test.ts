// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { FixtureView } from "../worker/messages";
import {
  estimateKnockoutPhaseDates,
  knockoutMonthSlotDate,
  knockoutRoundCount,
  nextWednesdayOnOrAfter,
  provisionalKnockoutDates,
} from "./estimateKnockoutPhaseDates";

function cupFixture(
  round: number,
  homeId: string,
  awayId: string,
  scheduledOn?: string,
): FixtureView {
  return {
    id: `cup-r${round}-${homeId}-${awayId}`,
    competitionId: "cup",
    competitionName: "Cup",
    round,
    homeId,
    awayId,
    homeName: homeId,
    awayName: awayId,
    homeScore: null,
    awayScore: null,
    ...(scheduledOn === undefined ? {} : { scheduledOn }),
  };
}

describe("nextWednesdayOnOrAfter", () => {
  it("keeps a Wednesday", () => {
    expect(nextWednesdayOnOrAfter("2026-08-12")).toBe("2026-08-12");
  });

  it("advances to the next Wednesday", () => {
    expect(nextWednesdayOnOrAfter("2026-08-10")).toBe("2026-08-12");
  });
});

describe("knockoutRoundCount", () => {
  it("pads non-power-of-two fields", () => {
    expect(knockoutRoundCount(6)).toBe(3);
    expect(knockoutRoundCount(4)).toBe(2);
    expect(knockoutRoundCount(8)).toBe(3);
  });
});

describe("estimateKnockoutPhaseDates", () => {
  it("projects semis and final after a quarter-final round", () => {
    const fixtures = [
      cupFixture(1, "a", "b", "2026-08-12"),
      cupFixture(1, "c", "d", "2026-08-12"),
      cupFixture(1, "e", "f", "2026-08-12"),
      cupFixture(1, "g", "h", "2026-08-12"),
    ];
    expect(estimateKnockoutPhaseDates(fixtures, "2026-08-01", 8)).toEqual([
      "2026-08-19",
      "2026-08-26",
    ]);
  });

  it("projects two later rounds when opening ties leave bye clubs for semis", () => {
    const fixtures = [cupFixture(1, "c", "d", "2026-08-12"), cupFixture(1, "e", "f", "2026-08-12")];
    expect(estimateKnockoutPhaseDates(fixtures, "2026-08-01", 6)).toEqual([
      "2026-08-19",
      "2026-08-26",
    ]);
  });

  it("projects the final when semis are already scheduled", () => {
    const fixtures = [
      cupFixture(1, "a", "b", "2026-08-12"),
      cupFixture(1, "c", "d", "2026-08-12"),
      cupFixture(1, "e", "f", "2026-08-12"),
      cupFixture(1, "g", "h", "2026-08-12"),
      cupFixture(2, "a", "c", "2026-08-19"),
      cupFixture(2, "e", "g", "2026-08-19"),
    ];
    expect(estimateKnockoutPhaseDates(fixtures, "2026-08-01", 8)).toEqual(["2026-08-26"]);
  });

  it("returns nothing when the final round already exists", () => {
    const fixtures = [
      cupFixture(1, "a", "b", "2026-08-12"),
      cupFixture(1, "c", "d", "2026-08-12"),
      cupFixture(2, "a", "c", "2026-08-19"),
    ];
    expect(estimateKnockoutPhaseDates(fixtures, "2026-08-01", 4)).toEqual([]);
  });

  it("uses the season cup progress when the open day has no fixtures", () => {
    expect(
      estimateKnockoutPhaseDates([], "2026-01-01", 8, {
        scheduledRounds: 1,
        lastFixtureDate: "2026-02-04",
      }),
    ).toEqual(["2026-02-11", "2026-02-18"]);
  });

  it("does not invent opening dates before the cup is drawn", () => {
    expect(
      estimateKnockoutPhaseDates([], "2026-01-01", 128, {
        scheduledRounds: 0,
      }),
    ).toEqual([]);
  });
});

describe("knockoutMonthSlotDate", () => {
  it("pins April 2026 to the first Wednesday", () => {
    expect(knockoutMonthSlotDate(2026, 4, 3)).toBe("2026-04-01");
  });

  it("pins June 2026 to the first Wednesday", () => {
    expect(knockoutMonthSlotDate(2026, 6, 3)).toBe("2026-06-03");
  });
});

describe("provisionalKnockoutDates", () => {
  const tacaParticipants = Array.from({ length: 128 }, (_, index) => `club-${index}`);

  it("keeps weekly estimates when the pack has no round months", () => {
    expect(
      provisionalKnockoutDates(
        {
          kind: "knockout",
          participantIds: ["a", "b", "c", "d", "e", "f", "g", "h"],
          scheduledRounds: 1,
          lastFixtureDate: "2026-02-04",
          preferredWeekday: 3,
        },
        "2026-01-01",
      ),
    ).toEqual(["2026-02-11", "2026-02-18"]);
  });

  it("places later national cup phases on the programmed months", () => {
    expect(
      provisionalKnockoutDates(
        {
          kind: "knockout",
          participantIds: tacaParticipants,
          scheduledRounds: 1,
          lastFixtureDate: "2026-03-18",
          preferredWeekday: 3,
          rules: {
            startDate: "2026-01-25",
            endDate: "2026-11-29",
            preferredWeekday: 3,
            legs: 2,
            roundMonths: [2, 4, 6, 8, 9, 10, 11],
            roundLegs: [2, 2, 2, 2, 2, 2, 1],
          },
        },
        "2026-03-18",
      ),
    ).toEqual([
      "2026-04-01",
      "2026-04-15",
      "2026-06-03",
      "2026-06-17",
      "2026-08-05",
      "2026-08-19",
      "2026-09-02",
      "2026-09-16",
      "2026-10-07",
      "2026-10-21",
      "2026-11-29",
    ]);
  });

  it("still hides later phases until the opening draw", () => {
    expect(
      provisionalKnockoutDates(
        {
          kind: "knockout",
          participantIds: tacaParticipants,
          scheduledRounds: 0,
          preferredWeekday: 3,
          rules: {
            startDate: "2026-01-25",
            endDate: "2026-11-29",
            preferredWeekday: 3,
            roundMonths: [2, 4, 6, 8, 9, 10, 11],
            roundLegs: [2, 2, 2, 2, 2, 2, 1],
          },
        },
        "2026-01-20",
      ),
    ).toEqual([]);
  });
});
