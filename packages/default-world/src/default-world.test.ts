// SPDX-License-Identifier: AGPL-3.0-or-later
import { validateDataPack } from "@stadion-engine/data";
import { resolveDataPacks } from "@stadion-engine/pack-resolver";
import { describe, expect, it } from "vitest";
import { ATLAS_COUNTRIES } from "./atlas-data.js";
import { buildAtlasPack } from "./build/atlas.js";
import { defaultWorldSelectionPaths, listDefaultWorldCatalog } from "./build/catalog.js";
import { buildContinentalPack } from "./build/continental.js";
import { buildCountryPack, listRegionScopesForCountry } from "./build/country.js";
import { buildLocalPack } from "./build/local.js";
import {
  materializeDefaultWorldPack,
  materializeDefaultWorldPacks,
  materializeDefaultWorldPaths,
} from "./build/materialize.js";
import { buildRegionPack, listLocalScopesForRegion } from "./build/region.js";
import { buildWorldPack } from "./build/world.js";
import { RESOLVED_COUNTRY_PACKS } from "./geo/countries.js";
import { densityTierFor } from "./geo/tiers.js";

describe("default-world catalog & coverage", () => {
  it("covers every atlas country with a playable country pack", () => {
    expect(RESOLVED_COUNTRY_PACKS).toHaveLength(ATLAS_COUNTRIES.length);
    expect(ATLAS_COUNTRIES.length).toBeGreaterThan(150);
    for (const country of ATLAS_COUNTRIES) {
      expect(RESOLVED_COUNTRY_PACKS.some((c) => c.code === country.code)).toBe(true);
      expect(["A", "B", "C"]).toContain(densityTierFor(country.code));
    }
  });

  it("lists a national-only catalog (atlas/world/continental/country; no region/local)", () => {
    const catalog = listDefaultWorldCatalog();
    const types = new Set(catalog.map((c) => c.type));
    expect(types.has("atlas")).toBe(true);
    expect(types.has("world")).toBe(true);
    expect(types.has("continental")).toBe(true);
    expect(types.has("country")).toBe(true);
    expect(types.has("region")).toBe(false);
    expect(types.has("local")).toBe(false);
    expect(catalog.filter((c) => c.type === "country")).toHaveLength(ATLAS_COUNTRIES.length);
    expect(catalog.every((c) => c.type !== "country" || c.links.length === 0)).toBe(true);
    expect(catalog.every((c) => c.type !== "country" || c.fallbackScopes.length === 0)).toBe(true);
  });
});

