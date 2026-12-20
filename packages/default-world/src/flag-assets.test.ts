// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ATLAS_COUNTRIES } from "./atlas-data.js";
import { buildAtlasPack } from "./build/atlas.js";
import { buildCountryPack } from "./build/country.js";
import { flagAssetForCode, flagSrcForCode } from "./flag-assets.js";
import { BRA_UF_CODES } from "./geo/admin1.js";

describe("flagSrcForCode", () => {
  it("maps every atlas nation, including FIFA codes and home nations", () => {
    expect(flagSrcForCode("BRA")).toBe("/flags/countries/br.svg");
    expect(flagSrcForCode("GER")).toBe("/flags/countries/de.svg");
    expect(flagSrcForCode("NED")).toBe("/flags/countries/nl.svg");
    expect(flagSrcForCode("ENG")).toBe("/flags/subdivisions/gb/gb-eng.svg");
    expect(flagSrcForCode("SCO")).toBe("/flags/subdivisions/gb/gb-sct.svg");
    expect(flagSrcForCode("WAL")).toBe("/flags/subdivisions/gb/gb-wls.svg");
    expect(flagSrcForCode("NIR")).toBe("/flags/subdivisions/gb/gb-nir.svg");
    expect(flagSrcForCode("br")).toBe("/flags/countries/br.svg");
    for (const country of ATLAS_COUNTRIES) {
      const src = flagSrcForCode(country.code);
      expect(src, country.code).toMatch(/^\/flags\//);
      expect(existsSync(resolve("apps/desktop/public", src!.slice(1))), country.code).toBe(true);
    }
  });

  it("maps Brazilian UFs and curated US regions", () => {
    expect(Object.keys(BRA_UF_CODES)).toHaveLength(27);
    for (const uf of Object.values(BRA_UF_CODES)) {
      expect(flagSrcForCode(uf)).toBe(`/flags/states/br-${uf.toLowerCase()}.svg`);
      expect(flagSrcForCode(`BRA-${uf}`)).toBe(`/flags/states/br-${uf.toLowerCase()}.svg`);
      expect(
        existsSync(resolve("apps/desktop/public/flags/states", `br-${uf.toLowerCase()}.svg`)),
      ).toBe(true);
    }
    expect(flagSrcForCode("USA-CALI")).toBe("/flags/subdivisions/us/us-ca.svg");
    expect(flagSrcForCode("USA-NY")).toBe("/flags/subdivisions/us/us-ny.svg");
  });
});

describe("shipped flag assets", () => {
  it("puts image flags on the atlas and Brazilian club crests", () => {
    const atlas = buildAtlasPack();
    const brazil = atlas.countries?.find((country) => country.code === "BRA");
    expect(brazil?.flag).toEqual({ kind: "image", src: "/flags/countries/br.svg" });
    expect(flagAssetForCode("BRA")).toEqual(brazil?.flag);

    const country = buildCountryPack("BRA", 7);
    const saoPaulo = country.teams.find((team) => team.name === "São Paulo");
    const crest = country.graphics?.find((entry) => entry.teamId === saoPaulo?.id)?.crest;
    expect(crest).toEqual({ kind: "image", src: "/flags/states/br-sp.svg" });
  });
});
