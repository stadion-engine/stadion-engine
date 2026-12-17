// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackFeederBridge } from "@stadion-engine/data";
import {
  competitionId,
  createEmptyStandings,
  participantId,
  type Competition,
} from "@stadion-engine/kernel";
import { describe, expect, it } from "vitest";
import { applyFeederBridge, type FeederBridgeCampaign } from "./feeder-bridge.js";
import type { FootballUniverse } from "./generate.js";

function league(
  id: string,
  teamIds: string[],
  opts: { tier?: number; pyramidId?: string } = {},
): Competition {
  return {
    id: competitionId(id),
    name: id,
    format: { kind: "roundRobin", legs: 2 },
    participantIds: teamIds.map((t) => participantId(t)),
    tieBreakers: ["points", "scoreDifference", "scoreFor"],
    ...(opts.tier !== undefined ? { tier: opts.tier } : {}),
    ...(opts.pyramidId !== undefined ? { pyramidId: opts.pyramidId } : {}),
  };
}

function campaignWithTables(
  competitions: Competition[],
  tables: Record<string, Array<{ id: string; points: number; gf: number; ga: number }>>,
): FeederBridgeCampaign {
  const standingsByCompetitionId: FeederBridgeCampaign["standingsByCompetitionId"] = {};
  for (const [compId, rows] of Object.entries(tables)) {
    standingsByCompetitionId[compId] = rows.map((r) => ({
      participantId: participantId(r.id),
      played: 10,
      won: 0,
      drawn: 0,
      lost: 0,
      scoreFor: r.gf,
      scoreAgainst: r.ga,
      points: r.points,
    }));
  }
  for (const c of competitions) {
    if (!standingsByCompetitionId[c.id]) {
      standingsByCompetitionId[c.id] = createEmptyStandings(c.participantIds);
    }
  }
  const universe = {
    seasonYear: 2026,
    participants: competitions.flatMap((c) =>
      c.participantIds.map((id) => ({
        id,
        name: String(id),
        shortName: String(id),
        reputation: 3000,
        balance: 1_000_000,
        defaultStrategyId: "balanced",
      })),
    ),
    athletes: {},
    competitions,
  } as unknown as FootballUniverse;

  return {
    universe,
    fixtures: [],
    standingsByCompetitionId,
    seasonSeed: 42,
  };
}

describe("applyFeederBridge (England Norte/Sul style)", () => {
  it("promotes both geographic champions and drops C bottom two to home geo", () => {
    const c = league("bra-rs_c", ["c1", "c2", "c3", "c4", "c5", "c6"], {
      tier: 3,
      pyramidId: "region:BRA-RS",
    });
    const north = league(
      "bra-rs-north_div1",
      ["n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8", "n9", "n10"],
      { tier: 1, pyramidId: "local:BRA-RS-NORTH" },
    );
    const south = league(
      "bra-rs-south_div1",
      ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10"],
      { tier: 1, pyramidId: "local:BRA-RS-SOUTH" },
    );

    const bridge: DataPackFeederBridge = {
      targetCompetitionId: "bra-rs_c",
      feederCompetitionIds: ["bra-rs-north_div1", "bra-rs-south_div1"],
      promotionSlots: 2,
      relegationSlots: 2,
      homeRfByTeamId: {
        c5: "NORTH",
        c6: "SOUTH",
        n1: "NORTH",
        s1: "SOUTH",
      },
      reserveTeamIdsByRf: {
        NORTH: ["n_res1", "n_res2"],
        SOUTH: ["s_res1", "s_res2"],
      },
      adjacencyByRf: { NORTH: ["SOUTH"], SOUTH: ["NORTH"] },
      teamCoordsByTeamId: {
        c5: { lat: -28.0, lon: -52.0 },
        c6: { lat: -31.5, lon: -52.0 },
        n1: { lat: -28.2, lon: -52.1 },
        s1: { lat: -31.7, lon: -52.2 },
      },
      rfSizeMin: 10,
      rfSizeMax: 14,
    };

    const campaign = campaignWithTables([c, north, south], {
      "bra-rs_c": [
        { id: "c1", points: 30, gf: 20, ga: 5 },
        { id: "c2", points: 28, gf: 18, ga: 6 },
        { id: "c3", points: 20, gf: 12, ga: 10 },
        { id: "c4", points: 15, gf: 10, ga: 12 },
        { id: "c5", points: 8, gf: 5, ga: 18 },
        { id: "c6", points: 5, gf: 4, ga: 22 },
      ],
      "bra-rs-north_div1": [
        { id: "n1", points: 40, gf: 30, ga: 5 },
        { id: "n2", points: 30, gf: 20, ga: 8 },
        ...["n3", "n4", "n5", "n6", "n7", "n8", "n9", "n10"].map((id, i) => ({
          id,
          points: 20 - i,
          gf: 10,
          ga: 10,
        })),
      ],
      "bra-rs-south_div1": [
        { id: "s1", points: 38, gf: 28, ga: 6 },
        { id: "s2", points: 30, gf: 20, ga: 8 },
        ...["s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10"].map((id, i) => ({
          id,
          points: 20 - i,
          gf: 10,
          ga: 10,
        })),
      ],
    });
    campaign.feederBridges = [bridge];

    applyFeederBridge(campaign, bridge);

    const cIds = c.participantIds.map(String);
    expect(cIds).toContain("n1");
    expect(cIds).toContain("s1");
    expect(cIds).not.toContain("c5");
    expect(cIds).not.toContain("c6");
    expect(cIds).toHaveLength(6);

    expect(north.participantIds.map(String)).not.toContain("n1");
    expect(south.participantIds.map(String)).not.toContain("s1");
    expect(north.participantIds.map(String)).toContain("c5");
    expect(south.participantIds.map(String)).toContain("c6");
    expect(north.participantIds.length).toBeGreaterThanOrEqual(10);
    expect(south.participantIds.length).toBeGreaterThanOrEqual(10);
    expect(north.participantIds.length).toBeLessThanOrEqual(14);
    expect(south.participantIds.length).toBeLessThanOrEqual(14);
  });
});
