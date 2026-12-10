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
  it("loads all competitions and simulates a multi-tournament season", () => {
    const loaded = loadDataPackFromDirectory(sampleDir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const universe = footballUniverseFromDataPack(loaded.pack, { seasonYear: 2026 });
    expect(universe.competitions).toHaveLength(3);
    expect(universe.participants).toHaveLength(4);

    const result = simulateFootballSeason(universe, 42);
    expect(result.standings).toHaveLength(2);
    expect(result.standings.every((row) => row.played === 2)).toBe(true);
    expect(Object.keys(result.standingsByCompetitionId).length).toBe(2);
  });
});
