// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { buildAdaptiveCampaignHierarchy } from "../lobby/campaignHierarchy";
import { lobbyPackFromClubs } from "./lobbyPack";

describe("lobbyPackFromClubs", () => {
  it("keeps clubs under their country and continent instead of a flat world list", () => {
    const pack = lobbyPackFromClubs(
      {
        clubs: [
          {
            id: "bra_sao_paulo",
            name: "São Paulo",
            nationCode: "BRA",
            nationName: "Brasil",
            reputation: 80,
          },
          {
            id: "arg_buenos_aires",
            name: "Buenos Aires",
            nationCode: "ARG",
            nationName: "Argentina",
            reputation: 70,
          },
        ],
        competitions: [
          {
            id: "bra_d1",
            name: "Série A",
            format: "league_round_robin",
            tier: 1,
            teamIds: ["bra_sao_paulo"],
            nationCode: "BRA",
          },
          {
            id: "arg_d1",
            name: "Primera División",
            format: "league_round_robin",
            tier: 1,
            teamIds: ["arg_buenos_aires"],
            nationCode: "ARG",
          },
        ],
      },
      [],
    );

    const [world] = buildAdaptiveCampaignHierarchy({
      dataPack: pack,
      resolvedPacks: {
        ok: true,
        mergedPack: pack,
        sourcePackCount: 1,
        territories: pack.territories ?? [],
        countries: pack.countries ?? [],
        regions: pack.regions ?? [],
        linkBindings: [],
        generatedScopes: [],
        usedFallbacks: [],
        errors: [],
        warnings: [],
        infos: [],
      },
      clubOptions: pack.teams.map((team) => ({
        id: team.id,
        name: team.name,
        crest: { kind: "svg" as const, markup: "" },
      })),
      fallbackTerritoryLabel: "Mundo",
      fallbackDivisionLabel: "Divisão",
      otherClubsDivisionLabel: "Outros",
    });

    expect(world?.name).toBe("Mundo");
    expect(world?.divisions).toEqual([]);
    const southAmerica = world?.children.find((child) => child.name === "América do Sul");
    expect(southAmerica?.kind).toBe("continent");
    const countryNames = southAmerica?.children.map((child) => child.name).sort();
    expect(countryNames).toEqual(["Argentina", "Brasil"]);
    const brazil = southAmerica?.children.find((child) => child.name === "Brasil");
    expect(brazil?.divisions[0]?.name).toBe("Série A");
    expect(brazil?.divisions[0]?.clubs.map((club) => club.name)).toEqual(["São Paulo"]);
  });

  it("keeps catalog state-flag crests on lobby clubs", () => {
    const pack = lobbyPackFromClubs(
      {
        clubs: [
          {
            id: "bra_sao_paulo",
            name: "São Paulo",
            nationCode: "BRA",
            nationName: "Brasil",
            reputation: 80,
            crestSrc: "/flags/regions/BRA/BRA_sao-paulo.webp",
          },
        ],
        competitions: [],
      },
      [],
    );
    expect(pack.graphics).toEqual([
      {
        teamId: "bra_sao_paulo",
        crest: { kind: "image", src: "/flags/regions/BRA/BRA_sao-paulo.webp" },
      },
    ]);
    expect(pack.countries?.find((country) => country.code === "BRA")?.flag).toEqual({
      kind: "image",
      src: "/flags/countries/br.webp",
    });
  });
});