describe("default-world builders", () => {
  it("builds atlas, world, continental, and validates", () => {
    for (const pack of [
      buildAtlasPack(),
      buildWorldPack(42),
      buildContinentalPack("SA", 42),
      buildContinentalPack("EU", 42),
    ]) {
      const result = validateDataPack(pack);
      expect(result.ok, result.ok ? "" : result.errors.map((e) => e.message).join("; ")).toBe(true);
    }

    const sa = buildContinentalPack("SA", 42);
    expect(sa.teams).toHaveLength(32);
    expect(sa.teams.every((t) => !/copa am[eé]rica/i.test(t.name))).toBe(true);
    expect(sa.teams.map((t) => t.name)).toEqual(
      expect.arrayContaining(["São Paulo", "Buenos Aires", "Bogotá"]),
    );
  });

  it("builds clean national BRA with divisions 1–6 ranked by population (20×4 + 24×2 = 128)", () => {
    const country = buildCountryPack("BRA", 7);
    expect(validateDataPack(country).ok).toBe(true);
    expect(country.manifest.links ?? []).toEqual([]);
    expect(country.manifest.fallbackTeams).toBeUndefined();
    expect(country.teams).toHaveLength(128);

    const series = [
      "Divisão 1",
      "Divisão 2",
      "Divisão 3",
      "Divisão 4",
      "Divisão 5",
      "Divisão 6",
    ].map((name) => country.competitions.find((c) => c.shortName === name));
    expect(series.every(Boolean)).toBe(true);
    expect(series.slice(0, 4).every((c) => c?.teamIds.length === 20)).toBe(true);
    expect(series.slice(4).every((c) => c?.teamIds.length === 24)).toBe(true);

    const cup = country.competitions.find((c) => c.id === "bra_copa");
    expect(cup?.name).toBe("Copa Nacional · Brasil");
    expect(cup?.teamIds).toHaveLength(128);
    expect(cup?.legs).toBe(2);
    expect(cup?.calendar?.endWeek).toBe("last");
    expect(cup?.calendar?.endWeekday).toBe("sunday");
    expect(cup?.calendar?.roundMonths).toEqual([2, 4, 6, 8, 9, 10, 11]);
    const supercopa = country.competitions.find((c) => c.id === "bra_supercopa");
    expect(supercopa?.name).toBe("Supercopa Nacional · Brasil");
    expect(supercopa?.format).toBe("super_cup");
    expect(supercopa?.teamIds).toHaveLength(2);
    expect(supercopa?.calendar?.startDate).toBe("01-15");
    const serieACalendar = country.competitions.find((c) => c.id === "bra_serie_a")?.calendar;
    expect(serieACalendar?.startAfter).toBe("bra_supercopa");
    expect(serieACalendar?.endOffsetDays).toBe(-7);
    expect(serieACalendar?.mondayMatches).toBe(1);
    expect(serieACalendar?.sundayLeadMin).toBe(1);
    expect(serieACalendar?.sundayLeadMax).toBe(2);
    expect(serieACalendar?.fridayOverflowMax).toBe(3);
    expect(serieACalendar?.lastRoundSameDay).toBe(true);
    expect(country.competitions.find((c) => c.id === "bra_serie_e")?.calendar?.startDate).toBe(
      "03-01",
    );
    expect(country.competitions.find((c) => c.id === "bra_serie_f")?.calendar?.startDate).toBe(
      "03-01",
    );
    const cupRounds = cup?.calendar?.phases[0]?.knockoutRounds ?? [];
    expect(cupRounds.at(-1)?.round).toBe("final");
    expect(cupRounds.at(-1)?.twoLegged).toBe(false);
    expect(
      cupRounds.filter((round) => round.round !== "final").every((round) => round.twoLegged),
    ).toBe(true);
    expect(cup?.cupDraw?.avoidSameRegionUntilTeams).toBe(32);
    expect(cup?.cupDraw?.drawDelayDays).toBe(3);

    // Population ranking: largest cities open division 1.
    const serieA = series[0]!;
    expect(serieA!.teamIds.slice(0, 3)).toEqual([
      "bra_sao_paulo",
      "bra_rio_de_janeiro",
      "bra_belo_horizonte",
    ]);
    expect(serieA!.teamIds).toContain("bra_manaus");
    expect(serieA!.teamIds).not.toContain("bra_hortolandia");

    const saoPaulo = country.teams.find((t) => t.name === "São Paulo");
    expect(saoPaulo?.code).toBe("SP");
    expect(saoPaulo?.regionId).toBe("BRA-SP");
    expect(country.teams.every((t) => Boolean(t.code) && /^[A-Z]{2}$/.test(t.code!))).toBe(true);
    const spCrest = country.graphics?.find((g) => g.teamId === saoPaulo?.id)?.crest;
    expect(spCrest).toEqual({ kind: "image", src: "/flags/regions/BRA/BRA_sao-paulo.webp" });

    // Reputation follows population rank (A clubs stronger than F).
    const byId = new Map(country.teams.map((t) => [t.id, t]));
    const avgRep = (ids: readonly string[]) =>
      ids.reduce((s, id) => s + (byId.get(id)?.reputation ?? 0), 0) / ids.length;
    expect(avgRep(serieA!.teamIds)).toBeGreaterThan(avgRep(series[5]!.teamIds));

    const regions = listRegionScopesForCountry("BRA");
    expect(regions).toHaveLength(27);
    expect(regions).toEqual(
      expect.arrayContaining(["BRA-SP", "BRA-RJ", "BRA-MG", "BRA-RS", "BRA-PR", "BRA-SC"]),
    );
    const region = buildRegionPack("BRA-SP", 7);
    expect(validateDataPack(region).ok).toBe(true);
    expect(listLocalScopesForRegion("BRA-SP")).toEqual([]);
  });

  it("builds Rio Grande do Sul canon: Gaúcho A–D×16 through step 5 + reserves", () => {
    const regions = listRegionScopesForCountry("BRA");
    expect(regions).toContain("BRA-RS");

    const rs = buildRegionPack("BRA-RS", 7);
    expect(validateDataPack(rs).ok).toBe(true);
    expect(rs.manifest.shortName).toBe("RS");
    expect(rs.teams).toHaveLength(497);

    const gauchoA = rs.competitions.find((c) => c.shortName === "Regional 1 · RS");
    const gauchoB = rs.competitions.find((c) => c.shortName === "Regional 2 · RS");
    const gauchoC = rs.competitions.find((c) => c.shortName === "Regional 3 · RS");
    const gauchoD = rs.competitions.find((c) => c.shortName === "Regional 4 · RS");
    const copa = rs.competitions.find((c) => c.name === "Copa Regional · Rio Grande do Sul");
    expect(gauchoA?.name).toBe("Divisão Regional 1 · Rio Grande do Sul");
    expect(gauchoA?.teamIds).toHaveLength(16);
    expect(gauchoB?.teamIds).toHaveLength(16);
    expect(gauchoC?.teamIds).toHaveLength(16);
    expect(gauchoD?.teamIds).toHaveLength(16);
    expect(copa?.teamIds).toHaveLength(64);

    // Top national slots are in the pack but not in Gaúcho / feeders.
    expect(rs.teams.some((t) => t.name === "Porto Alegre")).toBe(true);
    expect(gauchoA?.teamIds).not.toContain("bra_rs_porto_alegre");

    const north = rs.competitions.find((c) => c.name === "Divisão Regional · Norte");
    const south = rs.competitions.find((c) => c.name === "Divisão Regional · Sul");
    expect(north?.teamIds).toHaveLength(16);
    expect(south?.teamIds).toHaveLength(16);
    expect(north?.code).toBe("RS-N");

    const wings = [
      "Divisão Regional · Norte Leste",
      "Divisão Regional · Norte Oeste",
      "Divisão Regional · Sul Leste",
      "Divisão Regional · Sul Oeste",
    ].map((name) => rs.competitions.find((c) => c.name === name));
    expect(wings.every((w) => w?.teamIds.length === 14)).toBe(true);

    const leaves = rs.competitions.filter((c) =>
      /^Divisão Regional · (Norte|Sul) (Leste|Oeste) (Norte|Sul)$/.test(c.name),
    );
    expect(leaves).toHaveLength(8);
    expect(leaves.every((c) => c.teamIds.length >= 8)).toBe(true);

    const step5 = rs.competitions.filter((c) =>
      /^Divisão Regional · (Norte|Sul) (Leste|Oeste) (Norte|Sul) (Leste|Oeste)$/.test(c.name),
    );
    expect(step5).toHaveLength(16);
    expect(step5.every((c) => c.teamIds.length >= 6)).toBe(true);
    expect(step5.filter((c) => c.teamIds.length >= 10).length).toBeGreaterThanOrEqual(12);

    const activeIds = new Set(rs.competitions.filter((c) => !c.isCup).flatMap((c) => c.teamIds));
    expect(activeIds.size).toBeGreaterThanOrEqual(400);
    expect(activeIds.has("bra_rs_porto_alegre")).toBe(false);
    expect(rs.teams.length - activeIds.size).toBeGreaterThan(40); // reserves + nationals

    expect(rs.territories).toHaveLength(2 + 4 + 8 + 16);
    expect(rs.territories?.find((t) => t.id === "BRA-RS-NORTH-EAST-NORTH-EAST")?.code).toBe(
      "RS-NL-N-L",
    );
    expect(rs.manifest.feederBridges).toHaveLength(3 + 4 + 8); // D←N/S, N/S←wings, wings←leaves, leaves←step5
    expect(rs.manifest.feederBridges?.[0]?.targetCompetitionId).toBe("bra-rs_d");

    const locals = listLocalScopesForRegion("BRA-RS");
    expect(locals).toEqual(["BRA-RS-NORTH", "BRA-RS-SOUTH"]);
    const northPack = buildLocalPack("BRA-RS-NORTH", 7);
    expect(validateDataPack(northPack).ok).toBe(true);
    expect(northPack.teams).toHaveLength(16);
  });

  it("builds tier C country with region (AND)", () => {
    const country = buildCountryPack("AND", 3);
    expect(validateDataPack(country).ok).toBe(true);
    expect(country.teams.length).toBeGreaterThanOrEqual(2);
    const regions = listRegionScopesForCountry("AND");
    expect(regions.length).toBe(2);
    const region = buildRegionPack(regions[0]!, 3);
    expect(validateDataPack(region).ok).toBe(true);
    expect(region.teams.length).toBeGreaterThanOrEqual(2);
  });

  it("materializes every playable catalog pack with at least 2 teams", () => {
    const thin = listDefaultWorldCatalog()
      .filter((item) => item.playable && item.type !== "atlas")
      .flatMap((item) => {
        const pack = materializeDefaultWorldPack(item.id, 1);
        const teams = pack?.teams.length ?? 0;
        return teams < 2 ? [{ id: item.id, teams }] : [];
      });
    expect(thin).toEqual([]);
  });

  it("is deterministic for the same seed", () => {
    const a = buildCountryPack("POR", 99);
    const b = buildCountryPack("POR", 99);
    expect(a.athletes.map((x) => x.name)).toEqual(b.athletes.map((x) => x.name));
    expect(a.teams.map((x) => x.id)).toEqual(b.teams.map((x) => x.id));
  });
});

