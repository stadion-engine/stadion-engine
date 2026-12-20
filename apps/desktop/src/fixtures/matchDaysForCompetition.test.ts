// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { matchDaysForCompetition } from "./matchDaysForCompetition";

const saturday = {
  date: "2026-04-04",
  count: 64,
  competitionIds: [
    "bra_serie_a",
    "bra_serie_b",
    "bra_serie_c",
    "bra_serie_d",
    "bra_serie_e",
    "bra_serie_f",
  ],
  competitionNames: ["Série A", "Série B", "Série C", "Série D", "Série E", "Série F"],
  countsByCompetitionId: {
    bra_serie_a: 10,
    bra_serie_b: 10,
    bra_serie_c: 10,
    bra_serie_d: 10,
    bra_serie_e: 12,
    bra_serie_f: 12,
  },
};

describe("matchDaysForCompetition", () => {
  it("shows the division count, not the Saturday total", () => {
    expect(matchDaysForCompetition([saturday], "bra_serie_a")).toEqual([
      {
        iso: "2026-04-04",
        count: 10,
        competitions: saturday.competitionNames,
      },
    ]);
  });

  it("keeps the day total when no competition is selected", () => {
    expect(matchDaysForCompetition([saturday], null)[0]?.count).toBe(64);
  });

  it("does not reuse the Saturday total when per-division counts are missing", () => {
    const withoutCounts = {
      date: saturday.date,
      count: saturday.count,
      competitionIds: saturday.competitionIds,
      competitionNames: saturday.competitionNames,
    };
    expect(matchDaysForCompetition([withoutCounts], "bra_serie_a")[0]?.count).toBe(0);
  });
});
