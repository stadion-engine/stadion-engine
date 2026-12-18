// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SaveMeta } from "@stadion-engine/kernel";
import {
  campaignFileName,
  decodeCampaignFile,
  encodeCampaignFile,
  suggestCampaignFileName,
} from "./campaignFile";

const meta: SaveMeta = {
  id: "temporada",
  createdAt: "2026-12-18T00:00:00.000Z",
  engineVersion: "0.11.0",
  sportId: "football",
  sportVersion: "0.11.0",
  seed: 7,
  label: "Temporada 2026",
};

describe("campaignFile", () => {
  it("suggests a file name from the season label", () => {
    expect(suggestCampaignFileName("Temporada 2026 · 18/12", 7)).toBe(
      "temporada-2026-18-12.stadion",
    );
    expect(suggestCampaignFileName("", 7)).toBe("stadion-seed-7.stadion");
  });

  it("keeps a chosen name and adds the extension", () => {
    expect(campaignFileName("Meu save")).toBe("Meu save.stadion");
    expect(campaignFileName("Meu save.stadion")).toBe("Meu save.stadion");
    expect(() => campaignFileName("   ")).toThrow(/empty/);
  });

  it("round-trips the lobby card and the world bytes in one file", () => {
    const world = Uint8Array.from([0x53, 0x54, 0x41, 0x44, 1, 2, 3]);
    const decoded = decodeCampaignFile(encodeCampaignFile(meta, world));
    expect(decoded.meta.label).toBe("Temporada 2026");
    expect(Array.from(decoded.world)).toEqual(Array.from(world));
  });
});
