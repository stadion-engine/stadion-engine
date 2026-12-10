// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  decodeStadionSave,
  encodeStadionSave,
  STADION_MAGIC,
  stadionDownloadName,
} from "./stadionFile";
import { resetStadionSaveKeyCache } from "./stadionKey";
import type { SaveGame } from "@stadion-engine/kernel";
import type { FootballSavePayload } from "@stadion-engine/football";

function sampleGame(): SaveGame<FootballSavePayload> {
  return {
    meta: {
      id: "save-test",
      createdAt: "2026-12-07T15:00:00.000Z",
      engineVersion: "0.0.0-dev",
      sportId: "football",
      sportVersion: "0.0.0-dev",
      seed: 42,
      label: "Season 2027 · seed 42",
    },
    payload: {
      universe: {
        seasonYear: 2027,
        participants: [],
        athletes: {},
        competitions: [
          {
            id: "comp-1" as never,
            name: "League",
            participantIds: [],
            format: { kind: "roundRobin", legs: 2 },
            tieBreakers: ["points", "scoreDifference", "scoreFor"],
          },
        ],
      },
      standings: [],
      fixtures: [],
      marketEvents: [],
    },
  };
}

describe("stadionFile", () => {
  it("round-trips encode/decode", async () => {
    resetStadionSaveKeyCache();
    const game = sampleGame();
    const bytes = await encodeStadionSave(game);
    expect(bytes.slice(0, 4)).toEqual(STADION_MAGIC);
    // Not plain JSON
    expect(new TextDecoder().decode(bytes).includes('"seed":42')).toBe(false);

    const decoded = await decodeStadionSave(bytes);
    expect(decoded.meta).toEqual(game.meta);
    expect(decoded.payload.universe.seasonYear).toBe(2027);
    expect(stadionDownloadName(game)).toBe("season-2027-seed-42.stadion");
  });

  it("rejects bad magic", async () => {
    resetStadionSaveKeyCache();
    const bytes = await encodeStadionSave(sampleGame());
    bytes[0] = 0;
    await expect(decodeStadionSave(bytes)).rejects.toThrow(/corrupto|inválido/i);
  });

  it("rejects tampered ciphertext", async () => {
    resetStadionSaveKeyCache();
    const bytes = await encodeStadionSave(sampleGame());
    const last = bytes.length - 1;
    bytes[last] = (bytes[last]! + 1) % 256;
    await expect(decodeStadionSave(bytes)).rejects.toThrow(/corrupto|inválido/i);
  });
});
