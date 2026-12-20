// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { formatFixtureFirstLeg, formatFixturePens, formatFixtureScore } from "./formatScore";

describe("formatScore", () => {
  it("formats the match score and penalties", () => {
    expect(formatFixtureScore({ homeScore: 1, awayScore: 0, homePens: null, awayPens: null })).toBe(
      "1–0",
    );
    expect(formatFixturePens({ homeScore: 1, awayScore: 1, homePens: 4, awayPens: 3 })).toBe(
      "(4–3) p",
    );
  });

  it("shows the first-leg score only on a return leg", () => {
    expect(
      formatFixtureFirstLeg({
        homeScore: 1,
        awayScore: 0,
        leg: 2,
        firstLegHome: 1,
        firstLegAway: 2,
      }),
    ).toBe("1–2");
    expect(
      formatFixtureFirstLeg({
        homeScore: 2,
        awayScore: 1,
        leg: 1,
        firstLegHome: 2,
        firstLegAway: 1,
      }),
    ).toBeNull();
  });
});
