// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { competitionFlagSrc, competitionLogoSrc } from "./competitionLogo";

describe("competitionLogoSrc", () => {
  it("picks the division shield from the league tier", () => {
    expect(competitionLogoSrc({ id: "bra_serie_b", kind: "roundRobin", tier: 2 }, 128)).toBe(
      "/competitions/divisao-2-128.webp",
    );
  });

  it("picks the national cup shield for a country knockout", () => {
    expect(
      competitionLogoSrc(
        {
          id: "bra_copa",
          kind: "knockout",
          tier: 1,
          format: "pure_knockout",
          pyramidId: "country:BRA",
        },
        64,
      ),
    ).toBe("/competitions/copa-nacional-64.webp");
  });

  it("treats a hyphenated competition id as regional when the pyramid is missing", () => {
    expect(
      competitionLogoSrc({ id: "bra-rs_cup", kind: "knockout", format: "pure_knockout" }, 64),
    ).toBe("/competitions/copa-regional-64.webp");
  });

  it("picks the regional cup shield for a state cup", () => {
    expect(
      competitionLogoSrc(
        {
          id: "bra-rs_cup",
          kind: "knockout",
          format: "pure_knockout",
          pyramidId: "region:BRA-RS",
        },
        256,
      ),
    ).toBe("/competitions/copa-regional-256.webp");
  });
});

describe("competitionFlagSrc", () => {
  it("uses the country flag for a national competition", () => {
    expect(
      competitionFlagSrc({
        id: "bra_serie_a",
        kind: "roundRobin",
        pyramidId: "country:BRA",
        nationCode: "BRA",
      }),
    ).toBe("/flags/countries/br.webp");
  });

  it("does not use a country flag for a continental competition", () => {
    expect(
      competitionFlagSrc({
        id: "sa_continental_cup",
        kind: "custom",
        format: "league_cup_hybrid",
        pyramidId: "continental:SA",
      }),
    ).toBeNull();
  });

  it("uses the state flag for a regional competition", () => {
    expect(
      competitionFlagSrc({
        id: "bra-rs_cup",
        kind: "knockout",
        pyramidId: "region:BRA-RS",
        nationCode: "BRA",
      }),
    ).toBe("/flags/regions/BRA/BRA_rio-grande-do-sul.webp");
  });
});
