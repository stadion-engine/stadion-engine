// SPDX-License-Identifier: AGPL-3.0-or-later
import { loadDataPackFromDirectory } from "@stadion-engine/data/node";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { footballUniverseFromDataPack } from "./from-datapack.js";
import { simulateFootballSeason } from "./season.js";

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
});
