// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SeasonView } from "../worker/messages";
import { clubDivisionById } from "./clubDivision";

describe("clubDivisionById", () => {
  it("maps cup clubs from league participant lists", () => {
    const season = {
      competitions: [
        {
          id: "bra_serie_a",
          name: "Série A",
          kind: "roundRobin",
          tier: 1,
          reputation: 5000,
          participantIds: ["bra_sao_paulo"],
        },
        {
          id: "bra_serie_b",
          name: "Série B",
          kind: "roundRobin",
          tier: 2,
          reputation: 4000,
          participantIds: ["bra_santos"],
        },
        {
          id: "bra_copa",
          name: "Copa Nacional do Brasil",
          kind: "knockout",
          tier: 1,
          reputation: 5000,
          participantIds: ["bra_sao_paulo", "bra_santos"],
        },
      ],
      standingsByCompetitionId: {},
    } as unknown as SeasonView;

    expect(clubDivisionById(season)).toEqual({
      bra_sao_paulo: 1,
      bra_santos: 2,
    });
  });
});
