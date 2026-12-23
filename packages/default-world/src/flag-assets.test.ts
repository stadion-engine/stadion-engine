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
  it("maps every atlas nation, including three-letter codes and home nations", () => {
    expect(flagSrcForCode("BRA")).toBe("/flags/countries/br.webp");
    expect(flagSrcForCode("GER")).toBe("/flags/countries/de.webp");
    expect(flagSrcForCode("NED")).toBe("/flags/countries/nl.webp");
    expect(flagSrcForCode("ENG")).toBe("/flags/countries/eng.webp");
    expect(flagSrcForCode("SCO")).toBe("/flags/countries/sco.webp");
    expect(flagSrcForCode("WAL")).toBe("/flags/countries/wal.webp");
    expect(flagSrcForCode("NIR")).toBe("/flags/countries/nir.webp");
    expect(flagSrcForCode("br")).toBe("/flags/countries/br.webp");
    for (const country of ATLAS_COUNTRIES) {
      const src = flagSrcForCode(country.code);
      expect(src, country.code).toMatch(/^\/flags\//);
      expect(existsSync(resolve("apps/desktop/public", src!.slice(1))), country.code).toBe(true);
    }
  });

  it("maps Brazilian UFs and curated US regions", () => {
    expect(Object.keys(BRA_UF_CODES)).toHaveLength(27);
    for (const uf of Object.values(BRA_UF_CODES)) {
      const src = flagSrcForCode(uf);
      expect(src).toMatch(/^\/flags\/regions\/BRA\/BRA_[a-z-]+\.webp$/);
      expect(flagSrcForCode(`BRA-${uf}`)).toBe(src);
      expect(existsSync(resolve("apps/desktop/public", src!.slice(1)))).toBe(true);
    }
    expect(flagSrcForCode("USA-CALI")).toBe("/flags/regions/USA/USA_california.webp");
    expect(flagSrcForCode("USA-NY")).toBe("/flags/regions/USA/USA_new-york.webp");
  });
});

describe("shipped flag assets", () => {
  it("puts image flags on the atlas and Brazilian club crests", () => {
    const atlas = buildAtlasPack();
    const brazil = atlas.countries?.find((country) => country.code === "BRA");
    expect(brazil?.flag).toEqual({ kind: "image", src: "/flags/countries/br.webp" });
    expect(flagAssetForCode("BRA")).toEqual(brazil?.flag);

    const country = buildCountryPack("BRA", 7);
    const saoPaulo = country.teams.find((team) => team.name === "São Paulo");
    const crest = country.graphics?.find((entry) => entry.teamId === saoPaulo?.id)?.crest;
    expect(crest).toEqual({ kind: "image", src: "/flags/regions/BRA/BRA_sao-paulo.webp" });
  });
});
