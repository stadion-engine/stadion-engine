// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SeasonView } from "../worker/messages";
import { applyFixtures, applyStandings, sliceNeeds, sliceRefetchNeeds } from "./seasonSlices";

function shell(): SeasonView {
  return {
    seed: 1,
    teams: 1,
    seasonYear: 2026,
    competitions: [],
    standings: [],
    standingsByCompetitionId: {},
    clubs: [
      {
        id: "a",
        name: "A",
        reputation: 1,
        strategyId: "balanced",
        tacticsAxes: {
          mentality: 0,
          pressing: 0,
          defensiveLine: 0,
          width: 0,
          verticalSpread: 0,
        },
        lineup: [],
        preferredLineup: [],
        hasCustomLineup: false,
        preferredBench: [],
        hasCustomBench: false,
        squad: [],
        balance: 0,
        transferBudget: 0,
        wageBudget: 0,
        wageBill: 0,
        squadValue: 0,
        graphics: {
          primary: "#111",
          secondary: "#eee",
          accent: "#111",
          crest: { kind: "svg", markup: "" },
          homeKitMarkup: "",
          awayKitMarkup: "",
        },
      },
    ],
    fixtures: [],
    marketEvents: [],
    financeLedger: [],
    phase: "playing",
    nextRound: 1,
    totalRounds: 1,
    lastPlayedRound: 0,
    currentDate: "2026-08-01",
    seasonStartDate: "2026-08-01",
    winterDate: "2026-12-01",
    transferWindowOpen: true,
  };
}

describe("season slices", () => {
  it("asks the league screen for a table and one day's fixtures", () => {
    expect(
      sliceNeeds({
        screen: "league",
        competitionId: "bra",
        clubId: null,
        date: "2026-08-01",
        managedClubId: null,
      }),
    ).toEqual({
      standings: true,
      fixtures: true,
      club: false,
      market: false,
      opponent: false,
      honours: true,
    });
  });

  it("asks the competition history tab for the honour roll", () => {
    expect(
      sliceNeeds({
        screen: "league",
        competitionId: "bra",
        clubId: null,
        date: "2026-08-01",
        managedClubId: null,
        leagueSub: "history",
      }),
    ).toEqual({
      standings: true,
      fixtures: true,
      club: false,
      market: false,
      opponent: false,
      honours: true,
    });
  });

  it("asks the club screen only for that squad", () => {
    expect(
      sliceNeeds({
        screen: "club",
        competitionId: null,
        clubId: "a",
        date: "2026-08-01",
        managedClubId: "a",
      }).club,
    ).toBe(true);
    expect(
      sliceNeeds({
        screen: "club",
        competitionId: null,
        clubId: "a",
        date: "2026-08-01",
        managedClubId: "a",
      }).fixtures,
    ).toBe(false);
  });

  it("merges one competition table and one day of fixtures onto the shell", () => {
    const withTable = applyStandings(shell(), "bra", {
      bra: [
        {
          participantId: "a",
          name: "A",
          played: 1,
          won: 1,
          drawn: 0,
          lost: 0,
          scoreFor: 2,
          scoreAgainst: 0,
          points: 3,
        },
      ],
    });
    const withDay = applyFixtures(
      withTable,
      [
        {
          id: "fx-1",
          competitionId: "bra",
          competitionName: "Série A",
          round: 1,
          homeId: "a",
          awayId: "b",
          homeName: "A",
          awayName: "B",
          homeScore: null,
          awayScore: null,
          scheduledOn: "2026-08-01",
        },
      ],
      "2026-08-01",
    );
    expect(withDay.standings[0]?.name).toBe("A");
    expect(withDay.fixtures).toHaveLength(1);
    expect(withDay.fixturesDate).toBe("2026-08-01");
    expect(withDay.clubs[0]?.squad).toEqual([]);
  });

  it("asks custom dashboards for tables, fixtures, and the managed squad", () => {
    expect(
      sliceNeeds({
        screen: "custom",
        competitionId: "bra",
        clubId: "a",
        date: "2026-08-01",
        managedClubId: "a",
      }),
    ).toEqual({
      standings: true,
      fixtures: true,
      club: true,
      market: false,
      opponent: false,
      honours: false,
    });
  });

  it("loads honours when the league history tab opens", () => {
    expect(
      sliceRefetchNeeds(
        {
          screen: "league",
          competitionId: "bra",
          clubId: null,
          date: "2026-08-01",
          managedClubId: null,
          leagueSub: "history",
        },
        {
          epoch: 1,
          competitionId: "bra",
          fixturesDate: "league:all",
          clubKey: null,
          marketClubId: null,
          honoursLoaded: false,
        },
        1,
      ),
    ).toEqual({
      standings: false,
      fixtures: false,
      club: false,
      market: false,
      opponent: false,
      honours: true,
    });
  });

  it("keeps the full league fixture list when the browsed date changes", () => {
    expect(
      sliceRefetchNeeds(
        {
          screen: "league",
          competitionId: "bra",
          clubId: null,
          date: "2026-08-08",
          managedClubId: null,
        },
        {
          epoch: 1,
          competitionId: "bra",
          fixturesDate: "league:all",
          clubKey: null,
          marketClubId: null,
          honoursLoaded: false,
        },
        1,
      ),
    ).toEqual({
      standings: false,
      fixtures: false,
      club: false,
      market: false,
      opponent: false,
      honours: true,
    });
  });
});
