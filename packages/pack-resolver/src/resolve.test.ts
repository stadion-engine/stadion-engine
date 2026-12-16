// SPDX-License-Identifier: AGPL-3.0-or-later
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  DataPack,
  DataPackAthleteRow,
  DataPackCompetition,
  DataPackTeamRow,
  DataPackType,
} from "@stadion-engine/data";
import { loadDataPackFromDirectory } from "@stadion-engine/data/node";
import { describe, expect, it } from "vitest";
import { deriveScopeSeed, resolveDataPacks } from "./resolve.js";
import type { ResolveProgressEvent } from "./types.js";

function makeTeam(
  id: string,
  name: string,
  rep = 3500,
  extra?: Partial<DataPackTeamRow>,
): DataPackTeamRow {
  return {
    id,
    name,
    shortName: name.slice(0, 12),
    code: id.slice(0, 3).toUpperCase(),
    reputation: rep,
    balance: 2_000_000,
    transferBudget: 500_000,
    wageBudget: 120_000,
    strategyId: "balanced",
    ...extra,
  };
}

function makeAthletes(teams: DataPackTeamRow[], idPrefix = ""): DataPackAthleteRow[] {
  return teams.flatMap((team) =>
    ["gk", "df", "mf", "fw"].map((pos, idx) => ({
      id: `${idPrefix}${team.id}_ath_${idx + 1}`,
      teamId: team.id,
      name: `${team.name} Player ${idx + 1}`,
      birthDate: "2000-03-10",
      positions: [pos],
      currentAbility: 65,
      potentialAbility: 75,
      wage: 1500,
      contractExpires: "2028-06-30",
      attributes: { pace: 12, shooting: 12, passing: 12, defending: 12 },
    })),
  );
}

