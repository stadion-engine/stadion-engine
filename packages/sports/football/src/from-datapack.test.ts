// SPDX-License-Identifier: AGPL-3.0-or-later
import { loadDataPackFromDirectory } from "@stadion-engine/data/node";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { footballUniverseFromDataPack } from "./from-datapack.js";
import { isFixtureOfCompetition } from "./schedule.js";
import {
  advanceFootballMatchday,
  createFootballCampaignFromUniverse,
  simulateFootballSeason,
} from "./season.js";
import { footballCampaignFromSavePayload, footballSavePayloadFromCampaign } from "./save.js";

const sampleDir = fileURLToPath(
  new URL("../../../data/fixtures/sample-fictional", import.meta.url),
);

describe("footballUniverseFromDataPack", () => {
  it("loads all competitions and simulates a multi-tournament season", { timeout: 30000 }, () => {
    const loaded = loadDataPackFromDirectory(sampleDir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const universe = footballUniverseFromDataPack(loaded.pack, { seasonYear: 2026 });
    // 5 competitions: Serie A, B, C, D, Cup
    expect(universe.competitions).toHaveLength(5);
    // 124 teams total (20 each in A, B, C, 64 in D)
    expect(universe.participants).toHaveLength(124);

    const result = simulateFootballSeason(universe, 42);
    // 4 league competitions (Serie A, B, C, D) produce standings
    // result.standings contains the standings for the first league (Serie A, 20 teams)
    expect(result.standings).toHaveLength(20);
    expect(result.standings.every((row) => row.played === 38)).toBe(true);
    // 4 league competitions (Serie A, B, C, D) produce standings
    expect(Object.keys(result.standingsByCompetitionId).length).toBe(4);
  });

  it("populates group stage tables only with each group's teams (and repairs legacy saves)", () => {
    const loaded = loadDataPackFromDirectory(sampleDir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const universe = footballUniverseFromDataPack(loaded.pack, { seasonYear: 2026 });
    const campaign = createFootballCampaignFromUniverse(universe, 42, {
      seed: 42,
      teams: universe.participants.length,
    });

    const groupCompIds = Object.keys(campaign.standingsByCompetitionId).filter((id) =>
      id.includes("__GROUP__"),
    );
    expect(groupCompIds.length).toBeGreaterThan(0);

    // Every competition in the datapack has dated fixtures associated with its base id
    for (const competition of universe.competitions) {
      const compFixtures = campaign.fixtures.filter((f) =>
        isFixtureOfCompetition(f.competitionId, competition.id),
      );
      expect(compFixtures.length).toBeGreaterThan(0);
      expect(compFixtures.every((f) => Boolean(f.scheduledOn))).toBe(true);
    }

    // League rounds and totalRounds reflect phase-based leagues (not 0)
    expect(campaign.rounds.length).toBeGreaterThanOrEqual(38);
    expect(campaign.totalRounds).toBe(campaign.rounds.length);

    // Serie D double round-robin groups of 8 teams -> 14 rounds (not 7), followed by knockout at round 15+
    const serieDFixtures = campaign.fixtures.filter((f) =>
      isFixtureOfCompetition(f.competitionId, "sample_serie_d"),
    );
    const serieDGroupRounds = new Set(
      serieDFixtures.filter((f) => f.competitionId.includes("__GROUP__")).map((f) => f.round),
    );
    expect(serieDGroupRounds.size).toBe(14);
    const serieDKoMinRound = Math.min(
      ...serieDFixtures.filter((f) => !f.competitionId.includes("__GROUP__")).map((f) => f.round),
    );
    expect(serieDKoMinRound).toBe(15);

    for (const groupId of groupCompIds) {
      const rows = campaign.standingsByCompetitionId[groupId] ?? [];
      // Serie D in sample-fictional has 64 teams across 8 groups of 8 (not all 64 in every group)
      expect(rows.length).toBe(8);
    }

    // Playing matchdays updates the base league table key as well as the phase key
    // (season starts in February with cup opening rounds before Serie A kicks off in April)
    expect(campaign.seasonStartDate).toBe("2026-02-10");
    let guard = 0;
    while (
      guard < 25 &&
      !(campaign.standingsByCompetitionId["sample_serie_a"] ?? []).some((row) => row.played > 0)
    ) {
      advanceFootballMatchday(campaign);
      guard += 1;
    }
    const baseSerieA = campaign.standingsByCompetitionId["sample_serie_a"] ?? [];
    expect(baseSerieA.some((row) => row.played > 0)).toBe(true);

    // Simulate a legacy save where a group table was seeded with all participants
    const payload = footballSavePayloadFromCampaign(campaign);
    const firstGroupId = groupCompIds[0]!;
    const serieD = universe.competitions.find((c) => firstGroupId.startsWith(`${c.id}__PHASE__`))!;
    payload.standingsByCompetitionId = {
      ...payload.standingsByCompetitionId,
      [firstGroupId]: serieD.participantIds.map((id) => ({
        participantId: id,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        scoreFor: 0,
        scoreAgainst: 0,
        points: 0,
      })),
    };

    const rehydrated = footballCampaignFromSavePayload(payload, 42);
    expect(rehydrated).not.toBeNull();
    expect(rehydrated?.standingsByCompetitionId[firstGroupId]?.length).toBeLessThan(
      serieD.participantIds.length,
    );
  });

  it(
    "schedules cup phases dynamically with staggered top-seed entrants and separated two-leg dates",
    { timeout: 30000 },
    () => {
      const loaded = loadDataPackFromDirectory(sampleDir);
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;

      const universe = footballUniverseFromDataPack(loaded.pack, { seasonYear: 2026 });
      // Configure Copa Nacional like Copa do Brasil: 7 phases with 12 top-seed clubs entering in Terceira Fase (round 3: 20 winners + 12 entrants = 32)
      const cup = universe.competitions.find((c) => c.id === "sample_cup")!;
      // Pad cup participant list to 92 (12 top seeds + 80 opening entrants) using existing clubs
      cup.participantIds = universe.participants.slice(0, 92).map((p) => p.id);
      cup.calendar = {
        type: "calendar_year",
        startMonth: 2,
        endMonth: 11,
        phases: [
          {
            type: "knockout",
            name: "Primeira Fase",
            order: 1,
            format: "knockout",
            knockoutRounds: [{ round: "first", teams: 80, twoLegged: false }],
            teamsQualify: 40,
            pointsCarryOver: false,
            tieBreakers: [],
          },
          {
            type: "knockout",
            name: "Segunda Fase",
            order: 2,
            format: "knockout",
            knockoutRounds: [{ round: "second", teams: 40, twoLegged: true }],
            teamsQualify: 20,
            pointsCarryOver: false,
            tieBreakers: [],
          },
          {
            type: "knockout",
            name: "Terceira Fase",
            order: 3,
            format: "knockout",
            knockoutRounds: [{ round: "round_of_32", teams: 32, twoLegged: true }],
            teamsQualify: 16,
            pointsCarryOver: false,
            tieBreakers: [],
          },
          {
            type: "knockout",
            name: "Oitavas",
            order: 4,
            format: "knockout",
            knockoutRounds: [{ round: "round_of_16", teams: 16, twoLegged: true }],
            teamsQualify: 8,
            pointsCarryOver: false,
            tieBreakers: [],
          },
          {
            type: "knockout",
            name: "Quartas",
            order: 5,
            format: "knockout",
            knockoutRounds: [{ round: "quarter", teams: 8, twoLegged: true }],
            teamsQualify: 4,
            pointsCarryOver: false,
            tieBreakers: [],
          },
          {
            type: "knockout",
            name: "Semis",
            order: 6,
            format: "knockout",
            knockoutRounds: [{ round: "semi", teams: 4, twoLegged: true }],
            teamsQualify: 2,
            pointsCarryOver: false,
            tieBreakers: [],
          },
          {
            type: "knockout",
            name: "Final",
            order: 7,
            format: "knockout",
            knockoutRounds: [{ round: "final", teams: 2, twoLegged: false }],
            teamsQualify: 1,
            pointsCarryOver: false,
            tieBreakers: [],
          },
        ],
      };

      const campaign = createFootballCampaignFromUniverse(universe, 42, {
        seed: 42,
        teams: universe.participants.length,
      });

      // At season start: only Primeira Fase exists (40 single-leg ties = 40 fixtures, NOT later rounds pre-populated with fake qualifiers)
      const initialCupFixtures = campaign.fixtures.filter((f) =>
        isFixtureOfCompetition(f.competitionId, "sample_cup"),
      );
      expect(initialCupFixtures).toHaveLength(40);
      expect(initialCupFixtures.every((f) => f.round === 1)).toBe(true);
      // Opening phase starts in February (before April leagues)
      expect(initialCupFixtures.every((f) => (f.scheduledOn ?? "").startsWith("2026-02"))).toBe(
        true,
      );

      // Top 12 seeds did NOT play in round 1 (reserved for Terceira Fase)
      const top12Ids = new Set(cup.participantIds.slice(0, 12));
      const round1PlayingIds = new Set(initialCupFixtures.flatMap((f) => f.participantIds));
      expect([...top12Ids].some((id) => round1PlayingIds.has(id))).toBe(false);

      // Play full season and verify all 7 cup rounds were generated dynamically and completed
      const result = simulateFootballSeason(universe, 42);
      const finalCupFixtures = result.fixtures.filter((f) =>
        isFixtureOfCompetition(f.competitionId, "sample_cup"),
      );
      const cupRounds = [...new Set(finalCupFixtures.map((f) => f.round))].sort((a, b) => a - b);
      expect(cupRounds).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(finalCupFixtures.every((f) => Boolean(f.result))).toBe(true);

      // Round 2 (40 teams, two-legged -> 40 fixtures): legs are at least 6 days apart for every tie
      const round2 = finalCupFixtures.filter((f) => f.round === 2);
      expect(round2).toHaveLength(40);
      const pairDates = new Map<string, string[]>();
      for (const f of round2) {
        const [a = "", b = ""] = f.participantIds;
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        const list = pairDates.get(key) ?? [];
        if (f.scheduledOn) list.push(f.scheduledOn);
        pairDates.set(key, list);
      }
      for (const [, dates] of pairDates) {
        expect(dates).toHaveLength(2);
        const sorted = [...dates].sort();
        const diffDays =
          (new Date(`${sorted[1]}T12:00:00Z`).getTime() -
            new Date(`${sorted[0]}T12:00:00Z`).getTime()) /
          (1000 * 60 * 60 * 24);
        expect(diffDays).toBeGreaterThanOrEqual(6);
      }

      // Round 3 (Terceira Fase): 32 teams (20 round-2 winners + 12 top seeds) = 32 fixtures (16 two-leg ties)
      const round3 = finalCupFixtures.filter((f) => f.round === 3);
      expect(round3).toHaveLength(32);
      const round3Ids = new Set(round3.flatMap((f) => f.participantIds));
      expect([...top12Ids].every((id) => round3Ids.has(id))).toBe(true);

      // Round 7 (Final): 1 single-leg match
      const round7 = finalCupFixtures.filter((f) => f.round === 7);
      expect(round7).toHaveLength(1);
    },
  );
});
