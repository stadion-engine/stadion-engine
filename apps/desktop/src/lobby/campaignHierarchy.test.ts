// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import { describe, expect, it } from "vitest";
import type { LobbyClubOption } from "./clubOptions";
import { buildAdaptiveCampaignHierarchy, buildCampaignHierarchy } from "./campaignHierarchy";

function makeClubs(names: string[]): LobbyClubOption[] {
  return names.map((name) => ({
    id: name.toLowerCase().replace(/\s+/g, "-"),
    name,
    shortName: name.slice(0, 6),
    code: name
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 3)
      .toUpperCase(),
    crest: { kind: "svg", markup: "<svg />" },
  }));
}

describe("buildCampaignHierarchy", () => {
  it("groups a generated campaign under a single fallback country and division", () => {
    const clubs = makeClubs(["Zeta FC", "Alpha FC"]);
    const tree = buildCampaignHierarchy({
      dataPack: null,
      clubOptions: clubs,
      fallbackCountryLabel: "Mundo Fictício",
      fallbackDivisionLabel: "Liga Principal",
      otherClubsDivisionLabel: "Outros clubes",
    });

    expect(tree).toHaveLength(1);
    expect(tree[0]?.name).toBe("Mundo Fictício");
    expect(tree[0]?.divisions).toHaveLength(1);
    expect(tree[0]?.divisions[0]?.name).toBe("Liga Principal");
    expect(tree[0]?.divisions[0]?.tier).toBe(1);
    expect(tree[0]?.divisions[0]?.clubs.map((c) => c.name)).toEqual(["Alpha FC", "Zeta FC"]);
  });

  it("uses pack countries (fullName, shortName, code, flag) and competition countryId", () => {
    const clubs = makeClubs([
      "Flamengo",
      "Botafogo",
      "Guarani",
      "Arsenal",
      "Chelsea",
      "Free Agent FC",
    ]);

    const pack = {
      manifest: {
        schemaVersion: 2,
        id: "multi",
        name: "World Super Pack",
        type: "world",
        scope: { code: "world" },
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
      },
      teams: [],
      athletes: [],
      countries: [
        {
          id: "bra",
          name: "Brasil",
          fullName: "República Federativa do Brasil",
          shortName: "Brasil",
          code: "BRA",
          flag: { kind: "svg", markup: "<svg />" },
        },
        {
          id: "eng",
          name: "England",
          fullName: "England",
          shortName: "England",
          code: "ENG",
        },
      ],
      competitions: [
        {
          id: "copa-br",
          name: "Copa do Brasil",
          format: "pure_knockout",
          legs: 2,
          isCup: true,
          countryId: "bra",
          teamIds: ["flamengo", "botafogo", "guarani"],
          tieBreakers: ["points"],
        },
        {
          id: "serie-b",
          name: "Série B",
          format: "league_round_robin",
          legs: 2,
          tier: 2,
          countryId: "bra",
          teamIds: ["guarani"],
          tieBreakers: ["points"],
        },
        {
          id: "serie-a",
          name: "Campeonato Brasileiro Série A",
          shortName: "Série A",
          code: "BRA1",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          teamIds: ["flamengo", "botafogo"],
          tieBreakers: ["points"],
        },
        {
          id: "premier",
          name: "Premier League",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          countryId: "eng",
          teamIds: ["chelsea", "arsenal"],
          tieBreakers: ["points"],
        },
      ],
    } as unknown as DataPack;

    const tree = buildCampaignHierarchy({
      dataPack: pack,
      clubOptions: clubs,
      fallbackCountryLabel: "Mundo",
      fallbackDivisionLabel: "Divisão 1",
      otherClubsDivisionLabel: "Outros clubes",
    });

    expect(tree.map((c) => c.name)).toEqual(["Brasil", "England"]);
    expect(tree[0]).toMatchObject({
      id: "bra",
      name: "Brasil",
      fullName: "República Federativa do Brasil",
      shortName: "Brasil",
      code: "BRA",
      flag: { kind: "svg", markup: "<svg />" },
    });
    expect(tree[0]?.divisions.map((d) => d.name)).toEqual([
      "Campeonato Brasileiro Série A",
      "Série B",
      "Outros clubes",
    ]);
    expect(tree[0]?.divisions[0]?.shortName).toBe("Série A");
    expect(tree[0]?.divisions[0]?.code).toBe("BRA1");
    expect(tree[0]?.divisions[0]?.clubs[0]?.shortName).toBeDefined();
    expect(tree[0]?.divisions[0]?.clubs[0]?.code).toBe("BOT");
    expect(tree[0]?.divisions[0]?.clubs.map((c) => c.name)).toEqual(["Botafogo", "Flamengo"]);
    expect(tree[0]?.divisions[2]?.clubs.map((c) => c.name)).toEqual(["Free Agent FC"]);
    expect(tree[1]?.divisions.map((d) => d.name)).toEqual(["Premier League"]);
    expect(tree[1]?.divisions[0]?.clubs.map((c) => c.name)).toEqual(["Arsenal", "Chelsea"]);
  });

  it("falls back to fallbackCountryLabel instead of manifest.name when no country is configured", () => {
    const clubs = makeClubs(["North FC", "West Athletic"]);
    const pack = {
      manifest: {
        schemaVersion: 1,
        id: "no-country-pack",
        name: "Brazilian Pack v2",
        type: "country",
        scope: { code: "BRA", countryCode: "BRA" },
        sport: "football",
        license: "MIT",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [],
      athletes: [],
      competitions: [
        {
          id: "league-1",
          name: "League One",
          format: "roundRobin",
          legs: 2,
          tier: 1,
          teamIds: ["north-fc", "west-athletic"],
          tieBreakers: ["points"],
        },
      ],
    } as unknown as DataPack;

    const tree = buildCampaignHierarchy({
      dataPack: pack,
      clubOptions: clubs,
      fallbackCountryLabel: "Mundo Fictício",
      fallbackDivisionLabel: "Divisão 1",
      otherClubsDivisionLabel: "Outros clubes",
    });

    expect(tree).toHaveLength(1);
    expect(tree[0]?.name).toBe("Mundo Fictício");
    expect(tree[0]?.name).not.toBe("Brazilian Pack v2");
  });
});

describe("buildAdaptiveCampaignHierarchy (v0.9 variable-depth wizard)", () => {
  it("supports standalone world tournaments directly at root level", () => {
    const clubs = makeClubs(["Vesperia", "Nordland", "Arcadia", "Solaria"]);
    const pack = {
      manifest: {
        schemaVersion: 2,
        id: "world-wc-2026",
        name: "Copa do Mundo 2026",
        shortName: "Copa 2026",
        type: "world",
        scope: { code: "WC26" },
        standalone: true,
        sport: "football",
        license: "Procedural",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [],
      athletes: [],
      competitions: [
        {
          id: "wc_2026",
          name: "Copa do Mundo 2026",
          format: "group_knockout",
          legs: 1,
          teamIds: ["vesperia", "nordland", "arcadia", "solaria"],
          tieBreakers: ["points"],
        },
      ],
    } as unknown as DataPack;

    const tree = buildAdaptiveCampaignHierarchy({
      dataPack: pack,
      clubOptions: clubs,
      fallbackTerritoryLabel: "Mundo Fictício",
      fallbackDivisionLabel: "Liga Principal",
      otherClubsDivisionLabel: "Outros clubes",
    });

    expect(tree).toHaveLength(1);
    expect(tree[0]?.name).toBe("Copa do Mundo 2026");
    expect(tree[0]?.shortName).toBe("Copa 2026");
    expect(tree[0]?.divisions).toHaveLength(1);
    expect(tree[0]?.divisions[0]?.clubs).toHaveLength(4);
    expect(tree[0]?.children).toEqual([]);
  });

  it("nests country -> region (multi-division A1/A2) -> local and skips empty intermediate levels", () => {
    const clubs = makeClubs(["Clube A", "Clube B", "Clube C", "Clube D", "Campinas FC"]);
    const pack = {
      manifest: {
        schemaVersion: 2,
        id: "resolved-world",
        name: "Brasil + SP + Campinas",
        type: "country",
        scope: { code: "BRA" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [],
      athletes: [],
      territories: [
        { id: "WORLD", kind: "world", name: "Mundo", code: "WORLD" },
        {
          id: "cont_SA",
          parentId: "WORLD",
          kind: "continent",
          name: "América do Sul",
          code: "SA",
        },
        { id: "BRA", parentId: "cont_SA", kind: "country", name: "Brasil", code: "BRA" },
        {
          id: "BR-SP",
          parentId: "BRA",
          kind: "region",
          name: "São Paulo",
          shortName: "SP",
          code: "BR-SP",
        },
        {
          id: "BR-SP-CPS",
          parentId: "BR-SP",
          kind: "local",
          name: "Campinas",
          code: "CPS",
        },
      ],
      competitions: [
        {
          id: "world_clubs",
          name: "World Clubs Cup",
          format: "league_cup_hybrid",
          legs: 1,
          pyramidId: "world:WORLD",
          territoryId: "WORLD",
          teamIds: ["clube-a"],
          tieBreakers: ["points"],
        },
        {
          id: "sa_continental",
          name: "Copa América Sul",
          format: "league_cup_hybrid",
          legs: 1,
          pyramidId: "continental:SA",
          territoryId: "cont_SA",
          teamIds: ["clube-a"],
          tieBreakers: ["points"],
        },
        {
          id: "br_serie_a",
          name: "Série A",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "country:BRA",
          countryId: "BRA",
          teamIds: ["clube-a"],
          tieBreakers: ["points"],
        },
        {
          id: "br_cup",
          name: "Copa do Brasil",
          format: "pure_knockout",
          legs: 1,
          isCup: true,
          pyramidId: "country:BRA",
          countryId: "BRA",
          teamIds: ["clube-a", "clube-b"],
          tieBreakers: ["points"],
        },
        {
          id: "sp_a1",
          name: "Paulistão Série A1",
          format: "state_championship",
          legs: 1,
          tier: 1,
          pyramidId: "region:BR-SP",
          regionId: "BR-SP",
          countryId: "BRA",
          teamIds: ["clube-a", "clube-b"],
          tieBreakers: ["points"],
        },
        {
          id: "sp_a2",
          name: "Paulistão Série A2",
          format: "state_championship",
          legs: 1,
          tier: 2,
          pyramidId: "region:BR-SP",
          regionId: "BR-SP",
          countryId: "BRA",
          teamIds: ["clube-c", "clube-d"],
          tieBreakers: ["points"],
        },
        {
          id: "cps_div1",
          name: "Liga de Campinas",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "local:BR-SP-CPS",
          territoryId: "BR-SP-CPS",
          regionId: "BR-SP",
          countryId: "BRA",
          teamIds: ["campinas-fc"],
          tieBreakers: ["points"],
        },
      ],
    } as unknown as DataPack;

    const tree = buildAdaptiveCampaignHierarchy({
      dataPack: pack,
      clubOptions: clubs,
      fallbackTerritoryLabel: "Mundo",
      fallbackDivisionLabel: "Liga Principal",
      otherClubsDivisionLabel: "Outros clubes",
    });

    // Full pyramid: World → Continent → Country → Region → Local
    expect(tree).toHaveLength(1);
    const world = tree[0]!;
    expect(world.id).toBe("WORLD");
    expect(world.kind).toBe("world");
    expect(world.divisions.map((d) => d.name)).toEqual(["World Clubs Cup"]);
    expect(world.children.map((c) => c.id)).toEqual(["cont_SA"]);

    const sa = world.children[0]!;
    expect(sa.kind).toBe("continent");
    expect(sa.divisions.map((d) => d.name)).toEqual(["Copa América Sul"]);
    expect(sa.children.map((c) => c.id)).toEqual(["BRA"]);

    const brasil = sa.children[0]!;
    expect(brasil.id).toBe("BRA");
    expect(brasil.divisions.map((d) => d.name)).toEqual(["Série A", "Copa do Brasil"]);
    expect(brasil.children).toHaveLength(1);

    const sp = brasil.children[0]!;
    expect(sp.id).toBe("BR-SP");
    expect(sp.divisions.map((d) => d.name)).toEqual(["Paulistão Série A1", "Paulistão Série A2"]);
    expect(sp.children).toHaveLength(1);

    const campinas = sp.children[0]!;
    expect(campinas.id).toBe("BR-SP-CPS");
    expect(campinas.divisions.map((d) => d.name)).toEqual(["Liga de Campinas"]);
    expect(campinas.divisions[0]?.clubs.map((c) => c.name)).toEqual(["Campinas FC"]);
  });

  it("keeps a lone region nested under its country instead of promoting it to the root", () => {
    const clubs = makeClubs(["Boca", "River", "Quilmes"]);
    const pack = {
      manifest: {
        schemaVersion: 2,
        id: "resolved-world",
        name: "Argentina",
        type: "country",
        scope: { code: "ARG" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [],
      athletes: [],
      territories: [
        { id: "ARG", kind: "country", name: "Argentina", code: "ARG" },
        {
          id: "ARG-BA",
          parentId: "ARG",
          kind: "region",
          name: "Buenos Aires",
          shortName: "Buenos Aires",
          code: "ARG-BA",
        },
      ],
      competitions: [
        {
          id: "arg_div_1",
          name: "Argentina First Division",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "country:ARG",
          countryId: "ARG",
          territoryId: "ARG",
          teamIds: ["boca", "river"],
          tieBreakers: ["points"],
        },
        {
          id: "arg_ba_a1",
          name: "Buenos Aires A1",
          format: "state_championship",
          legs: 1,
          tier: 1,
          pyramidId: "region:ARG-BA",
          countryId: "ARG",
          regionId: "ARG-BA",
          territoryId: "ARG-BA",
          teamIds: ["quilmes"],
          tieBreakers: ["points"],
        },
      ],
    } as unknown as DataPack;

    const tree = buildAdaptiveCampaignHierarchy({
      dataPack: pack,
      clubOptions: clubs,
      fallbackTerritoryLabel: "Mundo",
      fallbackDivisionLabel: "Liga Principal",
      otherClubsDivisionLabel: "Outros clubes",
    });

    expect(tree.map((n) => n.id)).toEqual(["ARG"]);
    expect(tree[0]?.divisions.map((d) => d.name)).toEqual(["Argentina First Division"]);
    expect(tree[0]?.children.map((c) => c.id)).toEqual(["ARG-BA"]);
    expect(tree[0]?.children[0]?.name).toBe("Buenos Aires");
    expect(tree[0]?.children[0]?.divisions.map((d) => d.name)).toEqual(["Buenos Aires A1"]);
  });

  it("keeps functional locals nested under their state instead of lifting them to the country", () => {
    const clubs = makeClubs(["Porto Alegre", "Canoas", "Caxias do Sul"]);
    clubs[0]!.id = "bra_rs_porto_alegre";
    clubs[1]!.id = "bra_rs_canoas";
    clubs[2]!.id = "bra_rs_caxias_do_sul";

    const pack = {
      manifest: {
        schemaVersion: 2,
        id: "resolved-world",
        name: "Brasil",
        type: "country",
        scope: { code: "BRA", countryCode: "BRA", territoryId: "BRA" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [],
      athletes: [],
      territories: [
        { id: "BRA", kind: "country", name: "Brasil", code: "BRA" },
        {
          id: "BRA-RIOG",
          parentId: "BRA",
          kind: "region",
          name: "Rio Grande do Sul",
          shortName: "RS",
          code: "RIOG",
        },
        {
          id: "BRA-RIOG-RF1",
          parentId: "BRA-RIOG",
          kind: "local",
          name: "Metropolitana",
          code: "RF1",
        },
        {
          id: "BRA-RIOG-RF3",
          parentId: "BRA-RIOG",
          kind: "local",
          name: "Serra",
          code: "RF3",
        },
      ],
      competitions: [
        {
          id: "bra_a",
          name: "Brasileirão",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "country:BRA",
          countryId: "BRA",
          territoryId: "BRA",
          teamIds: ["bra_rs_porto_alegre"],
          tieBreakers: ["points"],
        },
        {
          id: "bra-riog_a",
          name: "Gauchão Série A",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "region:BRA-RIOG",
          countryId: "BRA",
          regionId: "BRA-RIOG",
          territoryId: "BRA-RIOG",
          teamIds: ["bra_rs_porto_alegre", "bra_rs_caxias_do_sul"],
          tieBreakers: ["points"],
        },
        {
          id: "bra-riog-rf1_div1",
          name: "Liga Metropolitana",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "local:BRA-RIOG-RF1",
          countryId: "BRA",
          regionId: "BRA-RIOG",
          territoryId: "BRA-RIOG-RF1",
          teamIds: ["bra_rs_porto_alegre", "bra_rs_canoas"],
          tieBreakers: ["points"],
        },
        {
          id: "bra-riog-rf3_div1",
          name: "Liga Serra",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "local:BRA-RIOG-RF3",
          countryId: "BRA",
          regionId: "BRA-RIOG",
          territoryId: "BRA-RIOG-RF3",
          teamIds: ["bra_rs_caxias_do_sul"],
          tieBreakers: ["points"],
        },
      ],
    } as unknown as DataPack;

    const tree = buildAdaptiveCampaignHierarchy({
      dataPack: pack,
      clubOptions: clubs,
      fallbackTerritoryLabel: "Mundo",
      fallbackDivisionLabel: "Liga Principal",
      otherClubsDivisionLabel: "Outros clubes",
    });

    expect(tree.map((n) => n.id)).toEqual(["BRA"]);
    const bra = tree[0]!;
    expect(bra.children.map((c) => c.id)).toEqual(["BRA-RIOG"]);
    const rs = bra.children[0]!;
    expect(rs.divisions.map((d) => d.name)).toEqual(["Gauchão Série A"]);
    expect(rs.children.map((c) => c.id)).toEqual(["BRA-RIOG-RF1", "BRA-RIOG-RF3"]);
    expect(rs.children[0]?.divisions.map((d) => d.name)).toEqual(["Liga Metropolitana"]);
    expect(rs.children[1]?.divisions.map((d) => d.name)).toEqual(["Liga Serra"]);
    // RF clubs must not dump into "Outros clubes" on the state node
    expect(rs.divisions.some((d) => d.id === "other-clubs")).toBe(false);
  });

  it("reparents an orphan region root under its country when parent link was missing", () => {
    const clubs = makeClubs(["Lanus"]);
    const pack = {
      manifest: {
        schemaVersion: 2,
        id: "resolved-world",
        name: "Argentina",
        type: "country",
        scope: { code: "ARG" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
      },
      teams: [],
      athletes: [],
      territories: [
        { id: "ARG", kind: "country", name: "Argentina", code: "ARG" },
        // Deliberately missing parentId — should still nest via competition countryId / id prefix
        {
          id: "ARG-BA",
          kind: "region",
          name: "Buenos Aires",
          code: "ARG-BA",
        },
      ],
      competitions: [
        {
          id: "arg_div_1",
          name: "Argentina Div 1",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "country:ARG",
          countryId: "ARG",
          territoryId: "ARG",
          teamIds: ["lanus"],
          tieBreakers: ["points"],
        },
        {
          id: "arg_ba_a1",
          name: "Buenos Aires A1",
          format: "state_championship",
          legs: 1,
          tier: 1,
          pyramidId: "region:ARG-BA",
          countryId: "ARG",
          regionId: "ARG-BA",
          territoryId: "ARG-BA",
          teamIds: ["lanus"],
          tieBreakers: ["points"],
        },
      ],
    } as unknown as DataPack;

    const tree = buildAdaptiveCampaignHierarchy({
      dataPack: pack,
      clubOptions: clubs,
      fallbackTerritoryLabel: "Mundo",
      fallbackDivisionLabel: "Liga Principal",
      otherClubsDivisionLabel: "Outros clubes",
    });

    expect(tree.map((n) => n.id)).toEqual(["ARG"]);
    expect(tree[0]?.children.map((c) => c.id)).toEqual(["ARG-BA"]);
  });
});
