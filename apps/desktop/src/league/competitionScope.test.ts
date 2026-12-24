// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { CompetitionView, SeasonView } from "../worker/messages";
import {
  buildLeagueScopeCatalog,
  competitionBelongsToScope,
  competitionLeagueScope,
  competitionsForScope,
  countryLeagueStructure,
  defaultLeagueCompetitionId,
} from "./competitionScope";

function competition(
  partial: Partial<CompetitionView> & Pick<CompetitionView, "id" | "name" | "kind">,
): CompetitionView {
  return {
    reputation: 5000,
    participantIds: [],
    ...partial,
  };
}

function season(competitions: CompetitionView[], managedClubId?: string): SeasonView {
  return {
    seed: 1,
    teams: 2,
    seasonYear: 2026,
    competitions,
    standings: [],
    standingsByCompetitionId: {},
    clubs: managedClubId
      ? [
          {
            id: managedClubId,
            name: "Home",
            nationId: "BRA",
            reputation: 5000,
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
              accent: "#0a0",
              crest: { kind: "svg", markup: "<svg></svg>" },
              homeKitMarkup: "",
              awayKitMarkup: "",
            },
          },
        ]
      : [],
    fixtures: [],
    marketEvents: [],
    financeLedger: [],
    phase: "playing",
    nextRound: 1,
    totalRounds: 1,
    lastPlayedRound: 0,
    currentDate: "2026-01-01",
    seasonStartDate: "2026-01-01",
    winterDate: "2026-06-01",
    transferWindowOpen: false,
    ...(managedClubId ? { managedClubId } : {}),
  };
}

const world = [
  competition({
    id: "bra-1",
    name: "Série A",
    kind: "roundRobin",
    tier: 1,
    pyramidId: "country:BRA",
    nationCode: "BRA",
  }),
  competition({
    id: "bra-2",
    name: "Série B",
    kind: "roundRobin",
    tier: 2,
    pyramidId: "country:BRA",
    nationCode: "BRA",
  }),
  competition({
    id: "bra-cup",
    name: "Copa Nacional do Brasil",
    kind: "knockout",
    pyramidId: "country:BRA",
    nationCode: "BRA",
  }),
  competition({
    id: "bra-rs",
    name: "Campeonato Regional",
    kind: "roundRobin",
    tier: 1,
    pyramidId: "region:BRA-RS",
    nationCode: "BRA",
  }),
  competition({
    id: "arg-1",
    name: "Primera División",
    kind: "roundRobin",
    tier: 1,
    pyramidId: "country:ARG",
    nationCode: "ARG",
  }),
  competition({
    id: "sa_continental_cup",
    name: "Copa Continental",
    kind: "knockout",
    pyramidId: "continental:SA",
  }),
  competition({
    id: "ucl",
    name: "Copa dos Campeões",
    kind: "knockout",
    pyramidId: "continental:EU",
  }),
  competition({
    id: "world_club_world_cup",
    name: "Mundial de Clubes",
    kind: "roundRobin",
    format: "league_cup_hybrid",
    pyramidId: "world:clubs",
  }),
  competition({
    id: "world_intercontinental_club_cup",
    name: "Copa Intercontinental de Clubes",
    kind: "knockout",
    pyramidId: "world:clubs",
  }),
];

describe("competitionLeagueScope", () => {
  it("reads world, continent, country, and region pyramids", () => {
    expect(competitionLeagueScope(world[7]!)).toEqual({ kind: "world" });
    expect(competitionLeagueScope(world[8]!)).toEqual({ kind: "world" });
    expect(competitionLeagueScope(world[5]!)).toEqual({ kind: "continent", continent: "SA" });
    expect(competitionLeagueScope(world[0]!)).toEqual({ kind: "country", countryCode: "BRA" });
    expect(competitionLeagueScope(world[3]!)).toEqual({ kind: "country", countryCode: "BRA" });
  });
});

describe("countryLeagueStructure", () => {
  it("keeps national divisions, cups, and regions apart", () => {
    const brazil = competitionsForScope(world, { kind: "country", countryCode: "BRA" });
    const structure = countryLeagueStructure(brazil);
    expect(structure.leagues.map((item) => item.id)).toEqual(["bra-1", "bra-2"]);
    expect(structure.cups.map((item) => item.id)).toEqual(["bra-cup"]);
    expect(structure.regions.map((item) => item.id)).toEqual(["BRA-RS"]);
    expect(brazil.map((item) => item.id)).toEqual(["bra-1", "bra-2", "bra-cup", "bra-rs"]);
  });
});

