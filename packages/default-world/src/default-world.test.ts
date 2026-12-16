// SPDX-License-Identifier: AGPL-3.0-or-later
import { validateDataPack } from "@stadion-engine/data";
import { resolveDataPacks } from "@stadion-engine/pack-resolver";
import { describe, expect, it } from "vitest";
import { ATLAS_COUNTRIES } from "./atlas-data.js";
import { buildAtlasPack } from "./build/atlas.js";
import { listDefaultWorldCatalog } from "./build/catalog.js";
import { buildContinentalPack } from "./build/continental.js";
import { buildCountryPack, listRegionScopesForCountry } from "./build/country.js";
import { buildLocalPack } from "./build/local.js";
import { materializeDefaultWorldPacks } from "./build/materialize.js";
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

  it("lists a full pyramid catalog (atlas/world/continental/country/region/local)", () => {
    const catalog = listDefaultWorldCatalog();
    const types = new Set(catalog.map((c) => c.type));
    expect(types.has("atlas")).toBe(true);
    expect(types.has("world")).toBe(true);
    expect(types.has("continental")).toBe(true);
    expect(types.has("country")).toBe(true);
    expect(types.has("region")).toBe(true);
    expect(types.has("local")).toBe(true);
    expect(catalog.filter((c) => c.type === "country")).toHaveLength(ATLAS_COUNTRIES.length);
    expect(catalog.length).toBeGreaterThan(ATLAS_COUNTRIES.length * 3);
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
  });

  it("builds tier A country + region + local pyramid (BRA)", () => {
    const country = buildCountryPack("BRA", 7);
    expect(validateDataPack(country).ok).toBe(true);
    expect(country.competitions.some((c) => c.tier === 1)).toBe(true);

    const regions = listRegionScopesForCountry("BRA");
    expect(regions.length).toBeGreaterThanOrEqual(4);
    const region = buildRegionPack(regions[0]!, 7);
    expect(validateDataPack(region).ok).toBe(true);

    const locals = listLocalScopesForRegion(regions[0]!);
    expect(locals.length).toBeGreaterThanOrEqual(1);
    const local = buildLocalPack(locals[0]!, 7);
    expect(validateDataPack(local).ok).toBe(true);
    expect(local.teams.every((t) => t.name.length > 0)).toBe(true);
  });

  it("builds Rio Grande do Sul canon: Gauchão 3×12 + Copa + 9 mesos (liga 10) with links", () => {
    const regions = listRegionScopesForCountry("BRA");
    expect(regions).toContain("BRA-RIOG");

    const rs = buildRegionPack("BRA-RIOG", 7);
    expect(validateDataPack(rs).ok).toBe(true);
    expect(rs.manifest.shortName).toBe("RS");

    const gauchaoA = rs.competitions.find((c) => c.shortName === "Gauchão A");
    const gauchaoB = rs.competitions.find((c) => c.shortName === "Gauchão B");
    const gauchaoC = rs.competitions.find((c) => c.shortName === "Gauchão C");
    const copa = rs.competitions.find((c) => c.name === "Copa do Rio Grande do Sul");
    expect(gauchaoA?.teamIds).toHaveLength(12);
    expect(gauchaoB?.teamIds).toHaveLength(12);
    expect(gauchaoC?.teamIds).toHaveLength(12);
    expect(copa?.teamIds).toHaveLength(36);
    expect(rs.competitions.some((c) => /FGF/i.test(c.name) || /FGF/i.test(c.shortName ?? ""))).toBe(
      false,
    );

    const mesos = rs.competitions.filter((c) => c.name.startsWith("Liga "));
    expect(mesos).toHaveLength(9);
    expect(mesos.every((c) => c.teamIds.length === 10)).toBe(true);
    // Mesos are leagues only — no per-meso cups in the canon
    expect(
      rs.competitions.filter(
        (c) => c.name.startsWith("Copa ") && c.name !== "Copa do Rio Grande do Sul",
      ),
    ).toHaveLength(0);
    expect(rs.territories?.map((t) => t.id)).toEqual([
      "BRA-RIOG-RF1",
      "BRA-RIOG-RF2",
      "BRA-RIOG-RF3",
      "BRA-RIOG-RF4",
      "BRA-RIOG-RF5",
      "BRA-RIOG-RF6",
      "BRA-RIOG-RF7",
      "BRA-RIOG-RF8",
      "BRA-RIOG-RF9",
    ]);
    expect(rs.manifest.links).toHaveLength(9);
    expect(rs.manifest.links?.every((l) => l.competitionId === "bra-riog_c")).toBe(true);

    expect(rs.teams.every((t) => t.shortName === t.name)).toBe(true);
    expect(rs.teams.some((t) => t.name === "Porto Alegre")).toBe(true);
    expect(rs.teams.some((t) => t.name === "Caxias do Sul")).toBe(true);
    expect(rs.teams.some((t) => t.name === "Capão da Canoa")).toBe(true);
    expect(rs.teams.some((t) => t.name === "Novo Hamburgo")).toBe(true);
    expect(rs.teams.some((t) => t.name === "Santa Cruz do Sul")).toBe(true);
    const porto = rs.teams.filter((t) => t.name === "Porto Alegre");
    const caxias = rs.teams.filter((t) => t.name === "Caxias do Sul");
    expect(porto).toHaveLength(1);
    expect(caxias).toHaveLength(1);
    expect(porto[0]?.id).toBe("bra_rs_porto_alegre");
    expect(caxias[0]?.id).toBe("bra_rs_caxias_do_sul");
    // Top city by population leads Gauchão A
    expect(gauchaoA?.teamIds[0]).toBe("bra_rs_porto_alegre");

    const locals = listLocalScopesForRegion("BRA-RIOG");
    expect(locals).toHaveLength(9);

    const metro = buildLocalPack("BRA-RIOG-RF1", 7);
    expect(validateDataPack(metro).ok).toBe(true);
    expect(metro.competitions.some((c) => c.name === "Liga Metropolitana")).toBe(true);
    expect(metro.competitions).toHaveLength(1);
    expect(metro.teams).toHaveLength(10);
    expect(metro.teams[0]?.name).toBe("Porto Alegre");
    expect(metro.teams[0]?.id).toBe("bra_rs_porto_alegre");
    expect(metro.teams.every((t) => t.shortName === t.name)).toBe(true);

    const serra = buildLocalPack("BRA-RIOG-RF3", 7);
    expect(serra.teams).toHaveLength(10);
    expect(serra.teams[0]?.name).toBe("Caxias do Sul");
    expect(serra.teams[0]?.id).toBe("bra_rs_caxias_do_sul");
  });

  it("builds tier C country with region/local (AND)", () => {
    const country = buildCountryPack("AND", 3);
    expect(validateDataPack(country).ok).toBe(true);
    const regions = listRegionScopesForCountry("AND");
    expect(regions.length).toBe(2);
    const region = buildRegionPack(regions[0]!, 3);
    expect(validateDataPack(region).ok).toBe(true);
    const local = buildLocalPack(listLocalScopesForRegion(regions[0]!)[0]!, 3);
    expect(validateDataPack(local).ok).toBe(true);
  });

  it("is deterministic for the same seed", () => {
    const a = buildCountryPack("POR", 99);
    const b = buildCountryPack("POR", 99);
    expect(a.athletes.map((x) => x.name)).toEqual(b.athletes.map((x) => x.name));
    expect(a.teams.map((x) => x.id)).toEqual(b.teams.map((x) => x.id));
  });
});

