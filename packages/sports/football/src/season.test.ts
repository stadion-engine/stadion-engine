// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackTeamRow } from "@stadion-engine/data";
import { loadDataPackFromDirectory } from "@stadion-engine/data/node";
import { sortStandings } from "@stadion-engine/kernel";
import { resolveDataPacks } from "@stadion-engine/pack-resolver";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  footballCampaignFromSavePayload,
  footballSavePayloadFromCampaign,
  rehydrateFootballPayload,
} from "./save.js";
import {
  advanceFootballDay,
  advanceFootballDays,
  advanceFootballMatchday,
  createFootballCampaign,
  createFootballCampaignFromDataPack,
  createFootballCampaignFromResolvedPacks,
  playFootballCampaignToEnd,
  playFootballCampaignToEndByDay,
  primaryLeague,
  primaryPhaseStandingsIdFor,
  primaryStandings,
  runFootballSeason,
  runFootballSeasons,
  startNextFootballSeason,
} from "./season.js";
import { isFixtureOfCompetition } from "./schedule.js";
import { createFootballSportPack } from "./sport-pack.js";

const samplePackDir = fileURLToPath(
  new URL("../../../data/fixtures/sample-fictional", import.meta.url),
);

describe("runFootballSeason", () => {
  it("produces a complete deterministic table for an 8-club multi-division universe", () => {
    const a = runFootballSeason({ seed: 42, teams: 8 });
    const b = runFootballSeason({ seed: 42, teams: 8 });

    expect(a.standings).toEqual(b.standings);
    expect(a.marketEvents).toEqual(b.marketEvents);
    expect(a.universe.competitions.length).toBe(3);
    expect(a.standings).toHaveLength(4);
    expect(a.standings.every((row) => row.played === 6)).toBe(true);
    expect(a.standings[0]?.points).toBeGreaterThan(0);
    expect(a.marketEvents.length).toBeGreaterThan(0);
  });

  it("keeps a single league when fewer than 4 clubs", () => {
    const result = runFootballSeason({ seed: 3, teams: 3 });
    expect(result.universe.competitions).toHaveLength(1);
    expect(result.standings).toHaveLength(3);
  });
});