describe("competitionBelongsToScope", () => {
  it("keeps national and continental competitions inside their continent and the world", () => {
    expect(competitionBelongsToScope(world[0]!, { kind: "world" })).toBe(true);
    expect(competitionBelongsToScope(world[0]!, { kind: "continent", continent: "SA" })).toBe(true);
    expect(competitionBelongsToScope(world[0]!, { kind: "continent", continent: "EU" })).toBe(
      false,
    );
    expect(competitionBelongsToScope(world[0]!, { kind: "country", countryCode: "BRA" })).toBe(
      true,
    );
    expect(competitionBelongsToScope(world[5]!, { kind: "continent", continent: "SA" })).toBe(true);
    expect(competitionBelongsToScope(world[7]!, { kind: "world" })).toBe(true);
    expect(competitionsForScope(world, { kind: "world" }).map((item) => item.id)).toEqual([
      "world_club_world_cup",
      "world_intercontinental_club_cup",
    ]);
    expect(competitionBelongsToScope(world[7]!, { kind: "continent", continent: "SA" })).toBe(
      false,
    );
  });
});

describe("buildLeagueScopeCatalog", () => {
  it("lists continents and countries without mixing competitions", () => {
    const catalog = buildLeagueScopeCatalog(season(world));
    expect(catalog.hasWorld).toBe(true);
    expect(catalog.continents).toEqual(["SA", "EU"]);
    expect(catalog.countries.map((country) => country.code)).toEqual(["ARG", "BRA"]);
    expect(
      competitionsForScope(world, { kind: "continent", continent: "SA" }).map((item) => item.id),
    ).toEqual(["sa_continental_cup"]);
  });
});

describe("continental competition order", () => {
  it("orders European continental competitions by level instead of name", () => {
    const europe = [
      competition({
        id: "eu_continental_trophy",
        name: "Copa Continental da Europa",
        kind: "roundRobin",
        tier: 1,
        format: "league_cup_hybrid",
        pyramidId: "continental:EU",
      }),
      competition({
        id: "eu_continental_supercup",
        name: "Supercopa Continental da Europa",
        kind: "knockout",
        tier: 1,
        format: "super_cup",
        pyramidId: "continental:EU",
      }),
      competition({
        id: "eu_club_cup",
        name: "Copa de Clubes da Europa",
        kind: "roundRobin",
        tier: 1,
        format: "league_cup_hybrid",
        pyramidId: "continental:EU",
      }),
      competition({
        id: "eu_continental_cup",
        name: "Copa Continental da Europa",
        kind: "roundRobin",
        tier: 1,
        format: "league_cup_hybrid",
        pyramidId: "continental:EU",
      }),
    ];

    expect(
      competitionsForScope(europe, { kind: "continent", continent: "EU" }).map((item) => item.id),
    ).toEqual([
      "eu_continental_cup",
      "eu_club_cup",
      "eu_continental_trophy",
      "eu_continental_supercup",
    ]);
  });

  it("orders the South American continental competitions by level", () => {
    const southAmerica = [
      competition({
        id: "sa_continental_supercup",
        name: "Supercopa Continental da América do Sul",
        kind: "knockout",
        tier: 1,
        format: "super_cup",
        pyramidId: "continental:SA",
      }),
      competition({
        id: "sa_club_cup",
        name: "Copa de Clubes da América do Sul",
        kind: "roundRobin",
        tier: 1,
        format: "league_cup_hybrid",
        pyramidId: "continental:SA",
      }),
      competition({
        id: "sa_continental_cup",
        name: "Copa Continental da América do Sul",
        kind: "roundRobin",
        tier: 1,
        format: "league_cup_hybrid",
        pyramidId: "continental:SA",
      }),
    ];

    expect(
      competitionsForScope(southAmerica, { kind: "continent", continent: "SA" }).map(
        (item) => item.id,
      ),
    ).toEqual(["sa_continental_cup", "sa_club_cup", "sa_continental_supercup"]);
  });
});

describe("defaultLeagueCompetitionId", () => {
  it("opens the managed club country on the top division", () => {
    expect(defaultLeagueCompetitionId(season(world, "home"))).toBe("bra-1");
  });
});