describe("default-world resolve smoke", () => {
  it("resolves Brazil pyramid + South America continental cleanly", () => {
    const regionScopes = listRegionScopesForCountry("BRA").slice(0, 2);
    const packs = materializeDefaultWorldPacks(
      [
        "default-world-atlas",
        "default-continental-sa",
        "default-country-bra",
        ...regionScopes.map((scope) => {
          const [, region] = scope.split("-");
          return `default-region-bra-${region!.toLowerCase()}`;
        }),
        ...regionScopes.flatMap((scope) =>
          listLocalScopesForRegion(scope)
            .slice(0, 1)
            .map((localScope) => {
              const parts = localScope.split("-");
              return `default-local-${parts.map((p) => p.toLowerCase()).join("-")}`;
            }),
        ),
      ],
      11,
    );

    expect(packs.length).toBeGreaterThan(4);
    for (const pack of packs) {
      expect(validateDataPack(pack).ok).toBe(true);
    }

    const resolved = resolveDataPacks(packs, {
      autoGenerateMissing: false,
      saveSeed: 11,
    });
    // Fallbacks cover unloaded linked scopes so partial pyramids still resolve.
    expect(resolved.errors).toEqual([]);
    expect(resolved.ok).toBe(true);
    expect(resolved.mergedPack?.teams.length ?? 0).toBeGreaterThan(20);
  });
});
