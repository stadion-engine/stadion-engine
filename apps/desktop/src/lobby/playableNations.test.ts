// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { DataPack } from "@stadion-engine/data";
import { nationSlugForClub, playableNationsFromPack, syncPlayableNations } from "./playableNations";

function team(id: string, name: string, countryId: string): DataPack["teams"][number] {
  return {
    id,
    name,
    countryId,
    reputation: 5000,
    balance: 1_000_000,
    transferBudget: 250_000,
    wageBudget: 100_000,
    strategyId: "balanced",
  };
}

function pack(partial: Partial<DataPack> & { teams: DataPack["teams"] }): DataPack {
  return {
    manifest: {
      id: "test",
      name: "Test",
      type: "country",
      scope: { code: "BRA", countryCode: "BRA" },
      sport: "football",
      license: "CC0",
      author: "test",
      files: {},
      ...(partial.manifest ?? {}),
    },
    teams: partial.teams,
    athletes: partial.athletes ?? [],
    competitions: partial.competitions ?? [],
    countries: partial.countries,
  } as DataPack;
}

describe("playableNationsFromPack", () => {
  it("collects distinct team country ids with names", () => {
    const options = playableNationsFromPack(
      pack({
        countries: [
          { id: "BRA", name: "Brazil", code: "BRA", shortName: "Brasil" },
          { id: "ARG", name: "Argentina", code: "ARG" },
        ],
        teams: [team("a", "A", "BRA"), team("b", "B", "ARG"), team("c", "C", "BRA")],
      }),
    );
    expect(options.map((o) => o.slug)).toEqual(["ARG", "BRA"]);
    expect(options.find((o) => o.slug === "BRA")?.name).toBe("Brasil");
  });
});

describe("syncPlayableNations", () => {
  it("locks managed nation and drops unknowns", () => {
    const available = [
      { slug: "BRA", name: "Brasil" },
      { slug: "ARG", name: "Argentina" },
    ];
    expect(
      syncPlayableNations({
        available,
        selected: ["ARG", "XXX"],
        lockedSlug: "BRA",
      }),
    ).toEqual(["BRA", "ARG"]);
  });
});

describe("nationSlugForClub", () => {
  it("reads team countryId", () => {
    expect(
      nationSlugForClub(
        pack({
          teams: [team("club-a", "A", "BRA")],
        }),
        "club-a",
      ),
    ).toBe("BRA");
  });
});
