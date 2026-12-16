// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bytesToDataUrl } from "./assets.js";
import { formatValidationIssues } from "./format.js";
import { exportDataPackToDirectory, loadDataPackFromDirectory } from "./io.js";
import { loadDataPackFromFileMap } from "./load-contents.js";
import { parseGraphics, validateDataPack } from "./validate.js";
import type { DataPack } from "./schema.js";

const sampleDir = fileURLToPath(new URL("../fixtures/sample-fictional", import.meta.url));

describe("data pack v1", () => {
  it("loads and validates the sample fictional pack", () => {
    const result = loadDataPackFromDirectory(sampleDir);
    if (!result.ok) {
      throw new Error(formatValidationIssues(result.errors));
    }
    expect(result.ok).toBe(true);
    expect(result.pack.manifest.id).toBe("sample-fictional");
    expect(result.pack.teams).toHaveLength(124);
    expect(result.pack.athletes.length).toBeGreaterThanOrEqual(44);
    expect(result.pack.competitions).toHaveLength(5);
    expect(result.pack.competitions[0]?.teamIds).toHaveLength(20);
    expect(result.pack.competitions.find((c) => c.id === "sample_cup")?.format).toBe(
      "pure_knockout",
    );
    expect(result.pack.graphics).toHaveLength(2);
    expect(result.pack.graphics?.[0]?.teamId).toBe("north-fc");
    expect(result.pack.graphics?.[0]?.colors?.primary).toBe("#0B3D91");
    expect(result.pack.graphics?.[0]?.crest?.kind).toBe("image");
    if (result.pack.graphics?.[0]?.crest?.kind === "image") {
      expect(result.pack.graphics[0].crest.src?.startsWith("data:image/png;base64,")).toBe(true);
    }
  });

  it("round-trips export/import", () => {
    const loaded = loadDataPackFromDirectory(sampleDir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const dir = mkdtempSync(join(tmpdir(), "stadion-pack-"));
    try {
      exportDataPackToDirectory(loaded.pack, dir);
      const again = loadDataPackFromDirectory(dir);
      expect(again.ok).toBe(true);
      if (!again.ok) return;
      expect(again.pack.teams).toEqual(loaded.pack.teams);
      expect(again.pack.athletes).toEqual(loaded.pack.athletes);
      expect(again.pack.competitions).toEqual(loaded.pack.competitions);
      expect(again.pack.graphics).toEqual(loaded.pack.graphics);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("loads from a browser-style file map with a shared root folder", () => {
    const logoBytes = new Uint8Array(readFileSync(join(sampleDir, "logos/north-fc.png")));
    const leagueLogoBytes = new Uint8Array(
      readFileSync(join(sampleDir, "logos/sample-league.svg")),
    );
    const cupLogoBytes = new Uint8Array(readFileSync(join(sampleDir, "logos/sample-cup.svg")));
    const map = new Map<string, string>([
      ["sample-fictional/manifest.json", readFileSync(join(sampleDir, "manifest.json"), "utf8")],
      ["sample-fictional/teams.csv", readFileSync(join(sampleDir, "teams.csv"), "utf8")],
      ["sample-fictional/athletes.csv", readFileSync(join(sampleDir, "athletes.csv"), "utf8")],
      [
        "sample-fictional/competitions.json",
        readFileSync(join(sampleDir, "competitions.json"), "utf8"),
      ],
      ["sample-fictional/graphics.json", readFileSync(join(sampleDir, "graphics.json"), "utf8")],
      ["sample-fictional/logos/north-fc.png", bytesToDataUrl(logoBytes, "image/png")],
      [
        "sample-fictional/logos/sample-league.svg",
        bytesToDataUrl(leagueLogoBytes, "image/svg+xml"),
      ],
      ["sample-fictional/logos/sample-cup.svg", bytesToDataUrl(cupLogoBytes, "image/svg+xml")],
    ]);
    const result = loadDataPackFromFileMap(map);
    if (!result.ok) {
      throw new Error(formatValidationIssues(result.errors));
    }
    expect(result.ok).toBe(true);
    expect(result.pack.manifest.id).toBe("sample-fictional");
    expect(result.pack.teams).toHaveLength(124);
    expect(result.pack.graphics?.[0]?.colors?.primary).toBe("#0B3D91");
    expect(result.pack.graphics?.[0]?.crest?.kind).toBe("image");
    // Verify competition logos are loaded
    expect(result.pack.competitions[0]?.logo).toBeDefined();
    expect(result.pack.competitions[0]?.logo?.kind).toBe("svg");
    expect(result.pack.competitions.find((c) => c.id === "sample_cup")?.logo).toBeDefined();
    expect(result.pack.competitions.find((c) => c.id === "sample_cup")?.logo?.kind).toBe("svg");
  });

  it("warns on graphics for unknown teams and rejects bad hex", () => {
    const loaded = loadDataPackFromDirectory(sampleDir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const withUnknown: DataPack = {
      ...loaded.pack,
      graphics: [
        ...(loaded.pack.graphics ?? []),
        { teamId: "ghost-fc", colors: { primary: "#112233" } },
      ],
    };
    const warned = validateDataPack(withUnknown);
    expect(warned.ok).toBe(true);
    if (warned.ok) {
      expect(warned.warnings.some((w) => w.code === "unknown_team")).toBe(true);
    }

    const bad = parseGraphics([{ teamId: "north-fc", colors: { primary: "blue" } }]);
    expect(bad.errors.some((e) => e.code === "invalid_hex")).toBe(true);
  });

  it("loads countries.json with full/short names, codes, and SVG flag paths", () => {
    const manifestJson = JSON.stringify({
      schemaVersion: 2,
      id: "countries-test",
      name: "Countries Pack",
      type: "country",
      scope: { code: "BRA", countryCode: "BRA" },
      sport: "football",
      license: "MIT",
      author: "Test",
      countryId: "bra",
      files: {
        teams: "teams.csv",
        athletes: "athletes.csv",
        competitions: "competitions.json",
        countries: "countries.json",
      },
    });
    const teamsCsv = [
      "id,name,shortName,code,reputation,balance,transferBudget,wageBudget,strategyId",
      "club-a,Clube Atlético Alpha,Atlético Alpha,caa,5000,1000000,200000,80000,balanced",
      "club-b,Sport Club Beta,SC Beta,scb,5000,1000000,200000,80000,balanced",
    ].join("\n");
    const athletesCsv = [
      "id,teamId,name,birthDate,positions,currentAbility,potentialAbility,wage,contractExpires",
      "p1,club-a,Player 1,2000-01-01,mf,60,70,1000,2028-01-01",
    ].join("\n");
    const competitionsJson = JSON.stringify([
      {
        id: "serie-a",
        name: "Campeonato Brasileiro Série A",
        shortName: "Série A",
        code: "bra1",
        countryId: "bra",
        format: "league_round_robin",
        legs: 2,
        tier: 1,
        teamIds: ["club-a", "club-b"],
        tieBreakers: ["points"],
        calendar: {
          type: "calendar_year",
          startMonth: 1,
          endMonth: 12,
          phases: [
            {
              type: "regular_season",
              name: "Regular Season",
              order: 1,
              format: "round_robin",
              teamsQualify: 1,
              pointsCarryOver: false,
              tieBreakers: ["points"],
            },
          ],
        },
      },
    ]);
    const countriesJson = JSON.stringify([
      {
        id: "bra",
        name: "Brasil",
        fullName: "República Federativa do Brasil",
        shortName: "Brasil",
        code: "BRA",
        region: "South America",
        flag: { kind: "ref", path: "flags/bra.svg" },
      },
    ]);

    const result = loadDataPackFromFileMap(
      new Map([
        ["manifest.json", manifestJson],
        ["teams.csv", teamsCsv],
        ["athletes.csv", athletesCsv],
        ["competitions.json", competitionsJson],
        ["countries.json", countriesJson],
        ["flags/bra.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 2"/>'],
      ]),
    );

    if (!result.ok) {
      throw new Error(formatValidationIssues(result.errors));
    }
    expect(result.ok).toBe(true);
    expect(result.pack.countries).toHaveLength(1);
    expect(result.pack.countries?.[0]).toMatchObject({
      id: "bra",
      name: "Brasil",
      fullName: "República Federativa do Brasil",
      shortName: "Brasil",
      code: "BRA",
      region: "South America",
      flag: { kind: "svg", markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 2"/>' },
    });
    expect(result.pack.competitions[0]?.countryId).toBe("bra");
    expect(result.pack.competitions[0]?.shortName).toBe("Série A");
    expect(result.pack.competitions[0]?.code).toBe("BRA1");
    expect(result.pack.teams[0]?.shortName).toBe("Atlético Alpha");
    expect(result.pack.teams[0]?.code).toBe("CAA");
    expect(result.pack.teams[1]?.shortName).toBe("SC Beta");
    expect(result.pack.teams[1]?.code).toBe("SCB");
  });
});
