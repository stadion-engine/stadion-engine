// SPDX-License-Identifier: AGPL-3.0-or-later
import { createI18n } from "@stadion-engine/i18n";
import { describe, expect, it } from "vitest";
import { deriveInbox } from "./deriveInbox";
import type { SeasonView } from "../worker/messages";

function stubSeason(overrides: Partial<SeasonView> = {}): SeasonView {
  return {
    seed: 1,
    teams: 2,
    seasonYear: 2026,
    competitions: [
      {
        id: "league-1",
        name: "League",
        kind: "roundRobin",
        tier: 1,
        reputation: 6000,
        participantIds: ["a", "b"],
      },
    ],
    standings: [
      {
        participantId: "a",
        name: "Alpha",
        played: 1,
        won: 1,
        drawn: 0,
        lost: 0,
        scoreFor: 2,
        scoreAgainst: 0,
        points: 3,
      },
    ],
    standingsByCompetitionId: {
      "league-1": [
        {
          participantId: "a",
          name: "Alpha",
          played: 1,
          won: 1,
          drawn: 0,
          lost: 0,
          scoreFor: 2,
          scoreAgainst: 0,
          points: 3,
        },
      ],
    },
    clubs: [],
    fixtures: [
      {
        id: "f1",
        competitionId: "league-1",
        competitionName: "League",
        round: 1,
        homeId: "a",
        awayId: "b",
        homeName: "Alpha",
        awayName: "Beta",
        homeScore: 2,
        awayScore: 0,
      },
    ],
    marketEvents: [
      {
        kind: "transfer",
        athleteId: "p1",
        athleteName: "Pat",
        detail: "Pat joined Alpha",
        fee: 1000,
      },
    ],
    financeLedger: [],
    phase: "playing",
    nextRound: 2,
    totalRounds: 2,
    lastPlayedRound: 1,
    currentDate: "2026-08-10",
    seasonStartDate: "2026-08-10",
    winterDate: "2026-09-14",
    transferWindowOpen: false,
    ...overrides,
  };
}

describe("deriveInbox", () => {
  it("includes season, market, and round items sorted newest first", async () => {
    const i18n = await createI18n({ locale: "en" });
    const items = deriveInbox(stubSeason(), i18n.t.bind(i18n));
    expect(items.some((item) => item.kind === "season")).toBe(true);
    expect(items.some((item) => item.kind === "transfer")).toBe(true);
    expect(items.some((item) => item.kind === "round")).toBe(true);
    expect(items[0]?.sortKey).toBeGreaterThanOrEqual(items[items.length - 1]?.sortKey ?? 0);
  });

  it("localizes titles for Brazilian Portuguese", async () => {
    const i18n = await createI18n({ locale: "pt-BR" });
    const items = deriveInbox(stubSeason(), i18n.t.bind(i18n));
    const round = items.find((item) => item.kind === "round");
    expect(round?.title).toContain("Rodada");
    const transfer = items.find((item) => item.kind === "transfer");
    expect(transfer?.title).toContain("Transferência");
  });
});
