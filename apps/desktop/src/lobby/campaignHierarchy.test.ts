// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import { describe, expect, it } from "vitest";
import type { LobbyClubOption } from "./clubOptions";
import { buildCampaignHierarchy } from "./campaignHierarchy";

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
