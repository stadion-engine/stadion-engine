// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SeasonView } from "../worker/messages";
import {
  CUP_DRAW_INTRO_MS,
  CUP_DRAW_TIE_MS,
  clubInvolvedInCupDraw,
  cupDrawRevealMs,
  followedClubId,
  pendingBackgroundCupDraws,
  pendingClubCupDraws,
  pendingCupDraws,
} from "./cupDraw";

function season(partial: Partial<SeasonView>): SeasonView {
  return {
    currentDate: "2026-01-04",
    ...partial,
  } as SeasonView;
}

describe("pendingCupDraws", () => {
  it("keeps draws that are due and still open", () => {
    const pending = pendingCupDraws(
      season({
        drawDays: [
          {
            date: "2026-01-04",
            competitionId: "bra_copa",
            competitionName: "Copa Nacional do Brasil",
            round: 1,
            done: false,
            ties: [],
          },
          {
            date: "2026-01-10",
            competitionId: "bra_copa",
            competitionName: "Copa Nacional do Brasil",
            round: 2,
            done: false,
            ties: [],
          },
        ],
      }),
    );
    expect(pending).toHaveLength(1);
    expect(pending[0]?.round).toBe(1);
  });
});

describe("club cup draws", () => {
  const clubDraw = {
    date: "2026-01-04",
    competitionId: "bra_copa",
    competitionName: "Copa Nacional do Brasil",
    round: 1,
    done: false,
    ties: [],
    pots: [
      {
        index: 1,
        clubs: [{ id: "bra_sao_paulo", name: "São Paulo", regionId: "SP", reputation: 8000 }],
      },
    ],
  };
  const otherDraw = {
    date: "2026-01-04",
    competitionId: "arg_copa",
    competitionName: "Copa Argentina",
    round: 1,
    done: false,
    ties: [],
    pots: [
      {
        index: 1,
        clubs: [{ id: "arg_clube_sul", name: "Clube Sul", regionId: "BA", reputation: 8000 }],
      },
    ],
  };

  it("keeps a draw only when the managed club is in the pots", () => {
    expect(clubInvolvedInCupDraw(clubDraw, "bra_sao_paulo")).toBe(true);
    expect(clubInvolvedInCupDraw(otherDraw, "bra_sao_paulo")).toBe(false);
  });

  it("splits club draws from draws that should finish in the background", () => {
    const current = season({
      managedClubId: "bra_sao_paulo",
      competitions: [],
      drawDays: [clubDraw, otherDraw],
    });
    expect(pendingClubCupDraws(current).map((draw) => draw.competitionId)).toEqual(["bra_copa"]);
    expect(pendingBackgroundCupDraws(current).map((draw) => draw.competitionId)).toEqual([
      "arg_copa",
    ]);
  });

  it("follows the focused club when the campaign has no managed club", () => {
    const current = season({
      competitions: [],
      drawDays: [clubDraw, otherDraw],
    });
    expect(followedClubId(current, "arg_clube_sul")).toBe("arg_clube_sul");
    expect(pendingClubCupDraws(current, "arg_clube_sul").map((draw) => draw.competitionId)).toEqual(
      ["arg_copa"],
    );
    expect(
      pendingBackgroundCupDraws(current, "arg_clube_sul").map((draw) => draw.competitionId),
    ).toEqual(["bra_copa"]);
  });
});

describe("cupDrawRevealMs", () => {
  it("adds the intro beat to each pairing", () => {
    expect(cupDrawRevealMs(4, false)).toBe(CUP_DRAW_INTRO_MS + 4 * CUP_DRAW_TIE_MS);
    expect(cupDrawRevealMs(4, true)).toBe(0);
  });
});