describe("default-world resolve smoke", () => {
  it("resolves national Brazil + South America continental without regionals", () => {
    const packs = materializeDefaultWorldPacks(
      ["default-world-atlas", "default-continental-sa", "default-country-bra"],
      11,
    );

    expect(packs).toHaveLength(3);
    for (const pack of packs) {
      expect(validateDataPack(pack).ok).toBe(true);
    }
    const bra = packs.find((p) => p.manifest.id === "default-country-bra");
    expect(bra?.manifest.links ?? []).toEqual([]);
    expect(bra?.manifest.fallbackTeams).toBeUndefined();

    const resolved = resolveDataPacks(packs, {
      autoGenerateMissing: false,
      saveSeed: 11,
    });
    expect(resolved.errors).toEqual([]);
    expect(resolved.ok).toBe(true);
    expect(resolved.mergedPack?.teams.length ?? 0).toBeGreaterThan(20);
    const saCup = resolved.mergedPack?.competitions.find((c) => c.id === "sa_continental_cup");
    expect(saCup?.teamIds).toHaveLength(32);
  });

  it("resolves the default world selection with exact group-stage field sizes", () => {
    const packs = materializeDefaultWorldPaths(defaultWorldSelectionPaths(), 1);
    const resolved = resolveDataPacks(packs, {
      autoGenerateMissing: false,
      saveSeed: 1,
    });
    expect(resolved.ok).toBe(true);
    expect(resolved.errors).toEqual([]);
    const sized = (resolved.mergedPack?.competitions ?? [])
      .map((comp) => {
        const phase = comp.calendar?.phases.find((p) => p.groupStage);
        const gs = phase?.groupStage;
        if (!gs || !phase) return null;
        // A later group phase can contain only the clubs that qualified from the previous phase.
        if (phase.order > 1 && gs.groupCount * gs.teamsPerGroup <= comp.teamIds.length) return null;
        return {
          id: comp.id,
          teams: comp.teamIds.length,
          need: gs.groupCount * gs.teamsPerGroup,
        };
      })
      .filter((row): row is { id: string; teams: number; need: number } => row != null);
    expect(sized.length).toBeGreaterThan(0);
    expect(sized.filter((row) => row.teams !== row.need)).toEqual([]);
  });
});