describe("observer campaign", () => {
  it("matchday advances match a full runFootballSeason with the same seed", () => {
    const full = runFootballSeason({ seed: 42, teams: 8 });
    const campaign = createFootballCampaign({ seed: 42, teams: 8 });
    expect(campaign.phase).toBe("playing");
    expect(campaign.nextRound).toBe(1);
    expect(campaign.fixtures.every((fixture) => fixture.result === undefined)).toBe(true);

    playFootballCampaignToEnd(campaign);

    expect(campaign.phase).toBe("ended");
    expect(primaryStandings(campaign)).toEqual(full.standings);
    expect(campaign.marketEvents).toEqual(full.marketEvents);
    expect(campaign.fixtures.map((fixture) => fixture.result)).toEqual(
      full.fixtures.map((fixture) => fixture.result),
    );
  });

  it("pauses mid-season with only k rounds played (single league)", () => {
    const campaign = createFootballCampaign({ seed: 99, teams: 2 });
    const k = 1;
    advanceFootballMatchday(campaign);

    expect(campaign.phase).toBe("playing");
    expect(campaign.nextRound).toBe(campaign.rounds[k]);
    const played = primaryStandings(campaign).map((row) => row.played);
    expect(played.every((value) => value === k)).toBe(true);
  });

  it("runs the winter window once on the winter round", () => {
    const campaign = createFootballCampaign({ seed: 7, teams: 2 });
    const summerEvents = campaign.marketEvents.length;
    expect(summerEvents).toBeGreaterThan(0);

    while (campaign.phase === "playing" && campaign.nextRound !== campaign.winterRound) {
      advanceFootballMatchday(campaign);
    }
    expect(campaign.winterDone).toBe(false);
    expect(campaign.nextRound).toBe(campaign.winterRound);

    advanceFootballMatchday(campaign);
    expect(campaign.winterDone).toBe(true);
    const afterWinter = campaign.marketEvents.length;
    expect(afterWinter).toBeGreaterThan(summerEvents);

    const beforeMore = campaign.marketEvents.length;
    advanceFootballMatchday(campaign);
    expect(campaign.marketEvents.length).toBe(beforeMore);
  });

  it("round-trips a mid-campaign save and continues from the same nextRound", () => {
    const campaign = createFootballCampaign({ seed: 55, teams: 2 });
    advanceFootballMatchday(campaign);
    const nextRound = campaign.nextRound;
    const payload = rehydrateFootballPayload(footballSavePayloadFromCampaign(campaign));
    const resumed = footballCampaignFromSavePayload(payload, 55);
    expect(resumed).not.toBeNull();
    expect(resumed!.nextRound).toBe(nextRound);
    expect(resumed!.phase).toBe("playing");

    playFootballCampaignToEnd(resumed!);
    const full = runFootballSeason({ seed: 55, teams: 2 });
    expect(primaryStandings(resumed!)).toEqual(full.standings);
  });

  it("starts a campaign from a football data pack with Brazilian league system", () => {
    const loaded = loadDataPackFromDirectory(samplePackDir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const campaign = createFootballCampaignFromDataPack(loaded.pack, { seed: 42 });
    expect(campaign.phase).toBe("playing");
    // 124 teams across 4 divisions (20+20+20+64) + cup
    expect(campaign.teams).toBe(124);
    expect(campaign.universe.participants).toHaveLength(124);
    // 4 divisions (Serie A, B, C, D) + national cup
    expect(campaign.universe.competitions).toHaveLength(5);
    expect(campaign.fixtures.every((fixture) => fixture.result === undefined)).toBe(true);

    // First matchday is the Copa opening round in February; advance until the first division kicks off in April.
    advanceFootballMatchday(campaign);
    expect(campaign.fixtures.some((fixture) => fixture.result !== undefined)).toBe(true);

    let guard = 0;
    while (guard < 25 && !primaryStandings(campaign).some((row) => row.played >= 1)) {
      advanceFootballMatchday(campaign);
      guard += 1;
    }
    const primary = primaryStandings(campaign);
    expect(primary.some((row) => row.played >= 1)).toBe(true);
  });
});

describe("calendar day campaign", () => {
  it("assigns scheduledOn and advances rest days without playing", () => {
    const campaign = createFootballCampaign({ seed: 42, teams: 2 });
    expect(campaign.currentDate).toBe(campaign.seasonStartDate);
    expect(campaign.fixtures.every((fixture) => Boolean(fixture.scheduledOn))).toBe(true);

    const firstDate = campaign.fixtures.find((fixture) => fixture.round === 1)?.scheduledOn;
    expect(firstDate).toBe(campaign.currentDate);

    advanceFootballDay(campaign);
    expect(primaryStandings(campaign).every((row) => row.played === 1)).toBe(true);
    expect(campaign.currentDate > (firstDate ?? "")).toBe(true);

    const midDate = campaign.currentDate;
    const playedBefore = primaryStandings(campaign)[0]?.played ?? 0;
    let guard = 0;
    while (
      campaign.phase === "playing" &&
      campaign.fixtures.every(
        (fixture) => fixture.scheduledOn !== campaign.currentDate || Boolean(fixture.result),
      ) &&
      guard < 10
    ) {
      advanceFootballDay(campaign);
      guard += 1;
    }
    expect(campaign.currentDate > midDate).toBe(true);
    expect((primaryStandings(campaign)[0]?.played ?? 0) >= playedBefore).toBe(true);
  });

  it("never double-books a club on the same day", () => {
    const campaign = createFootballCampaign({ seed: 42, teams: 8 });
    const byDate = new Map<string, string[]>();
    for (const fixture of campaign.fixtures) {
      const date = fixture.scheduledOn;
      if (!date) continue;
      const list = byDate.get(date) ?? [];
      list.push(...fixture.participantIds);
      byDate.set(date, list);
    }
    for (const [, clubs] of byDate) {
      expect(new Set(clubs).size).toBe(clubs.length);
    }
  });

  it("runs winter window on winterDate via day advance", () => {
    const campaign = createFootballCampaign({ seed: 7, teams: 2 });
    const summerEvents = campaign.marketEvents.length;
    expect(campaign.winterDone).toBe(false);

    while (campaign.phase === "playing" && campaign.currentDate !== campaign.winterDate) {
      advanceFootballDay(campaign);
    }
    expect(campaign.currentDate).toBe(campaign.winterDate);
    expect(campaign.winterDone).toBe(false);

    advanceFootballDay(campaign);
    expect(campaign.winterDone).toBe(true);
    expect(campaign.marketEvents.length).toBeGreaterThan(summerEvents);
  });

  it("round-trips currentDate through save/load", () => {
    const campaign = createFootballCampaign({ seed: 55, teams: 2 });
    advanceFootballDays(campaign, 3);
    const date = campaign.currentDate;
    const payload = footballSavePayloadFromCampaign(campaign);
    const resumed = footballCampaignFromSavePayload(payload, 55);
    expect(resumed).not.toBeNull();
    expect(resumed!.currentDate).toBe(date);
    expect(resumed!.seasonStartDate).toBe(campaign.seasonStartDate);
  });

  it("playFootballCampaignToEndByDay finishes the season including the cup", () => {
    const campaign = createFootballCampaign({ seed: 11, teams: 4 });
    playFootballCampaignToEndByDay(campaign);
    expect(campaign.phase).toBe("ended");
    expect(campaign.fixtures.every((fixture) => fixture.result !== undefined)).toBe(true);
    expect(campaign.universe.competitions.some((c) => c.format.kind === "knockout")).toBe(true);
  });
});

describe("startNextFootballSeason", () => {
  it("promotes and relegates between divisions then rebuilds the calendar", () => {
    const campaign = createFootballCampaign({ seed: 21, teams: 8 });
    const top = primaryLeague(campaign.universe);
    const bottom = campaign.universe.competitions.find((c) => c.tier === 2)!;
    const beforeTop = new Set(top.participantIds);
    playFootballCampaignToEnd(campaign);
    expect(campaign.phase).toBe("ended");

    const yearAfterFinish = campaign.universe.seasonYear;
    startNextFootballSeason(campaign);
    expect(campaign.phase).toBe("playing");
    expect(campaign.universe.seasonYear).toBe(yearAfterFinish);
    expect(campaign.fixtures.every((fixture) => !fixture.result)).toBe(true);
    expect(campaign.fixtures.length).toBeGreaterThan(0);

    const afterTop = new Set(primaryLeague(campaign.universe).participantIds);
    const afterBottom = new Set(bottom.participantIds);
    // At least one club should have moved when slots > 0.
    if ((top.relegationSlots ?? 0) > 0) {
      expect([...beforeTop].some((id) => afterBottom.has(id))).toBe(true);
      expect([...afterTop].some((id) => !beforeTop.has(id))).toBe(true);
    }
  });
});

describe("runFootballSeasons", () => {
  it("runs 20 seasons quickly without unbounded ability inflation", () => {
    const report = runFootballSeasons({ seed: 7, teams: 10, seasons: 20 });

    expect(report.elapsedMs).toBeLessThan(15_000);
    expect(report.averageCurrentAbilitySeries).toHaveLength(20);

    const first = report.averageCurrentAbilitySeries[0] ?? 0;
    const last =
      report.averageCurrentAbilitySeries[report.averageCurrentAbilitySeries.length - 1] ?? 0;

    expect(last).toBeLessThan(first + 25);
    expect(Math.max(...report.averageCurrentAbilitySeries)).toBeLessThan(180);
    expect(new Set(report.championIds).size).toBeGreaterThan(1);
  });
});

function makeResolverTeam(id: string, name: string, rep: number): DataPackTeamRow {
  return {
    id,
    name,
    shortName: name.slice(0, 12),
    code: id.slice(0, 3).toUpperCase(),
    reputation: rep,
    balance: 2_000_000,
    transferBudget: 500_000,
    wageBudget: 120_000,
    strategyId: "balanced",
  };
}

function makeResolverAthletes(teams: DataPackTeamRow[], prefix: string) {
  const roles = ["gk", "gk", "df", "df", "df", "df", "mf", "mf", "mf", "mf", "fw", "fw"];
  return teams.flatMap((team) =>
    roles.map((pos, idx) => ({
      id: `${prefix}_${team.id}_a${idx + 1}`,
      teamId: team.id,
      name: `${team.name} P${idx + 1}`,
      birthDate: "2000-05-10",
      positions: [pos],
      currentAbility: 65,
      potentialAbility: 75,
      wage: 1200,
      contractExpires: "2028-12-31",
      attributes: { pace: 12, shooting: 12, passing: 12, defending: 12 },
    })),
  );
}

function assertNoSameDayConflicts(
  fixtures: ReturnType<typeof createFootballCampaign>["fixtures"],
): void {
  const seen = new Map<string, Set<string>>();
  for (const fx of fixtures) {
    if (!fx.scheduledOn) continue;
    const clubs = seen.get(fx.scheduledOn) ?? new Set<string>();
    for (const id of fx.participantIds) {
      expect(clubs.has(id)).toBe(false);
      clubs.add(id);
    }
    seen.set(fx.scheduledOn, clubs);
  }
}

describe("multi-layer pyramids & link rollover (v0.9 phase 3)", () => {
  it("isolates promotion/relegation per pyramidId, avoids same-day collisions, and updates linkBindings on rollover", () => {
    const regA1 = [
      makeResolverTeam("shared_fc", "Shared Atlético", 4500),
      makeResolverTeam("vlm_1", "Valemonte Alpha", 3300),
      makeResolverTeam("vlm_2", "Valemonte Beta", 3200),
      makeResolverTeam("vlm_3", "Valemonte Gamma", 3100),
    ];
    const regA2 = [
      makeResolverTeam("vlm_4", "Valemonte Delta", 2700),
      makeResolverTeam("vlm_5", "Valemonte Epsilon", 2600),
      makeResolverTeam("vlm_6", "Valemonte Zeta", 2500),
      makeResolverTeam("vlm_7", "Valemonte Eta", 2400),
    ];
    const regionPack: DataPack = {
      manifest: {
        schemaVersion: 2,
        id: "region.vlm",
        name: "Valemonte A1/A2",
        type: "region",
        scope: { code: "VSP-VLM", parentScope: "VSP", countryCode: "VSP", regionCode: "VSP-VLM" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        exports: {
          rankingsByCompetition: {
            vlm_a1: ["vlm_2", "vlm_3", "shared_fc", "vlm_1"],
          },
        },
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [...regA1, ...regA2],
      athletes: makeResolverAthletes([...regA1, ...regA2], "reg"),
      competitions: [
        {
          id: "vlm_a1",
          name: "Estadual A1",
          format: "league_round_robin",
          legs: 1,
          tier: 1,
          promotionSlots: 0,
          relegationSlots: 1,
          pyramidId: "region:VSP-VLM",
          teamIds: regA1.map((t) => t.id),
          tieBreakers: ["points", "scoreDifference", "scoreFor"],
          calendar: {
            type: "calendar_year",
            startMonth: 1,
            endMonth: 3,
            phases: [
              {
                type: "regular_season",
                name: "Regional A1",
                order: 1,
                format: "round_robin",
                teamsQualify: 4,
                pointsCarryOver: false,
                tieBreakers: ["points", "scoreDifference", "scoreFor"],
              },
            ],
          },
        },
        {
          id: "vlm_a2",
          name: "Estadual A2",
          format: "league_round_robin",
          legs: 1,
          tier: 2,
          promotionSlots: 1,
          relegationSlots: 0,
          pyramidId: "region:VSP-VLM",
          teamIds: regA2.map((t) => t.id),
          tieBreakers: ["points", "scoreDifference", "scoreFor"],
          calendar: {
            type: "calendar_year",
            startMonth: 1,
            endMonth: 3,
            phases: [
              {
                type: "regular_season",
                name: "Regional A2",
                order: 1,
                format: "round_robin",
                teamsQualify: 4,
                pointsCarryOver: false,
                tieBreakers: ["points", "scoreDifference", "scoreFor"],
              },
            ],
          },
        },
      ],
    };

    const natA = [
      makeResolverTeam("shared_fc", "Shared Atlético", 4800),
      makeResolverTeam("nac_1", "Nacional One", 4400),
      makeResolverTeam("nac_2", "Nacional Two", 4200),
      makeResolverTeam("nac_3", "Nacional Three", 4000),
    ];
    const natB = [
      makeResolverTeam("nac_4", "Nacional Four", 3600),
      makeResolverTeam("nac_5", "Nacional Five", 3500),
      makeResolverTeam("nac_6", "Nacional Six", 3400),
      makeResolverTeam("nac_7", "Nacional Seven", 3300),
    ];
    const countryPack: DataPack = {
      manifest: {
        schemaVersion: 2,
        id: "country.vsp",
        name: "Vesperia",
        type: "country",
        scope: { code: "VSP", countryCode: "VSP" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        links: [
          {
            competitionId: "copa_vsp",
            targetType: "region",
            targetScope: "VSP-VLM",
            slots: 2,
            source: { kind: "ranking", competitionId: "vlm_a1" },
          },
        ],
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [...natA, ...natB],
      athletes: makeResolverAthletes([...natA, ...natB], "nat"),
      competitions: [
        {
          id: "vsp_a",
          name: "Série A",
          format: "league_round_robin",
          legs: 1,
          tier: 1,
          promotionSlots: 0,
          relegationSlots: 1,
          pyramidId: "country:VSP",
          teamIds: natA.map((t) => t.id),
          tieBreakers: ["points", "scoreDifference", "scoreFor"],
          calendar: {
            type: "calendar_year",
            startMonth: 4,
            endMonth: 10,
            phases: [
              {
                type: "regular_season",
                name: "Nacional A",
                order: 1,
                format: "round_robin",
                teamsQualify: 4,
                pointsCarryOver: false,
                tieBreakers: ["points", "scoreDifference", "scoreFor"],
              },
            ],
          },
        },
        {
          id: "vsp_b",
          name: "Série B",
          format: "league_round_robin",
          legs: 1,
          tier: 2,
          promotionSlots: 1,
          relegationSlots: 0,
          pyramidId: "country:VSP",
          teamIds: natB.map((t) => t.id),
          tieBreakers: ["points", "scoreDifference", "scoreFor"],
          calendar: {
            type: "calendar_year",
            startMonth: 4,
            endMonth: 10,
            phases: [
              {
                type: "regular_season",
                name: "Nacional B",
                order: 1,
                format: "round_robin",
                teamsQualify: 4,
                pointsCarryOver: false,
                tieBreakers: ["points", "scoreDifference", "scoreFor"],
              },
            ],
          },
        },
        {
          id: "copa_vsp",
          name: "Copa Nacional",
          format: "pure_knockout",
          legs: 1,
          isCup: true,
          pyramidId: "country:VSP",
          teamIds: ["nac_1", "nac_4"],
          tieBreakers: ["scoreDifference"],
          calendar: {
            type: "calendar_year",
            startMonth: 5,
            endMonth: 9,
            phases: [
              {
                type: "knockout",
                name: "Cup Knockout",
                order: 1,
                format: "knockout",
                knockoutRounds: [
                  { round: "semi", teams: 4, twoLegged: false },
                  { round: "final", teams: 2, twoLegged: false },
                ],
                teamsQualify: 1,
                pointsCarryOver: false,
                tieBreakers: ["scoreDifference"],
              },
            ],
          },
        },
      ],
    };

    const resolved = resolveDataPacks([countryPack, regionPack]);
    expect(resolved.ok).toBe(true);

    const campaign = createFootballCampaignFromResolvedPacks(resolved, {
      seed: 101,
      seasonYear: 2026,
    });
    expect(campaign.linkBindings).toHaveLength(1);
    assertNoSameDayConflicts(campaign.fixtures);

    // Season 1 Copa Nacional used initial region exports ["vlm_2", "vlm_3"]
    const copaS1 = campaign.universe.competitions.find((c) => c.id === "copa_vsp")!;
    expect(copaS1.participantIds).toEqual(["nac_1", "nac_4", "vlm_2", "vlm_3"]);

    playFootballCampaignToEndByDay(campaign);
    expect(campaign.phase).toBe("ended");

    // Capture Season 1 final standings before rollover
    const sportPack = createFootballSportPack();
    const sortedFor = (compId: string) => {
      const comp = campaign.universe.competitions.find((c) => c.id === compId)!;
      const key = primaryPhaseStandingsIdFor(comp, campaign.standingsByCompetitionId);
      const raw =
        campaign.standingsByCompetitionId[key] ?? campaign.standingsByCompetitionId[comp.id]!;
      return sortStandings({
        standings: raw,
        tieBreakers: sportPack.competitionRules.tieBreakers,
        points: sportPack.competitionRules.points,
        fixtures: campaign.fixtures.filter((f) => isFixtureOfCompetition(f.competitionId, key)),
      });
    };

    const s1VspA = sortedFor("vsp_a").map((r) => r.participantId);
    const s1VspB = sortedFor("vsp_b").map((r) => r.participantId);
    const s1VlmA1 = sortedFor("vlm_a1").map((r) => r.participantId);
    const s1VlmA2 = sortedFor("vlm_a2").map((r) => r.participantId);

    const relegatedNat = s1VspA[s1VspA.length - 1]!;
    const promotedNat = s1VspB[0]!;
    const relegatedReg = s1VlmA1[s1VlmA1.length - 1]!;
    const promotedReg = s1VlmA2[0]!;

    startNextFootballSeason(campaign);
    expect(campaign.phase).toBe("playing");
    assertNoSameDayConflicts(campaign.fixtures);

    // National and regional pyramids promoted/relegated independently with zero cross-leakage
    const vspAAfter = campaign.universe.competitions.find((c) => c.id === "vsp_a")!.participantIds;
    const vspBAfter = campaign.universe.competitions.find((c) => c.id === "vsp_b")!.participantIds;
    const vlmA1After = campaign.universe.competitions.find(
      (c) => c.id === "vlm_a1",
    )!.participantIds;
    const vlmA2After = campaign.universe.competitions.find(
      (c) => c.id === "vlm_a2",
    )!.participantIds;

    expect(vspAAfter).toContain(promotedNat);
    expect(vspAAfter).not.toContain(relegatedNat);
    expect(vspBAfter).toContain(relegatedNat);
    expect(vlmA1After).toContain(promotedReg);
    expect(vlmA1After).not.toContain(relegatedReg);
    expect(vlmA2After).toContain(relegatedReg);

    // No regional-only clubs leaked into national leagues or vice versa
    expect(vspAAfter.every((id) => [...natA, ...natB].some((t) => t.id === id))).toBe(true);
    expect(vlmA1After.every((id) => [...regA1, ...regA2].some((t) => t.id === id))).toBe(true);

    // Season 2 Copa Nacional updated via LinkBinding using real Season 1 vlm_a1 top 2!
    const copaS2 = campaign.universe.competitions.find((c) => c.id === "copa_vsp")!;
    expect(copaS2.participantIds).toEqual(["nac_1", "nac_4", s1VlmA1[0], s1VlmA1[1]]);
    expect(campaign.linkBindings?.[0]?.resolvedTeamIds).toEqual([s1VlmA1[0], s1VlmA1[1]]);
  });

  it("keeps standalone world tournament dates inside its calendar window across rollover", () => {
    const worldTeams = [
      makeResolverTeam("nt_1", "Republica Sol", 4500),
      makeResolverTeam("nt_2", "Nordica", 4400),
      makeResolverTeam("nt_3", "Meridia", 4300),
      makeResolverTeam("nt_4", "Oeste FC", 4200),
    ];
    const worldPack: DataPack = {
      manifest: {
        schemaVersion: 2,
        id: "world.cup-short",
        name: "Short World Cup",
        type: "world",
        scope: { code: "wc-short" },
        standalone: true,
        sport: "football",
        license: "Procedural",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: worldTeams,
      athletes: makeResolverAthletes(worldTeams, "wc"),
      competitions: [
        {
          id: "wc_short",
          name: "World Cup Short",
          format: "pure_knockout",
          legs: 1,
          isCup: true,
          teamIds: worldTeams.map((t) => t.id),
          tieBreakers: ["scoreDifference"],
          calendar: {
            type: "calendar_year",
            startMonth: 6,
            endMonth: 7,
            phases: [
              {
                type: "knockout",
                name: "Finals",
                order: 1,
                format: "knockout",
                knockoutRounds: [
                  { round: "semi", teams: 4, twoLegged: false },
                  { round: "final", teams: 2, twoLegged: false },
                ],
                teamsQualify: 1,
                pointsCarryOver: false,
                tieBreakers: ["scoreDifference"],
              },
            ],
          },
        },
      ],
    };

    const resolved = resolveDataPacks([worldPack]);
    expect(resolved.ok).toBe(true);

    const campaign = createFootballCampaignFromResolvedPacks(resolved, {
      seed: 77,
      seasonYear: 2026,
    });
    expect(campaign.seasonStartDate.startsWith("2026-06-")).toBe(true);
    expect(campaign.winterDate >= campaign.seasonStartDate).toBe(true);
    expect(
      campaign.fixtures.every(
        (f) => !f.scheduledOn || (f.scheduledOn >= "2026-06-01" && f.scheduledOn <= "2026-07-31"),
      ),
    ).toBe(true);

    playFootballCampaignToEndByDay(campaign);
    startNextFootballSeason(campaign);
    expect(campaign.universe.competitions[0]?.participantIds).toHaveLength(4);
  });
});
