// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SeasonView } from "../worker/messages";
import {
  DAY_ADVANCE_PER_MATCH_MS,
  dayAdvanceFocusIndex,
  dayAdvanceMinMs,
  dayAdvanceVisibleCount,
  dayHasMatches,
  daysToAdvance,
  fixturesForClubCountry,
  revealStepMs,
} from "./dayAdvance";

describe("fixturesForClubCountry", () => {
  const season = {
    clubs: [
      { id: "bra_a", name: "Brasil A", nationId: "BRA" },
      { id: "bra_b", name: "Brasil B", nationId: "BRA" },
      { id: "arg_a", name: "Argentina A", nationId: "ARG" },
      { id: "arg_b", name: "Argentina B", nationId: "ARG" },
    ],
    competitions: [
      {
        id: "bra_serie_a",
        name: "Série A",
        kind: "roundRobin",
        nationCode: "BRA",
        pyramidId: "country:BRA",
        participantIds: [],
        reputation: 1,
      },
      {
        id: "arg_div_1",
        name: "Primera",
        kind: "roundRobin",
        nationCode: "ARG",
        pyramidId: "country:ARG",
        participantIds: [],
        reputation: 1,
      },
      {
        id: "sa_continental_cup",
        name: "Copa Continental da América do Sul",
        kind: "custom",
        pyramidId: "continental:SA",
        participantIds: [],
        reputation: 1,
      },
    ],
  } as unknown as SeasonView;

  const fixture = (id: string, competitionId: string, homeId: string, awayId: string) =>
    ({
      id,
      competitionId,
      homeId,
      awayId,
      homeName: homeId,
      awayName: awayId,
      scheduledOn: "2026-03-01",
      round: 1,
    }) as SeasonView["fixtures"][number];

  it("keeps matches from the followed club's country and its continental matches", () => {
    const fixtures = [
      fixture("1", "bra_serie_a", "bra_a", "bra_b"),
      fixture("2", "arg_div_1", "arg_a", "arg_b"),
      fixture("3", "sa_continental_cup__PHASE__Group Stage__GROUP__1", "bra_a", "arg_a"),
      fixture("4", "sa_continental_cup__PHASE__Group Stage__GROUP__2", "arg_a", "arg_b"),
    ];
    expect(fixturesForClubCountry(season, fixtures, "bra_a").map((item) => item.id)).toEqual([
      "1",
      "3",
    ]);
  });
});

describe("revealStepMs", () => {
  it("keeps each simulated match on screen for the reading beat", () => {
    expect(revealStepMs(1)).toBe(DAY_ADVANCE_PER_MATCH_MS);
    expect(revealStepMs(10)).toBe(DAY_ADVANCE_PER_MATCH_MS);
    expect(revealStepMs(64)).toBe(DAY_ADVANCE_PER_MATCH_MS);
  });
});

describe("dayAdvanceMinMs", () => {
  it("holds empty days for less time than match days", () => {
    expect(dayAdvanceMinMs(0)).toBeLessThan(dayAdvanceMinMs(1));
  });

  it("multiplies the reading beat by the number of simulated matches", () => {
    expect(dayAdvanceMinMs(1)).toBe(DAY_ADVANCE_PER_MATCH_MS);
    expect(dayAdvanceMinMs(8)).toBe(8 * DAY_ADVANCE_PER_MATCH_MS);
  });
});

describe("dayHasMatches", () => {
  it("reads the calendar count even when the fixture slice is another day", () => {
    const season = {
      currentDate: "2026-04-12",
      fixtures: [],
      fixtureDays: [{ date: "2026-04-12", count: 10, competitionIds: [], competitionNames: [] }],
    } as unknown as SeasonView;
    expect(dayHasMatches(season, "2026-04-12")).toBe(true);
    expect(dayHasMatches(season, "2026-04-13")).toBe(false);
  });
});

describe("dayAdvanceFocusIndex", () => {
  it("keeps the first match centered until the first score appears", () => {
    expect(dayAdvanceFocusIndex(0, 8)).toBe(0);
  });

  it("centers the match whose score just appeared", () => {
    expect(dayAdvanceFocusIndex(1, 8)).toBe(0);
    expect(dayAdvanceFocusIndex(4, 8)).toBe(3);
    expect(dayAdvanceFocusIndex(8, 8)).toBe(7);
  });
});

describe("dayAdvanceVisibleCount", () => {
  it("keeps an odd window so the current match stays centered", () => {
    expect(dayAdvanceVisibleCount(334, 62, 6)).toBe(5);
    expect(dayAdvanceVisibleCount(400, 62, 6)).toBe(5);
    expect(dayAdvanceVisibleCount(80, 62, 6)).toBe(3);
  });
});

describe("daysToAdvance", () => {
  function season(partial: Partial<SeasonView>): SeasonView {
    return {
      currentDate: "2026-04-12",
      winterDate: "2026-06-30",
      fixtures: [],
      fixtureDays: [],
      ...partial,
    } as SeasonView;
  }

  it("plays a match day one day at a time", () => {
    expect(
      daysToAdvance(
        season({
          fixtureDays: [{ date: "2026-04-12", count: 4, competitionIds: [], competitionNames: [] }],
        }),
      ),
    ).toBe(1);
  });

  it("jumps empty days and stops on the next match day", () => {
    expect(
      daysToAdvance(
        season({
          fixtureDays: [{ date: "2026-04-15", count: 2, competitionIds: [], competitionNames: [] }],
        }),
      ),
    ).toBe(3);
  });

  it("never skips more than 7 empty days", () => {
    expect(daysToAdvance(season({ fixtureDays: [] }))).toBe(7);
  });

  it("stops on a cup draw day", () => {
    expect(
      daysToAdvance(
        season({
          fixtureDays: [],
          drawDays: [
            {
              date: "2026-04-14",
              competitionId: "bra_copa",
              competitionName: "Copa Nacional do Brasil",
              round: 1,
              done: false,
              ties: [],
            },
          ],
        }),
      ),
    ).toBe(2);
  });

  it("skips a cup draw the managed club is not in", () => {
    expect(
      daysToAdvance(
        season({
          managedClubId: "bra_sao_paulo",
          competitions: [],
          fixtureDays: [],
          drawDays: [
            {
              date: "2026-04-14",
              competitionId: "arg_copa",
              competitionName: "Copa Argentina",
              round: 1,
              done: false,
              ties: [],
              pots: [
                {
                  index: 1,
                  clubs: [
                    { id: "arg_clube_sul", name: "Clube Sul", regionId: "BA", reputation: 8000 },
                  ],
                },
              ],
            },
          ],
        }),
      ),
    ).toBe(7);
  });

  it("skips a cup draw the focused observer club is not in", () => {
    expect(
      daysToAdvance(
        season({
          competitions: [],
          fixtureDays: [],
          drawDays: [
            {
              date: "2026-04-14",
              competitionId: "bra_copa",
              competitionName: "Copa Nacional do Brasil",
              round: 1,
              done: false,
              ties: [],
              pots: [
                {
                  index: 1,
                  clubs: [
                    { id: "bra_sao_paulo", name: "São Paulo", regionId: "SP", reputation: 8000 },
                  ],
                },
              ],
            },
          ],
        }),
        "arg_buenos_aires",
      ),
    ).toBe(7);
  });
});
