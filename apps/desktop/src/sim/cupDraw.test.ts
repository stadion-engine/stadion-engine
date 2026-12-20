// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { SeasonView } from "../worker/messages";
import { CUP_DRAW_INTRO_MS, CUP_DRAW_TIE_MS, cupDrawRevealMs, pendingCupDraws } from "./cupDraw";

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
            competitionName: "Taça Brasil",
            round: 1,
            done: false,
            ties: [],
          },
          {
            date: "2026-01-10",
            competitionId: "bra_copa",
            competitionName: "Taça Brasil",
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

describe("cupDrawRevealMs", () => {
  it("adds the intro beat to each pairing", () => {
    expect(cupDrawRevealMs(4, false)).toBe(CUP_DRAW_INTRO_MS + 4 * CUP_DRAW_TIE_MS);
    expect(cupDrawRevealMs(4, true)).toBe(0);
  });
});
