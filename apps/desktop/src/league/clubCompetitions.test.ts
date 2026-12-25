// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { CompetitionView, SeasonView } from "../worker/messages";
import { competitionsRelevantToClub } from "./clubCompetitions";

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
    fixtures: [],
    ...partial,
  } as SeasonView;
}

describe("competitionsRelevantToClub", () => {
  it("keeps the club league and cups, and drops competitions the club is not in", () => {
    const listed = competitionsRelevantToClub(
      season({
        managedClubId: "bra_sao_paulo",
        competitions: [
          competition({
            id: "bra_serie_a",
            name: "Série A",
            participantIds: ["bra_sao_paulo", "bra_santos"],
          }),
          competition({
            id: "bra_copa",
            name: "Copa Nacional do Brasil",
            kind: "knockout",
            participantIds: ["bra_sao_paulo"],
          }),
          competition({
            id: "arg_copa",
            name: "Copa Argentina",
            kind: "knockout",
            participantIds: ["arg_clube_sul"],
          }),
        ],
      }),
    );
    expect(listed.map((item) => item.id)).toEqual(["bra_serie_a", "bra_copa"]);
  });

  it("uses the focused club in observer mode", () => {
    const listed = competitionsRelevantToClub(
      season({
        competitions: [
          competition({
            id: "bra_serie_a",
            name: "Série A",
            participantIds: ["bra_sao_paulo"],
          }),
          competition({
            id: "arg_primera",
            name: "Primera",
            participantIds: ["arg_buenos_aires"],
          }),
        ],
      }),
      "arg_buenos_aires",
    );
    expect(listed.map((item) => item.id)).toEqual(["arg_primera"]);
  });
});
