// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SaveMeta } from "@stadion-engine/kernel";
import { saveCountryChips } from "./saveCountries";

const base: SaveMeta = {
  id: "save",
  createdAt: "2026-12-20T00:00:00.000Z",
  engineVersion: "0.11.0",
  sportId: "football",
  sportVersion: "0.11.0",
  seed: 1,
};

describe("saveCountryChips", () => {
  it("prefers playable nations over the full country pack list", () => {
    const chips = saveCountryChips({
      ...base,
      playableNationSlugs: ["BRA", "ARG"],
      packSnapshots: [
        {
          id: "country-bra",
          name: "Brasil",
          version: "1",
          type: "country",
          scopeCode: "BRA",
          fileHash: "a",
        },
        {
          id: "country-uru",
          name: "Uruguai",
          version: "1",
          type: "country",
          scopeCode: "URU",
          fileHash: "b",
        },
      ],
    });
    expect(chips.map((chip) => chip.code)).toEqual(["ARG", "BRA"]);
    expect(chips.find((chip) => chip.code === "BRA")?.name).toBe("Brasil");
  });

  it("falls back to country packs on older saves", () => {
    const chips = saveCountryChips({
      ...base,
      packSnapshots: [
        {
          id: "atlas",
          name: "Atlas",
          version: "1",
          type: "atlas",
          scopeCode: "WORLD",
          fileHash: "a",
        },
        {
          id: "country-bra",
          name: "Brasil",
          version: "1",
          type: "country",
          scopeCode: "BRA",
          fileHash: "b",
        },
      ],
    });
    expect(chips).toEqual([expect.objectContaining({ code: "BRA", name: "Brasil" })]);
  });
});
