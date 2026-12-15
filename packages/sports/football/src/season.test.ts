// SPDX-License-Identifier: AGPL-3.0-or-later
import { loadDataPackFromDirectory } from "@stadion-engine/data/node";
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
  playFootballCampaignToEnd,
  playFootballCampaignToEndByDay,
  primaryLeague,
  primaryStandings,
  runFootballSeason,
  runFootballSeasons,
  startNextFootballSeason,
} from "./season.js";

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
    // 4 divisions (Serie A, B, C, D) + Copa do Brasil
    expect(campaign.universe.competitions).toHaveLength(5);
    expect(campaign.fixtures.every((fixture) => fixture.result === undefined)).toBe(true);

    // First matchday is the Copa opening round in February; advance until Serie A kicks off in April.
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
