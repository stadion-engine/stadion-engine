// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { FixtureView } from "../worker/messages";
import { estimateKnockoutPhaseDates, nextWednesdayOnOrAfter } from "./estimateKnockoutPhaseDates";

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

describe("estimateKnockoutPhaseDates", () => {
  it("projects semis and final after a quarter-final round", () => {
    const fixtures = [
      cupFixture(1, "a", "b", "2026-08-12"),
      cupFixture(1, "c", "d", "2026-08-12"),
      cupFixture(1, "e", "f", "2026-08-12"),
      cupFixture(1, "g", "h", "2026-08-12"),
    ];
    expect(estimateKnockoutPhaseDates(fixtures, "2026-08-01")).toEqual([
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
    expect(estimateKnockoutPhaseDates(fixtures, "2026-08-01")).toEqual(["2026-08-26"]);
  });

  it("returns nothing when the final round already exists", () => {
    const fixtures = [
      cupFixture(1, "a", "b", "2026-08-12"),
      cupFixture(1, "c", "d", "2026-08-12"),
      cupFixture(2, "a", "c", "2026-08-19"),
    ];
    expect(estimateKnockoutPhaseDates(fixtures, "2026-08-01")).toEqual([]);
  });
});