function makeLeague(
  id: string,
  name: string,
  teamIds: string[],
  extra?: Partial<DataPackCompetition>,
): DataPackCompetition {
  return {
    id,
    name,
    format: "league_round_robin",
    legs: 2,
    tier: 1,
    teamIds,
    tieBreakers: ["points", "scoreDifference", "scoreFor"],
    calendar: {
      type: "calendar_year",
      startMonth: 4,
      endMonth: 11,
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
    ...extra,
  };
}

function makeCup(
  id: string,
  name: string,
  teamIds: string[],
  rounds: number,
  extra?: Partial<DataPackCompetition>,
): DataPackCompetition {
  return {
    id,
    name,
    format: "pure_knockout",
    legs: 1,
    isCup: true,
    teamIds,
    tieBreakers: ["scoreDifference"],
    calendar: {
      type: "calendar_year",
      startMonth: 2,
      endMonth: 10,
      phases: [
        {
          type: "knockout",
          name: "Knockout",
          order: 1,
          format: "knockout",
          knockoutRounds: [{ round: "final", teams: rounds, twoLegged: false }],
          teamsQualify: 1,
          pointsCarryOver: false,
          tieBreakers: ["scoreDifference"],
        },
      ],
    },
    ...extra,
  };
}

function makePack(opts: {
  id: string;
  name: string;
  type: DataPackType;
  code: string;
  countryCode?: string;
  parentScope?: string;
  standalone?: boolean;
  teams: DataPackTeamRow[];
  athletes?: DataPackAthleteRow[];
  competitions: DataPackCompetition[];
  links?: DataPack["manifest"]["links"];
  exports?: DataPack["manifest"]["exports"];
  fallbackTeams?: DataPack["manifest"]["fallbackTeams"];
  countries?: DataPack["countries"];
  territories?: DataPack["territories"];
  regions?: DataPack["regions"];
}): DataPack {
  return {
    manifest: {
      schemaVersion: 2,
      id: opts.id,
      name: opts.name,
      type: opts.type,
      scope: {
        code: opts.code,
        ...(opts.countryCode !== undefined ? { countryCode: opts.countryCode } : {}),
        ...(opts.parentScope !== undefined ? { parentScope: opts.parentScope } : {}),
      },
      ...(opts.standalone !== undefined ? { standalone: opts.standalone } : {}),
      sport: "football",
      license: "Procedural",
      author: "Test",
      ...(opts.links !== undefined ? { links: opts.links } : {}),
      ...(opts.exports !== undefined ? { exports: opts.exports } : {}),
      ...(opts.fallbackTeams !== undefined ? { fallbackTeams: opts.fallbackTeams } : {}),
      files: {
        ...(opts.type === "atlas"
          ? { territories: "territories.json" }
          : {
              teams: "teams.csv",
              athletes: "athletes.csv",
              competitions: "competitions.json",
            }),
      },
    },
    teams: opts.teams,
    athletes: opts.athletes ?? makeAthletes(opts.teams, `${opts.id}:`),
    competitions: opts.competitions,
    ...(opts.countries !== undefined ? { countries: opts.countries } : {}),
    ...(opts.territories !== undefined ? { territories: opts.territories } : {}),
    ...(opts.regions !== undefined ? { regions: opts.regions } : {}),
  };
}

describe("@stadion-engine/pack-resolver", () => {
  it("resolves a standalone world tournament cleanly without altering clean IDs", () => {
    const teams = [makeTeam("vesperia", "Vesperia"), makeTeam("nordland", "Nordland")];
    const worldCup = makePack({
      id: "world.cup-2026",
      name: "World Cup 2026",
      type: "world",
      code: "wc-2026",
      standalone: true,
      teams,
      competitions: [makeCup("wc_2026", "World Cup", ["vesperia", "nordland"], 2)],
    });

    const result = resolveDataPacks([worldCup]);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.mergedPack?.teams.map((t) => t.id)).toEqual(["vesperia", "nordland"]);
    expect(result.mergedPack?.competitions[0]?.pyramidId).toBe("world:wc-2026");
  });

  it("resolves a standalone multi-division region pack preserving tier promotion/relegation", () => {
    const a1Teams = [makeTeam("sol", "Sol FC"), makeTeam("mar", "Mar AC")];
    const a2Teams = [makeTeam("serra", "Serra EC"), makeTeam("vale", "Vale FC")];
    const regionPack = makePack({
      id: "region.vlm",
      name: "Valemonte A1/A2",
      type: "region",
      code: "VSP-VLM",
      countryCode: "VSP",
      teams: [...a1Teams, ...a2Teams],
      competitions: [
        makeLeague("vlm_a1", "Valemonte A1", ["sol", "mar"], {
          tier: 1,
          relegationSlots: 1,
          promotionSlots: 0,
        }),
        makeLeague("vlm_a2", "Valemonte A2", ["serra", "vale"], {
          tier: 2,
          promotionSlots: 1,
          relegationSlots: 0,
        }),
      ],
    });

    const result = resolveDataPacks([regionPack]);
    expect(result.ok).toBe(true);
    expect(result.mergedPack?.competitions.map((c) => c.pyramidId)).toEqual([
      "region:VSP-VLM",
      "region:VSP-VLM",
    ]);
  });

  it("merges shared clubs across country and multi-division region without duplicating squads", () => {
    const regTeams = [
      makeTeam("aurora", "Aurora Regional", 2900),
      makeTeam("rio", "Rio FC", 2600),
      makeTeam("pinhal", "Pinhal EC", 2300),
      makeTeam("lago", "Lago AC", 2200),
    ];
    const regionPack = makePack({
      id: "region.vlm",
      name: "Valemonte",
      type: "region",
      code: "VSP-VLM",
      countryCode: "VSP",
      teams: regTeams,
      athletes: makeAthletes(regTeams, "reg:"),
      exports: {
        rankingsByCompetition: {
          vlm_a1: ["aurora", "rio"],
        },
      },
      competitions: [
        makeLeague("vlm_a1", "Valemonte A1", ["aurora", "rio"], {
          tier: 1,
          relegationSlots: 1,
          promotionSlots: 0,
        }),
        makeLeague("vlm_a2", "Valemonte A2", ["pinhal", "lago"], {
          tier: 2,
          promotionSlots: 1,
          relegationSlots: 0,
        }),
      ],
    });

    const natTeams = [
      makeTeam("aurora", "Aurora Nacional", 4800),
      makeTeam("capital", "Capital SC", 4500),
    ];
    const countryPack = makePack({
      id: "country.vsp",
      name: "Vesperia",
      type: "country",
      code: "VSP",
      countryCode: "VSP",
      teams: natTeams,
      athletes: makeAthletes(natTeams, "nat:"),
      competitions: [
        makeLeague("vsp_a", "Liga Nacional", ["aurora", "capital"], { tier: 1 }),
        makeCup("copa_vsp", "Copa de Vesperia", ["capital"], 2),
      ],
      links: [
        {
          competitionId: "copa_vsp",
          targetType: "region",
          targetScope: "VSP-VLM",
          slots: 2,
          source: { kind: "ranking", competitionId: "vlm_a1" },
        },
      ],
    });

    const result = resolveDataPacks([countryPack, regionPack]);
    expect(result.ok).toBe(true);
    // Aurora unified into 1 team with national metadata winning & single squad (4 athletes)
    const auroras = result.mergedPack?.teams.filter((t) => t.id === "aurora") ?? [];
    expect(auroras).toHaveLength(1);
    expect(auroras[0]?.name).toBe("Aurora Nacional");
    expect(auroras[0]?.reputation).toBe(4800);
    expect(result.mergedPack?.athletes.filter((a) => a.teamId === "aurora")).toHaveLength(4);
    expect(result.infos.some((i) => i.code === "CLUB_MERGED_ACROSS_LEVELS")).toBe(true);

    // Copa de Vesperia started with ["capital"]; link skips already-present? No, "aurora" wasn't in cup yet -> adds ["aurora", "rio"]
    const copa = result.mergedPack?.competitions.find((c) => c.id === "copa_vsp");
    expect(copa?.teamIds).toEqual(["capital", "aurora", "rio"]);

    // Distinct pyramids preserved
    expect(result.mergedPack?.competitions.find((c) => c.id === "vlm_a1")?.pyramidId).toBe(
      "region:VSP-VLM",
    );
    expect(result.mergedPack?.competitions.find((c) => c.id === "vsp_a")?.pyramidId).toBe(
      "country:VSP",
    );
  });

  it("resolves 3-level DAG (country -> region -> local) in topological order", () => {
    const localPack = makePack({
      id: "local.psl",
      name: "Liga Municipal de Porto Sol",
      type: "local",
      code: "VSP-VLM-PSL",
      countryCode: "VSP",
      parentScope: "VSP-VLM",
      teams: [makeTeam("psl_1", "Porto Sol Atlético"), makeTeam("psl_2", "Praia Clube")],
      exports: {
        champions: { psl_div1: "psl_1" },
      },
      competitions: [makeLeague("psl_div1", "Municipal Div 1", ["psl_1", "psl_2"])],
    });

    const regionPack = makePack({
      id: "region.vlm",
      name: "Valemonte",
      type: "region",
      code: "VSP-VLM",
      countryCode: "VSP",
      parentScope: "VSP",
      teams: [makeTeam("vlm_1", "Valemonte SC"), makeTeam("vlm_2", "Serra Alta")],
      exports: {
        cupWinners: { copa_vlm: "psl_1" },
      },
      competitions: [makeCup("copa_vlm", "Copa Valemonte", ["vlm_1", "vlm_2"], 2)],
      links: [
        {
          competitionId: "copa_vlm",
          targetType: "local",
          targetScope: "VSP-VLM-PSL",
          slots: 1,
          source: { kind: "champion", competitionId: "psl_div1" },
        },
      ],
    });

    const countryPack = makePack({
      id: "country.vsp",
      name: "Vesperia",
      type: "country",
      code: "VSP",
      countryCode: "VSP",
      teams: [makeTeam("cap_fc", "Capital FC"), makeTeam("porto_fc", "Porto FC")],
      competitions: [makeCup("copa_nac", "Copa Nacional", ["cap_fc"], 2)],
      links: [
        {
          competitionId: "copa_nac",
          targetType: "region",
          targetScope: "VSP-VLM",
          slots: 1,
          source: { kind: "cupWinner", competitionId: "copa_vlm" },
        },
      ],
    });

    // Intentional reverse input order to verify topological sort
    const result = resolveDataPacks([countryPack, localPack, regionPack]);
    expect(result.ok).toBe(true);
    expect(result.mergedPack?.competitions.find((c) => c.id === "copa_vlm")?.teamIds).toEqual([
      "vlm_1",
      "vlm_2",
      "psl_1",
    ]);
    expect(result.mergedPack?.competitions.find((c) => c.id === "copa_nac")?.teamIds).toEqual([
      "cap_fc",
      "psl_1",
    ]);
  });

  it("uses atlas geography + loaded country exports + deterministic fallbackTeams for missing scopes", () => {
    const atlasPack = makePack({
      id: "atlas.meridia",
      name: "Atlas Meridia",
      type: "atlas",
      code: "meridia-atlas",
      teams: [],
      athletes: [],
      competitions: [],
      territories: [
        { id: "MRD", kind: "continent", name: "Meridia", code: "MRD" },
        { id: "ARC", parentId: "MRD", kind: "country", name: "Arcadia", code: "ARC" },
      ],
    });

    const vspPack = makePack({
      id: "country.vsp",
      name: "Vesperia",
      type: "country",
      code: "VSP",
      countryCode: "VSP",
      countries: [{ id: "VSP", name: "Vesperia", code: "VSP" }],
      teams: [makeTeam("vsp_1", "Estrela VSP"), makeTeam("vsp_2", "União VSP")],
      exports: { ranking: ["vsp_1", "vsp_2"] },
      competitions: [makeLeague("vsp_a", "Série A Vesperia", ["vsp_1", "vsp_2"])],
    });

    const continentalPack = makePack({
      id: "cont.meridia",
      name: "Copa Meridia",
      type: "continental",
      code: "MRD",
      teams: [],
      athletes: [],
      competitions: [makeCup("copa_mrd", "Copa Meridia", [], 4)],
      links: [
        {
          competitionId: "copa_mrd",
          targetType: "country",
          targetScope: "VSP",
          slots: 2,
          source: { kind: "ranking" },
        },
        {
          competitionId: "copa_mrd",
          targetType: "country",
          targetScope: "ARC",
          slots: 2,
          source: { kind: "ranking" },
        },
      ],
      fallbackTeams: {
        ARC: [
          makeTeam("arc_fb_1", "Arcadia Fallback 1", 4000, { countryId: "ARC" }),
          makeTeam("arc_fb_2", "Arcadia Fallback 2", 3800, { countryId: "ARC" }),
        ],
      },
    });
    // Continental pack with empty teams/athletes cannot pass standalone too_few_teams check unless it has >= 2 teams OR continental allows fallback resolution.
    // Wait: validateDataPack requires >= 2 teams for non-atlas packs! Give continental 2 host/seed teams or include fallback check.
    continentalPack.teams = [makeTeam("mrd_host_1", "Host 1"), makeTeam("mrd_host_2", "Host 2")];
    continentalPack.athletes = makeAthletes(continentalPack.teams, "host:");

    const result = resolveDataPacks([atlasPack, continentalPack, vspPack], {
      saveSeed: "fixed-seed",
      seasonYear: 2026,
    });
    expect(result.ok).toBe(true);
    expect(result.usedFallbacks).toEqual(["ARC"]);
    expect(result.warnings.some((w) => w.code === "MISSING_LINKED_SCOPE")).toBe(true);
    expect(result.warnings.some((w) => w.code === "FALLBACK_TEAMS_USED")).toBe(true);
    expect(result.territories.map((t) => t.id)).toEqual(["MRD", "ARC", "VSP"]);

    const copa = result.mergedPack?.competitions.find((c) => c.id === "copa_mrd");
    expect(copa?.teamIds).toEqual(["vsp_1", "vsp_2", "arc_fb_1", "arc_fb_2"]);
    // Fallback athletes created deterministically (18 players each)
    expect(result.mergedPack?.athletes.filter((a) => a.teamId === "arc_fb_1")).toHaveLength(18);
  });

  it("invokes Pass 1.5 scopeGenerator with territoryName, seasonYear, onProgress, and cross-ID export fallbacks", () => {
    const atlasPack = makePack({
      id: "atlas.meridia",
      name: "Atlas Meridia",
      type: "atlas",
      code: "mrd-atlas",
      teams: [],
      athletes: [],
      competitions: [],
      territories: [{ id: "GEN", kind: "country", name: "Genesia", code: "GEN" }],
    });

    const continentalPack = makePack({
      id: "cont.meridia",
      name: "Copa Meridia",
      type: "continental",
      code: "MRD",
      teams: [makeTeam("mrd_1", "Host A"), makeTeam("mrd_2", "Host B")],
      competitions: [makeCup("copa_mrd", "Copa Meridia", [], 2)],
      links: [
        {
          competitionId: "copa_mrd",
          targetType: "country",
          targetScope: "GEN",
          slots: 1,
          source: { kind: "ranking", competitionId: "expected_missing_league", offset: 1 },
        },
        {
          competitionId: "copa_mrd",
          targetType: "country",
          targetScope: "GEN",
          slots: 1,
          source: { kind: "cupWinner", competitionId: "expected_missing_cup" },
        },
      ],
    });

    const progressEvents: ResolveProgressEvent[] = [];
    let capturedTerritoryName: string | undefined;
    let capturedSeasonYear: number | undefined;
    let capturedSeed: number | undefined;

    const result = resolveDataPacks([atlasPack, continentalPack], {
      autoGenerateMissing: true,
      saveSeed: 42,
      seasonYear: 2027,
      onProgress: (ev) => progressEvents.push(ev),
      scopeGenerator: (opts) => {
        capturedTerritoryName = opts.territoryName;
        capturedSeasonYear = opts.seasonYear;
        capturedSeed = opts.seed;
        const genTeams = [
          makeTeam(`${opts.scopeCode.toLowerCase()}_1`, `Fictional ${opts.scopeCode} 1`),
          makeTeam(`${opts.scopeCode.toLowerCase()}_2`, `Fictional ${opts.scopeCode} 2`),
          makeTeam(`${opts.scopeCode.toLowerCase()}_3`, `Fictional ${opts.scopeCode} 3`),
        ];
        return makePack({
          id: `generated.${opts.scopeCode.toLowerCase()}`,
          name: opts.territoryName ?? `Fictional ${opts.scopeCode}`,
          type: opts.scopeType,
          code: opts.scopeCode,
          countryCode: opts.scopeCode,
          teams: genTeams,
          exports: {
            ranking: genTeams.map((t) => t.id),
            cupWinners: { gen_cup: "gen_3" },
          },
          competitions: [
            makeLeague(
              `gen_${opts.scopeCode}`,
              `Gen League`,
              genTeams.map((t) => t.id),
            ),
          ],
        });
      },
    });

    expect(result.ok).toBe(true);
    expect(capturedTerritoryName).toBe("Genesia");
    expect(capturedSeasonYear).toBe(2027);
    expect(capturedSeed).toBe(deriveScopeSeed(42, "country", "GEN"));
    expect(progressEvents).toEqual([
      { phase: "generating_scope", scopeType: "country", scopeCode: "GEN", current: 1, total: 1 },
    ]);
    expect(result.generatedScopes).toHaveLength(1);
    expect(result.generatedScopes[0]?.scopeCode).toBe("GEN");
    expect(result.infos.some((i) => i.code === "GENERATED_FICTIONAL_SCOPE")).toBe(true);
    expect(result.linkBindings[0]?.resolution).toBe("auto_generated");
    expect(result.mergedPack?.competitions.find((c) => c.id === "copa_mrd")?.teamIds).toEqual([
      "gen_2",
      "gen_3",
    ]);

    // When autoGenerateMissing is enabled without a scopeGenerator, emit clear warning
    const warnOnly = resolveDataPacks([continentalPack], {
      autoGenerateMissing: true,
    });
    expect(warnOnly.warnings.some((w) => w.code === "MISSING_SCOPE_GENERATOR")).toBe(true);
  });

  it("rejects cycles, duplicate playable scopes, insufficient fallbacks, and disambiguates raw team IDs", () => {
    const packA = makePack({
      id: "pack.a",
      name: "Pack A",
      type: "region",
      code: "REG-A",
      teams: [makeTeam("a1", "A1"), makeTeam("a2", "A2")],
      competitions: [makeCup("cup_a", "Cup A", ["a1", "a2"], 2)],
      links: [
        {
          competitionId: "cup_a",
          targetType: "region",
          targetScope: "REG-B",
          slots: 1,
          source: { kind: "ranking" },
        },
      ],
    });
    const packB = makePack({
      id: "pack.b",
      name: "Pack B",
      type: "region",
      code: "REG-B",
      teams: [makeTeam("b1", "B1"), makeTeam("b2", "B2")],
      competitions: [makeCup("cup_b", "Cup B", ["b1", "b2"], 2)],
      links: [
        {
          competitionId: "cup_b",
          targetType: "region",
          targetScope: "REG-A",
          slots: 1,
          source: { kind: "ranking" },
        },
      ],
    });

    const cycleRes = resolveDataPacks([packA, packB]);
    expect(cycleRes.ok).toBe(false);
    expect(cycleRes.errors.some((e) => e.code === "CYCLE_DETECTED")).toBe(true);

    const dup1 = makePack({
      id: "country.vsp.1",
      name: "VSP 1",
      type: "country",
      code: "VSP",
      teams: [makeTeam("t1", "T1"), makeTeam("t2", "T2")],
      competitions: [makeLeague("l1", "L1", ["t1", "t2"])],
    });
    const dup2 = makePack({
      id: "country.vsp.2",
      name: "VSP 2",
      type: "country",
      code: "VSP",
      teams: [makeTeam("t3", "T3"), makeTeam("t4", "T4")],
      competitions: [makeLeague("l2", "L2", ["t3", "t4"])],
    });
    const dupRes = resolveDataPacks([dup1, dup2]);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.errors.some((e) => e.code === "DUPLICATE_PLAYABLE_SCOPE")).toBe(true);

    // Cross-country raw team ID collision ("nacional") keeps both teams distinct
    const colVsp = makePack({
      id: "country.vsp",
      name: "Vesperia",
      type: "country",
      code: "VSP",
      countryCode: "VSP",
      teams: [makeTeam("nacional", "Nacional VSP"), makeTeam("v2", "VSP Two")],
      competitions: [makeLeague("vsp_1", "Liga VSP", ["nacional", "v2"])],
    });
    const colArc = makePack({
      id: "country.arc",
      name: "Arcadia",
      type: "country",
      code: "ARC",
      countryCode: "ARC",
      teams: [makeTeam("nacional", "Nacional ARC"), makeTeam("a2", "ARC Two")],
      competitions: [makeLeague("arc_1", "Liga ARC", ["nacional", "a2"])],
    });
    const colRes = resolveDataPacks([colVsp, colArc]);
    expect(colRes.ok).toBe(true);
    expect(
      colRes.mergedPack?.teams
        .filter((t) => t.name.startsWith("Nacional"))
        .map((t) => t.id)
        .sort(),
    ).toEqual(["ARC:nacional", "VSP:nacional"]);

    // Missing child with no fallbacks fails with INSUFFICIENT_FALLBACKS
    const missingNoFb = makePack({
      id: "country.missing",
      name: "Missing Child",
      type: "country",
      code: "VSP",
      teams: [makeTeam("m1", "M1"), makeTeam("m2", "M2")],
      competitions: [makeCup("c_m", "Copa", [], 2)],
      links: [
        {
          competitionId: "c_m",
          targetType: "region",
          targetScope: "VSP-NONE",
          slots: 2,
          source: { kind: "ranking" },
        },
      ],
    });
    const fbErrRes = resolveDataPacks([missingNoFb]);
    expect(fbErrRes.ok).toBe(false);
    expect(fbErrRes.errors.some((e) => e.code === "INSUFFICIENT_FALLBACKS")).toBe(true);
  });

  it("resolves official fictional disk fixtures (sample-fictional + sample-fictional-region) cleanly", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const countryDir = resolve(here, "../../data/fixtures/sample-fictional");
    const regionDir = resolve(here, "../../data/fixtures/sample-fictional-region");

    const countryRes = loadDataPackFromDirectory(countryDir);
    const regionRes = loadDataPackFromDirectory(regionDir);
    expect(countryRes.ok).toBe(true);
    expect(regionRes.ok).toBe(true);
    if (!countryRes.ok || !regionRes.ok) return;

    const resolved = resolveDataPacks([countryRes.pack, regionRes.pack]);
    expect(resolved.ok).toBe(true);
    expect(resolved.errors).toEqual([]);
    expect(resolved.infos.some((i) => i.code === "CLUB_MERGED_ACROSS_LEVELS")).toBe(true);
    expect(resolved.territories.map((t) => t.id)).toContain("FIC");
    expect(resolved.territories.map((t) => t.id)).toContain("FIC-NTH");

    const pyramids = new Set(resolved.mergedPack?.competitions.map((c) => c.pyramidId));
    expect(pyramids.has("country:FIC")).toBe(true);
    expect(pyramids.has("region:FIC-NTH")).toBe(true);
  });

  it("chains 3 levels (world -> continental with empty teams -> country) and respects fallbackTeams under autoGenerateMissing", () => {
    const countryA = makePack({
      id: "country.a",
      name: "Country A",
      type: "country",
      code: "AAA",
      countryCode: "AAA",
      teams: [makeTeam("a1", "Alpha 1"), makeTeam("a2", "Alpha 2")],
      competitions: [makeLeague("league_a", "Liga A", ["a1", "a2"])],
      exports: { ranking: ["a1", "a2"] },
    });

    const continental = makePack({
      id: "cont.north",
      name: "Continental North",
      type: "continental",
      code: "NRTH",
      teams: [],
      competitions: [makeCup("north_cup", "North Cup", [], 4)],
      links: [
        {
          competitionId: "north_cup",
          targetType: "country",
          targetScope: "AAA",
          slots: 2,
          source: { kind: "ranking" },
        },
        {
          competitionId: "north_cup",
          targetType: "country",
          targetScope: "BBB",
          slots: 2,
          source: { kind: "ranking" },
        },
      ],
      fallbackTeams: {
        BBB: [
          makeTeam("bbb_fb_1", "Beta Fallback 1", 4000, { countryId: "BBB" }),
          makeTeam("bbb_fb_2", "Beta Fallback 2", 3900, { countryId: "BBB" }),
        ],
      },
    });

    const world = makePack({
      id: "world.clubs",
      name: "World Clubs Cup",
      type: "world",
      code: "WORLD",
      teams: [],
      competitions: [makeCup("world_cup", "World Clubs Cup", [], 4)],
      links: [
        {
          competitionId: "world_cup",
          targetType: "continental",
          targetScope: "NRTH",
          slots: 4,
          source: { kind: "ranking", competitionId: "north_cup" },
        },
      ],
    });

    const resolved = resolveDataPacks([world, continental, countryA], {
      autoGenerateMissing: true,
      saveSeed: 99,
      scopeGenerator: (opts) => {
        throw new Error(`Should not auto-generate covered fallback scope ${opts.scopeCode}`);
      },
    });

    expect(resolved.ok).toBe(true);
    expect(resolved.errors).toEqual([]);
    expect(resolved.generatedScopes).toEqual([]);
    expect(resolved.usedFallbacks).toContain("BBB");
    const worldComp = resolved.mergedPack?.competitions.find((c) => c.id === "world_cup");
    expect(worldComp?.teamIds).toEqual(["a1", "a2", "bbb_fb_1", "bbb_fb_2"]);
  });

  it("uses a compact composite name and deduped license when many packs are merged", () => {
    const many = Array.from({ length: 8 }, (_, i) => {
      const code = `C${String(i).padStart(2, "0")}`;
      const t1 = makeTeam(`${code.toLowerCase()}1`, `Club ${code} 1`);
      const t2 = makeTeam(`${code.toLowerCase()}2`, `Club ${code} 2`);
      return makePack({
        id: `country.${code.toLowerCase()}`,
        name: `Country ${code} Full Official Name`,
        type: "country",
        code,
        countryCode: code,
        standalone: true,
        teams: [t1, t2],
        competitions: [makeLeague(`league_${code.toLowerCase()}`, `Liga ${code}`, [t1.id, t2.id])],
      });
    });

    const resolved = resolveDataPacks(many);
    expect(resolved.ok).toBe(true);
    expect(resolved.sourcePackCount).toBe(8);
    expect(resolved.mergedPack?.manifest.name).toBe("Assembled World (8 modules)");
    expect(resolved.mergedPack?.manifest.name.includes(" + ")).toBe(false);
    expect(resolved.mergedPack?.manifest.license).toBe("Procedural");
  });
});
