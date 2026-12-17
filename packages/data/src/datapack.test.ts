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
import { dataPackToFileContents } from "./serialize.js";
import { parseGraphics, validateDataPack, validateManifest } from "./validate.js";
import { DATA_PACK_TYPES, type DataPack } from "./schema.js";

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

  it("round-trips via dataPackToFileContents file map", () => {
    const loaded = loadDataPackFromDirectory(sampleDir);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const files = dataPackToFileContents(loaded.pack);
    expect(files["manifest.json"]).toContain("sample-fictional");
    const again = loadDataPackFromFileMap(new Map(Object.entries(files)));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.pack.teams).toEqual(loaded.pack.teams);
    expect(again.pack.athletes).toEqual(loaded.pack.athletes);
    expect(again.pack.competitions).toEqual(loaded.pack.competitions);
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
      [
        "sample-fictional/territories.json",
        readFileSync(join(sampleDir, "territories.json"), "utf8"),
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

function makeMinimalPlayableFiles(extraTeams = 2) {
  const teamIds = Array.from({ length: extraTeams }, (_, i) => `team-${i + 1}`);
  const teamsCsv = [
    "id,name,reputation,balance,transferBudget,wageBudget,strategyId",
    ...teamIds.map((id, i) => `${id},Club ${i + 1},3000,1000000,200000,80000,balanced`),
  ].join("\n");
  const athletesCsv = [
    "id,teamId,name,birthDate,positions,currentAbility,potentialAbility,wage,contractExpires",
    ...teamIds.map(
      (id, i) => `ath-${i + 1},${id},Player ${i + 1},2000-01-01,mf,60,70,1000,2028-01-01`,
    ),
  ].join("\n");
  const competitionsJson = JSON.stringify([
    {
      id: "main-league",
      name: "Main League",
      format: "league_round_robin",
      legs: 2,
      tier: 1,
      teamIds,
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
  return { teamsCsv, athletesCsv, competitionsJson, teamIds };
}

describe("modular data pack schema (v0.9)", () => {
  it("accepts all 7 pack types including standalone atlas round-trip", () => {
    const atlasFiles = new Map<string, string>([
      [
        "manifest.json",
        JSON.stringify({
          schemaVersion: 2,
          id: "global-atlas",
          name: "Global Fictional Atlas",
          type: "atlas",
          playable: false,
          scope: { code: "global" },
          sport: "football",
          license: "CC0",
          author: "Test",
          files: {
            territories: "territories.json",
            regions: "regions.json",
          },
        }),
      ],
      [
        "territories.json",
        JSON.stringify([
          { id: "vsp", kind: "country", name: "Vesperia", code: "VSP" },
          { id: "vsp-val", parentId: "vsp", kind: "region", name: "Valemonte", code: "VLM" },
        ]),
      ],
      [
        "regions.json",
        JSON.stringify([
          {
            id: "vsp-val",
            countryId: "vsp",
            name: "Valemonte",
            shortName: "Valemonte",
            code: "VLM",
          },
        ]),
      ],
    ]);

    const atlasResult = loadDataPackFromFileMap(atlasFiles);
    if (!atlasResult.ok) {
      throw new Error(formatValidationIssues(atlasResult.errors));
    }
    expect(atlasResult.pack.manifest.type).toBe("atlas");
    expect(atlasResult.pack.teams).toHaveLength(0);
    expect(atlasResult.pack.territories).toHaveLength(2);
    expect(atlasResult.pack.regions).toHaveLength(1);

    const tmpDir = mkdtempSync(join(tmpdir(), "stadion-atlas-"));
    try {
      exportDataPackToDirectory(atlasResult.pack, tmpDir);
      const reloaded = loadDataPackFromDirectory(tmpDir);
      expect(reloaded.ok).toBe(true);
      if (reloaded.ok) {
        expect(reloaded.pack.territories).toEqual(atlasResult.pack.territories);
        expect(reloaded.pack.regions).toEqual(atlasResult.pack.regions);
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }

    const { teamsCsv, athletesCsv, competitionsJson } = makeMinimalPlayableFiles(2);
    for (const packType of DATA_PACK_TYPES.filter((t) => t !== "atlas")) {
      const res = loadDataPackFromFileMap(
        new Map([
          [
            "manifest.json",
            JSON.stringify({
              schemaVersion: 2,
              id: `pack-${packType}`,
              name: `Pack ${packType}`,
              type: packType,
              scope: { code: `SCOPE-${packType.toUpperCase()}` },
              sport: "football",
              license: "Procedural",
              author: "Test",
              files: {
                teams: "teams.csv",
                athletes: "athletes.csv",
                competitions: "competitions.json",
              },
            }),
          ],
          ["teams.csv", teamsCsv],
          ["athletes.csv", athletesCsv],
          ["competitions.json", competitionsJson],
        ]),
      );
      expect(res.ok).toBe(true);
    }
  });

  it("enforces strict manifest requirements without legacy fallback", () => {
    const baseManifest = {
      schemaVersion: 2,
      id: "strict-pack",
      name: "Strict Pack",
      type: "country",
      scope: { code: "VSP" },
      sport: "football",
      license: "MIT",
      author: "Test",
      files: {
        teams: "teams.csv",
        athletes: "athletes.csv",
        competitions: "competitions.json",
      },
    };

    const missingType = validateManifest({ ...baseManifest, type: undefined });
    expect(missingType.errors.some((e) => e.code === "missing_pack_type")).toBe(true);

    const invalidType = validateManifest({ ...baseManifest, type: "galaxy" });
    expect(invalidType.errors.some((e) => e.code === "invalid_pack_type")).toBe(true);

    const missingScope = validateManifest({ ...baseManifest, scope: undefined });
    expect(missingScope.errors.some((e) => e.code === "missing_scope")).toBe(true);

    const missingLicense = validateManifest({ ...baseManifest, license: "" });
    expect(missingLicense.errors.some((e) => e.code === "missing_license")).toBe(true);

    const linksOnAtlas = validateManifest({
      ...baseManifest,
      type: "atlas",
      files: { territories: "territories.json" },
      links: [
        {
          competitionId: "main-league",
          targetType: "country",
          targetScope: "VSP",
          slots: 2,
          source: { kind: "ranking" },
        },
      ],
    });
    expect(linksOnAtlas.errors.some((e) => e.code === "invalid_links_on_atlas")).toBe(true);

    const selfLink = validateManifest({
      ...baseManifest,
      links: [
        {
          competitionId: "main-league",
          targetType: "country",
          targetScope: "VSP",
          slots: 1,
          source: { kind: "champion" },
        },
      ],
    });
    expect(selfLink.errors.some((e) => e.code === "self_link_forbidden")).toBe(true);

    const { teamsCsv, athletesCsv, competitionsJson } = makeMinimalPlayableFiles(2);
    const badLinkComp = loadDataPackFromFileMap(
      new Map([
        [
          "manifest.json",
          JSON.stringify({
            ...baseManifest,
            links: [
              {
                competitionId: "non-existent-comp",
                targetType: "region",
                targetScope: "VSP-NORTH",
                slots: 2,
                source: { kind: "ranking" },
              },
            ],
          }),
        ],
        ["teams.csv", teamsCsv],
        ["athletes.csv", athletesCsv],
        ["competitions.json", competitionsJson],
      ]),
    );
    expect(badLinkComp.ok).toBe(false);
    if (!badLinkComp.ok) {
      expect(badLinkComp.errors.some((e) => e.code === "invalid_link_competition")).toBe(true);
    }
  });

  it("loads multi-level territories.json and rejects territory parentId cycles", () => {
    const { teamsCsv, athletesCsv, competitionsJson } = makeMinimalPlayableFiles(2);
    const manifestJson = JSON.stringify({
      schemaVersion: 2,
      id: "local-city",
      name: "City Amateur League",
      type: "local",
      scope: { code: "VSP-VLM-PSL", parentScope: "VSP-VLM", countryCode: "VSP" },
      sport: "football",
      license: "CC0",
      author: "Test",
      files: {
        teams: "teams.csv",
        athletes: "athletes.csv",
        competitions: "competitions.json",
        territories: "territories.json",
      },
    });

    const validTree = loadDataPackFromFileMap(
      new Map([
        ["manifest.json", manifestJson],
        ["teams.csv", teamsCsv],
        ["athletes.csv", athletesCsv],
        ["competitions.json", competitionsJson],
        [
          "territories.json",
          JSON.stringify([
            { id: "cont", kind: "continent", name: "Meridia", code: "MRD" },
            { id: "vsp", parentId: "cont", kind: "country", name: "Vesperia", code: "VSP" },
            { id: "vlm", parentId: "vsp", kind: "region", name: "Valemonte", code: "VLM" },
            {
              id: "psl",
              parentId: "vlm",
              kind: "city",
              name: "Porto Sol",
              code: "PSL",
              flag: { kind: "ref", path: "flags/psl.svg" },
            },
          ]),
        ],
        ["flags/psl.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"/>'],
      ]),
    );
    expect(validTree.ok).toBe(true);
    if (validTree.ok) {
      expect(validTree.pack.territories).toHaveLength(4);
      expect(validTree.pack.territories?.[3]?.flag).toEqual({
        kind: "svg",
        markup: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"/>',
      });
    }

    const selfParent = loadDataPackFromFileMap(
      new Map([
        ["manifest.json", manifestJson],
        ["teams.csv", teamsCsv],
        ["athletes.csv", athletesCsv],
        ["competitions.json", competitionsJson],
        [
          "territories.json",
          JSON.stringify([
            { id: "vsp", parentId: "vsp", kind: "country", name: "Vesperia", code: "VSP" },
          ]),
        ],
      ]),
    );
    expect(selfParent.ok).toBe(false);
    if (!selfParent.ok) {
      expect(selfParent.errors.some((e) => e.code === "self_parent_territory")).toBe(true);
    }

    const multiCycle = loadDataPackFromFileMap(
      new Map([
        ["manifest.json", manifestJson],
        ["teams.csv", teamsCsv],
        ["athletes.csv", athletesCsv],
        ["competitions.json", competitionsJson],
        [
          "territories.json",
          JSON.stringify([
            { id: "a", parentId: "b", kind: "region", name: "A", code: "A" },
            { id: "b", parentId: "a", kind: "city", name: "B", code: "B" },
          ]),
        ],
      ]),
    );
    expect(multiCycle.ok).toBe(false);
    if (!multiCycle.ok) {
      expect(multiCycle.errors.some((e) => e.code === "territory_cycle")).toBe(true);
    }
  });

  it("allows empty teamIds on upper competitions populated via links and parses fallbackTeams", () => {
    const { teamsCsv, athletesCsv } = makeMinimalPlayableFiles(2);
    const result = loadDataPackFromFileMap(
      new Map([
        [
          "manifest.json",
          JSON.stringify({
            schemaVersion: 2,
            id: "continental-meridia",
            name: "Copa Meridia",
            type: "continental",
            scope: { code: "MRD", continentCode: "MRD" },
            sport: "football",
            license: "Procedural",
            author: "Test",
            links: [
              {
                competitionId: "copa_meridia",
                targetType: "country",
                targetScope: "VSP",
                slots: 4,
                source: { kind: "ranking" },
              },
            ],
            exports: {
              cupWinners: { copa_meridia: "team-1" },
            },
            fallbackTeams: {
              VSP: [
                {
                  id: "fb-vsp-1",
                  name: "Vesperia Fallback 1",
                  shortName: "VF1",
                  code: "VF1",
                  reputation: 3400,
                  balance: 1000000,
                  transferBudget: 200000,
                  wageBudget: 80000,
                  strategyId: "balanced",
                },
              ],
            },
            files: {
              teams: "teams.csv",
              athletes: "athletes.csv",
              competitions: "competitions.json",
            },
          }),
        ],
        ["teams.csv", teamsCsv],
        ["athletes.csv", athletesCsv],
        [
          "competitions.json",
          JSON.stringify([
            {
              id: "copa_meridia",
              name: "Copa Meridia",
              format: "pure_knockout",
              legs: 2,
              isCup: true,
              teamIds: [],
              tieBreakers: ["goal_difference"],
              calendar: {
                type: "calendar_year",
                startMonth: 3,
                endMonth: 11,
                phases: [
                  {
                    type: "knockout",
                    name: "Knockout",
                    order: 1,
                    format: "knockout",
                    knockoutRounds: [{ round: "final", teams: 2, twoLegged: true }],
                    teamsQualify: 1,
                    pointsCarryOver: false,
                    tieBreakers: ["goal_difference"],
                  },
                ],
              },
            },
          ]),
        ],
      ]),
    );

    if (!result.ok) {
      throw new Error(formatValidationIssues(result.errors));
    }
    expect(result.pack.manifest.links).toHaveLength(1);
    expect(result.pack.manifest.fallbackTeams?.VSP).toHaveLength(1);
    expect(result.pack.manifest.exports?.cupWinners?.copa_meridia).toBe("team-1");
  });

  it("supports multi-division regional pyramids, optional CSV columns, and pyramidId tier isolation", () => {
    const teamsCsv = [
      "id,name,shortName,code,reputation,balance,transferBudget,wageBudget,strategyId,countryId,regionId,territoryId,canonicalId",
      "r1,Regional A1 Alpha,Alpha,R1A,3200,1000000,200000,80000,balanced,vsp,vsp-val,val,VSP:r1",
      "r2,Regional A1 Beta,Beta,R1B,3100,1000000,200000,80000,balanced,vsp,vsp-val,val,VSP:r2",
      "r3,Regional A2 Gamma,Gamma,R2G,2600,600000,100000,40000,balanced,vsp,vsp-val,val,VSP:r3",
      "r4,Regional A2 Delta,Delta,R2D,2500,600000,100000,40000,balanced,vsp,vsp-val,val,VSP:r4",
    ].join("\n");
    const athletesCsv = [
      "id,teamId,name,birthDate,positions,currentAbility,potentialAbility,wage,contractExpires,nationalityCountryId,pace",
      "a1,r1,Player One,2001-02-03,fw,65,75,1500,2028-12-31,vsp,14",
      "a2,r3,Player Two,2002-04-05,mf,60,70,1200,2028-12-31,vsp,12",
    ].join("\n");
    const defaultCalendar = {
      type: "calendar_year",
      startMonth: 1,
      endMonth: 4,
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
    };
    const competitionsJson = JSON.stringify([
      {
        id: "val_a1",
        name: "Estadual Valemonte A1",
        format: "league_round_robin",
        legs: 2,
        tier: 1,
        promotionSlots: 0,
        relegationSlots: 1,
        regionId: "vsp-val",
        territoryId: "val",
        pyramidId: "region:VSP-VLM",
        teamIds: ["r1", "r2"],
        tieBreakers: ["points"],
        calendar: defaultCalendar,
      },
      {
        id: "val_a2",
        name: "Estadual Valemonte A2",
        format: "league_round_robin",
        legs: 2,
        tier: 2,
        promotionSlots: 1,
        relegationSlots: 0,
        regionId: "vsp-val",
        territoryId: "val",
        pyramidId: "region:VSP-VLM",
        teamIds: ["r3", "r4"],
        tieBreakers: ["points"],
        calendar: defaultCalendar,
      },
      {
        id: "city_sub_1",
        name: "Copa Municipal Série 1",
        format: "league_round_robin",
        legs: 1,
        tier: 1,
        pyramidId: "local:VSP-PSL",
        teamIds: ["r3", "r4"],
        tieBreakers: ["points"],
        calendar: defaultCalendar,
      },
    ]);

    const loaded = loadDataPackFromFileMap(
      new Map([
        [
          "manifest.json",
          JSON.stringify({
            schemaVersion: 2,
            id: "region-vlm",
            name: "Valemonte Regional Pack",
            type: "region",
            scope: {
              code: "VSP-VLM",
              parentScope: "VSP",
              countryCode: "VSP",
              regionCode: "VSP-VLM",
            },
            sport: "football",
            license: "CC-BY-4.0",
            author: "Test",
            files: {
              teams: "teams.csv",
              athletes: "athletes.csv",
              competitions: "competitions.json",
            },
          }),
        ],
        ["teams.csv", teamsCsv],
        ["athletes.csv", athletesCsv],
        ["competitions.json", competitionsJson],
      ]),
    );
    if (!loaded.ok) {
      throw new Error(formatValidationIssues(loaded.errors));
    }

    expect(loaded.pack.teams[0]?.canonicalId).toBe("VSP:r1");
    expect(loaded.pack.teams[0]?.regionId).toBe("vsp-val");
    expect(loaded.pack.athletes[0]?.nationalityCountryId).toBe("vsp");
    expect(loaded.pack.athletes[0]?.attributes).toEqual({ pace: 14 });
    expect(loaded.pack.competitions[0]?.pyramidId).toBe("region:VSP-VLM");
    expect(loaded.pack.competitions[2]?.pyramidId).toBe("local:VSP-PSL");

    const tmpDir = mkdtempSync(join(tmpdir(), "stadion-region-"));
    try {
      exportDataPackToDirectory(loaded.pack, tmpDir);
      const reloaded = loadDataPackFromDirectory(tmpDir);
      expect(reloaded.ok).toBe(true);
      if (reloaded.ok) {
        expect(reloaded.pack.teams).toEqual(loaded.pack.teams);
        expect(reloaded.pack.athletes).toEqual(loaded.pack.athletes);
        expect(reloaded.pack.competitions).toEqual(loaded.pack.competitions);
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }

    const collidingTiers = validateDataPack({
      ...loaded.pack,
      competitions: loaded.pack.competitions.map((comp) => ({
        ...comp,
        pyramidId: "shared-pyramid",
      })),
    });
    expect(collidingTiers.ok).toBe(false);
    if (!collidingTiers.ok) {
      expect(collidingTiers.errors.some((e) => e.code === "duplicate_tier")).toBe(true);
    }
  });

  it("validates a linked continental module with empty teams.csv and deferred group_knockout rounds", () => {
    const res = validateDataPack({
      manifest: {
        schemaVersion: 2,
        id: "cont-test",
        name: "Continental Cup",
        type: "continental",
        scope: { code: "EU", parentScope: "WORLD" },
        sport: "football",
        license: "CC-BY-SA-4.0",
        author: "Test",
        links: [
          {
            competitionId: "eu_cup",
            targetType: "country",
            targetScope: "ESP",
            slots: 4,
            source: { kind: "ranking" },
          },
          {
            competitionId: "eu_cup",
            targetType: "country",
            targetScope: "FRA",
            slots: 4,
            source: { kind: "ranking" },
          },
        ],
        files: {
          teams: "teams.csv",
          athletes: "athletes.csv",
          competitions: "competitions.json",
        },
        competitionSchemaVersion: 2,
      },
      teams: [],
      athletes: [],
      competitions: [
        {
          id: "eu_cup",
          name: "Continental Champions Cup",
          format: "group_knockout",
          legs: 2,
          isCup: true,
          teamIds: [],
          tieBreakers: ["points", "scoreDifference"],
          calendar: {
            type: "european",
            startMonth: 9,
            endMonth: 5,
            phases: [
              {
                type: "group_stage",
                name: "Grupos",
                order: 1,
                format: "groups",
                groupStage: {
                  groupCount: 2,
                  teamsPerGroup: 4,
                  advancePerGroup: 2,
                  format: "round_robin",
                },
                teamsQualify: 4,
                pointsCarryOver: false,
                tieBreakers: ["points", "scoreDifference"],
              },
              {
                type: "knockout",
                name: "Mata-mata",
                order: 2,
                format: "knockout",
                knockoutRounds: [
                  { round: "semi", teams: 4, twoLegged: true },
                  { round: "final", teams: 2, twoLegged: false },
                ],
                teamsQualify: 1,
                pointsCarryOver: false,
                tieBreakers: [],
              },
            ],
          },
        },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(formatValidationIssues(res.errors));
  });
});
