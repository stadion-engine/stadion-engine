// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { slimPackForRust } from "./rustSimBridge";

describe("slimPackForRust", () => {
  it("keeps only playable-nation teams and related competitions", () => {
    const slim = slimPackForRust(
      {
        manifest: { sport: "football", scope: { countryCode: "BRA" } },
        teams: [
          { id: "bra-a", name: "A", countryId: "BRA" },
          { id: "arg-a", name: "B", countryId: "ARG" },
          { id: "uru-a", name: "C", countryId: "URU" },
        ],
        athletes: [
          { id: "p1", teamId: "bra-a" },
          { id: "p2", teamId: "arg-a" },
          { id: "p3", teamId: "uru-a" },
        ],
        competitions: [
          { id: "bra-league", teamIds: ["bra-a"] },
          { id: "arg-league", teamIds: ["arg-a"] },
          { id: "copa", teamIds: ["bra-a", "arg-a", "uru-a"] },
        ],
        graphics: [{ teamId: "bra-a", crest: { kind: "svg", markup: "<svg/>" } }],
      },
      ["BRA"],
    ) as {
      teams: { id: string }[];
      athletes: { teamId: string }[];
      competitions: { id: string; teamIds: string[] }[];
      graphics?: unknown;
    };

    expect(slim.graphics).toBeUndefined();
    expect(slim.teams.map((t) => t.id).sort()).toEqual(["arg-a", "bra-a", "uru-a"]);
    expect(slim.athletes.map((a) => a.teamId).sort()).toEqual(["arg-a", "bra-a", "uru-a"]);
    expect(slim.competitions.map((c) => c.id).sort()).toEqual(["bra-league", "copa"]);
  });
});
