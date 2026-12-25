// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { hydrateRustSeasonView, slimPackForRust, slimPackForRustAsync } from "./rustSimBridge";
import type { SeasonView } from "../worker/messages";

describe("hydrateRustSeasonView", () => {
  it("keeps a pack crest supplied by the Rust season view", () => {
    const crest = {
      kind: "svg" as const,
      markup: '<svg xmlns="http://www.w3.org/2000/svg" data-pack="1"></svg>',
    };
    const season = {
      seed: 1,
      teams: 1,
      seasonYear: 2026,
      competitions: [],
      standings: [],
      standingsByCompetitionId: {},
      clubs: [
        {
          id: "bra-a",
          name: "Porto Alegre",
          reputation: 5000,
          strategyId: "balanced",
          tacticsAxes: {
            mentality: 0.5,
            pressing: 0.5,
            defensiveLine: 0.5,
            width: 0.5,
            verticalSpread: 0.5,
          },
          lineup: [],
          preferredLineup: [],
          hasCustomLineup: false,
          preferredBench: [],
          hasCustomBench: false,
          squad: [],
          balance: 1,
          transferBudget: 1,
          wageBudget: 1,
          wageBill: 0,
          squadValue: 0,
          graphics: {
            primary: "#112233",
            secondary: "#ffffff",
            accent: "#c9a227",
            crest,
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
      currentDate: "2026-01-01",
      seasonStartDate: "2026-01-01",
      winterDate: "2026-07-01",
      transferWindowOpen: true,
      managedClubId: "bra-a",
    } as unknown as SeasonView;

    const hydrated = hydrateRustSeasonView(season);
    expect(hydrated.clubs[0]?.graphics.crest).toEqual(crest);
    expect(hydrated.clubs[0]?.graphics.primary).toBe("#112233");
    expect(hydrated.clubs[0]?.graphics.homeKitMarkup.length).toBeGreaterThan(0);
  });
});

describe("slimPackForRust", () => {
  it("keeps view-only nations and continental cups while slimming athlete details", () => {
    const slim = slimPackForRust(
      {
        manifest: { sport: "football", scope: { countryCode: "BRA" } },
        teams: [
          { id: "bra-a", name: "A", countryId: "BRA", crest: { kind: "svg", markup: "<svg/>" } },
          { id: "arg-a", name: "B", countryId: "ARG" },
          { id: "uru-a", name: "C", countryId: "URU" },
        ],
        athletes: [
          {
            id: "p1",
            teamId: "bra-a",
            name: "P1",
            currentAbility: 12,
            extra: "drop-me",
            attributes: {
              finishing: 14,
              shooting: 13,
              passing: 12,
              tackling: 11,
              positioning: 10,
              pace: 15,
              stamina: 16,
            },
          },
          { id: "p2", teamId: "arg-a" },
          { id: "p3", teamId: "uru-a" },
        ],
        competitions: [
          { id: "bra-league", format: "league_round_robin", legs: 2, teamIds: ["bra-a"] },
          { id: "arg-league", format: "league_round_robin", legs: 2, teamIds: ["arg-a"] },
          {
            id: "copa",
            format: "pure_knockout",
            legs: 2,
            teamIds: ["bra-a", "arg-a", "uru-a"],
            calendar: { type: "continental", phases: [{ type: "knockout" }] },
          },
        ],
        graphics: [{ teamId: "bra-a", crest: { kind: "svg", markup: "<svg/>" } }],
      },
      ["BRA"],
    ) as {
      teams: { id: string; crest?: unknown }[];
      athletes: { teamId: string; extra?: unknown; attributes?: Record<string, number> }[];
      competitions: { id: string; teamIds: string[]; calendar?: unknown }[];
      graphics?: unknown;
    };

    expect(slim.graphics).toBeUndefined();
    expect(slim.teams.map((t) => t.id)).toEqual(["bra-a", "arg-a", "uru-a"]);
    expect(slim.teams[0]?.crest).toBeUndefined();
    expect(slim.athletes.map((a) => a.teamId)).toEqual(["bra-a", "arg-a", "uru-a"]);
    expect(slim.athletes[0]?.extra).toBeUndefined();
    expect(slim.athletes[0]?.attributes?.finishing).toBe(14);
    expect(slim.competitions.map((c) => c.id)).toEqual(["bra-league", "arg-league", "copa"]);
    expect(slim.competitions[2]?.teamIds).toEqual(["bra-a", "arg-a", "uru-a"]);
  });

  it("keeps nations outside the playable selection", () => {
    const slim = slimPackForRust(
      {
        manifest: { sport: "football" },
        teams: [
          { id: "bra-a", name: "A", countryId: "BRA" },
          { id: "arg-a", name: "B", countryId: "ARG" },
          { id: "uru-a", name: "C", countryId: "URU" },
        ],
        athletes: [
          { id: "p1", teamId: "bra-a" },
          { id: "p2", teamId: "arg-a" },
          { id: "p3", teamId: "uru-a" },
        ],
        competitions: [
          { id: "bra-league", teamIds: ["bra-a"] },
          { id: "arg-league", teamIds: ["arg-a"] },
          { id: "copa", teamIds: ["bra-a", "arg-a", "uru-a"] },
        ],
      },
      ["BRA", "ARG"],
    ) as {
      teams: { id: string }[];
      competitions: { id: string }[];
    };

    expect(slim.teams.map((t) => t.id).sort()).toEqual(["arg-a", "bra-a", "uru-a"]);
    expect(slim.competitions.map((c) => c.id).sort()).toEqual(["arg-league", "bra-league", "copa"]);
  });
});

describe("hydrateRustSeasonView", () => {
  it("fills missing club graphics so the shell can render", () => {
    const season = {
      seed: 1,
      teams: 1,
      seasonYear: 2026,
      competitions: [],
      standings: [],
      standingsByCompetitionId: {},
      clubs: [
        {
          id: "bra-a",
          name: "A",
          reputation: 5000,
          strategyId: "balanced",
          tacticsAxes: {
            mentality: 0.5,
            pressing: 0.5,
            defensiveLine: 0.5,
            width: 0.5,
            verticalSpread: 0.5,
          },
          lineup: [],
          preferredLineup: [],
          hasCustomLineup: false,
          preferredBench: [],
          hasCustomBench: false,
          squad: [],
          balance: 1,
          transferBudget: 1,
          wageBudget: 1,
          wageBill: 0,
          squadValue: 0,
        },
      ],
      fixtures: [],
      marketEvents: [],
      financeLedger: [],
      phase: "playing",
      nextRound: 1,
      totalRounds: 1,
      lastPlayedRound: 0,
      currentDate: "2026-01-01",
      seasonStartDate: "2026-01-01",
      winterDate: "2026-07-01",
      transferWindowOpen: true,
      managedClubId: "bra-a",
    } as unknown as SeasonView;

    const hydrated = hydrateRustSeasonView(season);
    expect(hydrated.clubs[0]?.graphics.crest).toBeDefined();
    expect(hydrated.clubs[0]?.graphics.primary).toMatch(/^#/);
    expect(hydrated.clubs[0]?.graphics.homeKitMarkup.length).toBeGreaterThan(10);
  });

  it("uses lightweight graphics for non-managed clubs", () => {
    const season = {
      seed: 1,
      teams: 2,
      seasonYear: 2026,
      competitions: [],
      standings: [],
      standingsByCompetitionId: {},
      clubs: [
        {
          id: "managed",
          name: "Managed",
          reputation: 5000,
          strategyId: "balanced",
          tacticsAxes: {
            mentality: 0.5,
            pressing: 0.5,
            defensiveLine: 0.5,
            width: 0.5,
            verticalSpread: 0.5,
          },
          lineup: [],
          preferredLineup: [],
          hasCustomLineup: false,
          preferredBench: [],
          hasCustomBench: false,
          squad: [],
          balance: 1,
          transferBudget: 1,
          wageBudget: 1,
          wageBill: 0,
          squadValue: 0,
        },
        {
          id: "other",
          name: "Other FC",
          reputation: 4000,
          strategyId: "balanced",
          tacticsAxes: {
            mentality: 0.5,
            pressing: 0.5,
            defensiveLine: 0.5,
            width: 0.5,
            verticalSpread: 0.5,
          },
          lineup: [],
          preferredLineup: [],
          hasCustomLineup: false,
          preferredBench: [],
          hasCustomBench: false,
          squad: [],
          balance: 1,
          transferBudget: 1,
          wageBudget: 1,
          wageBill: 0,
          squadValue: 0,
        },
      ],
      fixtures: [],
      marketEvents: [],
      financeLedger: [],
      phase: "playing",
      nextRound: 1,
      totalRounds: 1,
      lastPlayedRound: 0,
      currentDate: "2026-01-01",
      seasonStartDate: "2026-01-01",
      winterDate: "2026-07-01",
      transferWindowOpen: true,
      managedClubId: "managed",
    } as unknown as SeasonView;

    const hydrated = hydrateRustSeasonView(season);
    expect(hydrated.clubs[0]?.graphics.homeKitMarkup.length).toBeGreaterThan(80);
    expect(hydrated.clubs[1]?.graphics.crest.kind).toBe("svg");
    expect(hydrated.clubs[1]?.graphics.homeKitMarkup.length).toBeLessThan(
      hydrated.clubs[0]!.graphics.homeKitMarkup.length,
    );
  });
});

describe("slimPackForRustAsync", () => {
  it("matches sync slim output", async () => {
    const pack = {
      manifest: { sport: "football" },
      teams: [
        { id: "bra-a", name: "A", countryId: "BRA" },
        { id: "arg-a", name: "B", countryId: "ARG" },
      ],
      athletes: [
        { id: "p1", teamId: "bra-a" },
        { id: "p2", teamId: "arg-a" },
      ],
      competitions: [{ id: "bra-league", teamIds: ["bra-a"] }],
    };
    const sync = slimPackForRust(pack, ["BRA"]) as {
      teams: { id: string }[];
      athletes: { teamId: string }[];
    };
    const asyncResult = (await slimPackForRustAsync(pack, ["BRA"])) as {
      teams: { id: string }[];
      athletes: { teamId: string }[];
    };
    expect(asyncResult.teams.map((t) => t.id)).toEqual(sync.teams.map((t) => t.id));
    expect(asyncResult.athletes.map((a) => a.teamId)).toEqual(sync.athletes.map((a) => a.teamId));
  });
});
