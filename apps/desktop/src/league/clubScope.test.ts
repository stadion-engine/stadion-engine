// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { ClubView, CompetitionView, SeasonView } from "../worker/messages";
import { clubHomeScope, clubsForDivision, divisionsForCountry } from "./clubScope";

function club(id: string, name: string, nationId: string): ClubView {
  return { id, name, nationId } as ClubView;
}

function competition(
  partial: Partial<CompetitionView> & Pick<CompetitionView, "id" | "name">,
): CompetitionView {
  return {
    kind: "roundRobin",
    reputation: 5000,
    participantIds: [],
    ...partial,
  };
}

function season(partial: Partial<SeasonView>): SeasonView {
  return {
    competitions: [],
    clubs: [],
    standingsByCompetitionId: {},
    ...partial,
  } as SeasonView;
}

describe("club scope", () => {
  const current = season({
    clubs: [
      club("bra_sao_paulo", "São Paulo", "BRA"),
      club("bra_santos", "Santos", "BRA"),
      club("arg_clube_sul", "Clube Sul", "ARG"),
    ],
    competitions: [
      competition({
        id: "bra_serie_a",
        name: "Série A",
        tier: 1,
        nationCode: "BRA",
        pyramidId: "country:BRA",
        participantIds: ["bra_sao_paulo"],
      }),
      competition({
        id: "bra_serie_b",
        name: "Série B",
        tier: 2,
        nationCode: "BRA",
        pyramidId: "country:BRA",
        participantIds: ["bra_santos"],
      }),
      competition({
        id: "bra_paulista",
        name: "Campeonato Regional",
        tier: 1,
        nationCode: "BRA",
        pyramidId: "region:BRA-SP",
        participantIds: ["bra_sao_paulo", "bra_santos"],
      }),
      competition({
        id: "arg_primera",
        name: "Primera",
        tier: 1,
        nationCode: "ARG",
        pyramidId: "country:ARG",
        participantIds: ["arg_clube_sul"],
      }),
      competition({
        id: "bra_copa",
        name: "Copa Nacional do Brasil",
        kind: "knockout",
        nationCode: "BRA",
        pyramidId: "country:BRA",
        participantIds: ["bra_sao_paulo", "bra_santos"],
      }),
    ],
  });

  it("lists national divisions before regional leagues and skips cups", () => {
    expect(divisionsForCountry(current, "BRA").map((division) => division.id)).toEqual([
      "bra_serie_a",
      "bra_serie_b",
      "bra_paulista",
    ]);
  });

  it("returns only the clubs of the selected division", () => {
    expect(clubsForDivision(current, "bra_serie_a").map((item) => item.id)).toEqual([
      "bra_sao_paulo",
    ]);
    expect(clubsForDivision(current, "arg_primera").map((item) => item.id)).toEqual([
      "arg_clube_sul",
    ]);
  });

  it("opens the club on its national division", () => {
    expect(clubHomeScope(current, "bra_sao_paulo")).toEqual({
      countryCode: "BRA",
      divisionId: "bra_serie_a",
    });
  });
});
