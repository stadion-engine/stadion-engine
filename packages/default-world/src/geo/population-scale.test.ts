// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { buildCountryPack } from "../build/country.js";
import { densityForCountry } from "./density-for-country.js";
import {
  BRA_CLUBS_PER_MILLION,
  BRA_NATIONAL_CLUBS_REFERENCE,
  BRA_NATIONAL_DIVISIONS_REFERENCE,
  BRA_POPULATION_REFERENCE,
  COUNTRY_POPULATION,
  SA_FLOOR_DIVISION_SIZE,
  SA_MAX_CLUBS_PER_DIVISION,
  SA_MIN_CLUBS_PER_DIVISION,
  SA_MIN_NATIONAL_DIVISIONS,
  allocateDivisionSizes,
  brazilCompensationScale,
  brazilRelativeScaleFor,
  nationalDensityFromPopulation,
  southAmericaDensityFor,
  targetNationalClubsFromPopulation,
  targetNationalDivisionsFromPopulation,
} from "./population-scale.js";
import { nationalClubSlots } from "./tiers.js";

describe("Brazil population coefficient", () => {
  it("anchors on 128 clubs / ~203.1M → clubs per million", () => {
    expect(BRA_NATIONAL_CLUBS_REFERENCE).toBe(128);
    expect(BRA_NATIONAL_DIVISIONS_REFERENCE).toBe(6);
    expect(BRA_CLUBS_PER_MILLION).toBeCloseTo(128 / (BRA_POPULATION_REFERENCE / 1_000_000), 6);
  });

  it("scales South America peers: floor 2×16, ARG/COL reach 4 divisions", () => {
    const expected: Record<string, { clubs: number; divisions: number; sizes: number[] }> = {
      COL: { clubs: 68, divisions: 4, sizes: [20, 20, 16, 12] },
      ARG: { clubs: 62, divisions: 4, sizes: [20, 18, 12, 12] },
      PER: { clubs: 56, divisions: 3, sizes: [20, 20, 16] },
      VEN: { clubs: 52, divisions: 3, sizes: [20, 20, 12] },
      CHI: { clubs: 46, divisions: 3, sizes: [18, 16, 12] },
      ECU: { clubs: 44, divisions: 3, sizes: [16, 16, 12] },
      BOL: { clubs: 40, divisions: 2, sizes: [20, 20] },
      PAR: { clubs: 38, divisions: 2, sizes: [20, 18] },
      URU: { clubs: 34, divisions: 2, sizes: [18, 16] },
      GUY: { clubs: 34, divisions: 2, sizes: [18, 16] },
      SUR: { clubs: 32, divisions: 2, sizes: [16, 16] },
    };

    for (const [code, want] of Object.entries(expected)) {
      const pop = COUNTRY_POPULATION[code]!;
      const divisions = targetNationalDivisionsFromPopulation(pop);
      const clubs = targetNationalClubsFromPopulation(pop);
      const sizes = allocateDivisionSizes(clubs, divisions);
      expect({ code, clubs, divisions, sizes }).toEqual({
        code,
        clubs: want.clubs,
        divisions: want.divisions,
        sizes: want.sizes,
      });

      const density = southAmericaDensityFor(code)!;
      expect(nationalClubSlots(density)).toBe(want.clubs);
      expect(densityForCountry(code)).toEqual(density);

      // Floor: first two divisions always ≥ 16; all sizes in [12, 20].
      expect(sizes[0], code).toBeGreaterThanOrEqual(SA_FLOOR_DIVISION_SIZE);
      expect(sizes[1], code).toBeGreaterThanOrEqual(SA_FLOOR_DIVISION_SIZE);
      expect(
        sizes.every((n) => n >= SA_MIN_CLUBS_PER_DIVISION && n <= SA_MAX_CLUBS_PER_DIVISION),
        code,
      ).toBe(true);
      expect(divisions, code).toBeGreaterThanOrEqual(SA_MIN_NATIONAL_DIVISIONS);
    }
  });

  it("keeps Brazil as the explicit national density", () => {
    const density = densityForCountry("BRA");
    expect(nationalClubSlots(density)).toBe(128);
    expect([
      density.countryDiv1,
      density.countryDiv2,
      density.countryDiv3,
      density.countryDiv4,
      density.countryDiv5,
      density.countryDiv6,
    ]).toEqual([20, 20, 20, 20, 24, 24]);
  });

  it("builds every SA country pack with density-created divisions", () => {
    const saCodes = Object.keys(COUNTRY_POPULATION) as string[];
    for (const code of saCodes) {
      const pack = buildCountryPack(code, 1);
      const density = densityForCountry(code);
      expect(pack.teams, code).toHaveLength(nationalClubSlots(density));
      const leagues = pack.competitions.filter((c) => !c.isCup);
      const openTiers = [
        density.countryDiv1,
        density.countryDiv2,
        density.countryDiv3,
        density.countryDiv4,
        density.countryDiv5,
        density.countryDiv6,
      ].filter((n): n is number => n != null && n > 0);
      expect(leagues, code).toHaveLength(openTiers.length);
      expect(
        leagues.map((l) => l.teamIds.length),
        code,
      ).toEqual(openTiers);
      expect(
        pack.competitions.some((c) => c.isCup),
        code,
      ).toBe(true);

      if (code !== "BRA") {
        expect(openTiers.length, code).toBeGreaterThanOrEqual(2);
        expect(openTiers[0], code).toBeGreaterThanOrEqual(16);
        expect(openTiers[1], code).toBeGreaterThanOrEqual(16);
        expect(density.promotionSlots, code).toBeGreaterThan(0);
        expect(leagues[0]?.relegationSlots, code).toBe(density.promotionSlots);
        expect(leagues[1]?.promotionSlots, code).toBe(density.promotionSlots);
      }

      for (const league of leagues) {
        expect(league.shortName, code).not.toMatch(/Div\.\s*\d/i);
      }
    }
  });

  it("uses generic division titles", () => {
    const arg = buildCountryPack("ARG", 1);
    expect(arg.competitions.filter((c) => !c.isCup).map((c) => c.shortName)).toEqual([
      "Divisão 1",
      "Divisão 2",
      "Divisão 3",
      "Divisão 4",
    ]);

    const col = buildCountryPack("COL", 1);
    expect(col.competitions.filter((c) => !c.isCup).map((c) => c.shortName)).toEqual([
      "Divisão 1",
      "Divisão 2",
      "Divisão 3",
      "Divisão 4",
    ]);

    const per = buildCountryPack("PER", 1);
    expect(per.competitions.filter((c) => !c.isCup).map((c) => c.shortName)).toEqual([
      "Divisão 1",
      "Divisão 2",
      "Divisão 3",
    ]);
  });

  it("ranks SA city-clubs by population (not alphabetical seeds)", () => {
    const arg = buildCountryPack("ARG", 1);
    const primera = arg.competitions.find((c) => c.shortName === "Divisão 1")!;
    expect(primera.teamIds.slice(0, 5)).toEqual([
      "arg_buenos_aires",
      "arg_cordoba",
      "arg_rosario",
      "arg_mar_del_plata",
      "arg_san_miguel_de_tucuman",
    ]);
    expect(primera.teamIds[0]).not.toBe("arg_28_de_noviembre");

    const col = buildCountryPack("COL", 1);
    const primeraA = col.competitions.find((c) => c.shortName === "Divisão 1")!;
    expect(primeraA.teamIds.slice(0, 3)).toEqual(["col_bogota", "col_cali", "col_medellin"]);
  });

  it("nationalDensityFromPopulation is monotonic with population", () => {
    const small = nationalClubSlots(nationalDensityFromPopulation(5_000_000));
    const mid = nationalClubSlots(nationalDensityFromPopulation(25_000_000));
    const large = nationalClubSlots(nationalDensityFromPopulation(80_000_000));
    expect(small).toBeLessThanOrEqual(mid);
    expect(mid).toBeLessThanOrEqual(large);
    expect(large).toBeLessThanOrEqual(128);
  });

  it("scales SA peers vs Brazil for financial compensation (BRA = 1)", () => {
    const bra = brazilRelativeScaleFor("BRA")!;
    expect(bra.populationShare).toBe(1);
    expect(bra.clubShare).toBe(1);
    expect(bra.compensationScale).toBe(1);
    expect(brazilCompensationScale("BRA")).toBe(1);

    for (const code of ["BOL", "PAR", "URU"] as const) {
      const scale = brazilRelativeScaleFor(code)!;
      expect(scale.clubs).toBeGreaterThanOrEqual(32);
      expect(scale.pyramidBoost).toBeGreaterThan(1);
      expect(scale.compensationScale).toBeLessThan(0.25);
      expect(scale.compensationScale).toBeGreaterThanOrEqual(0.08);
      expect(brazilCompensationScale(code)).toBe(scale.compensationScale);
    }

    const arg = brazilRelativeScaleFor("ARG")!;
    const uru = brazilRelativeScaleFor("URU")!;
    expect(arg.compensationScale).toBeLessThan(1);
    expect(arg.compensationScale).toBeGreaterThan(uru.compensationScale);
  });
});
