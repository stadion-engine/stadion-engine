// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  countKnockoutTies,
  cupLegMark,
  cupPhaseId,
  cupPhaseTeamsRemaining,
  teamsRemainingAtRound,
  withCupLegLabel,
} from "./cupPhaseLabel";
import type { FixtureView } from "../worker/messages";

function fix(homeId: string, awayId: string, round = 1, leg?: 1 | 2): FixtureView {
  return {
    id: `${homeId}-${awayId}`,
    competitionId: "cup",
    competitionName: "Cup",
    round,
    homeId,
    awayId,
    homeName: homeId,
    awayName: awayId,
    homeScore: null,
    awayScore: null,
    ...(leg ? { leg } : {}),
  };
}

describe("cupPhaseLabel", () => {
  it("counts unique ties across two legs", () => {
    expect(countKnockoutTies([fix("a", "b"), fix("b", "a"), fix("c", "d"), fix("d", "c")])).toBe(2);
  });

  it("maps tie counts to named phases", () => {
    expect(cupPhaseId(cupPhaseTeamsRemaining(1))).toBe("final");
    expect(cupPhaseId(cupPhaseTeamsRemaining(2))).toBe("semi");
    expect(cupPhaseId(cupPhaseTeamsRemaining(4))).toBe("quarter");
    expect(cupPhaseId(cupPhaseTeamsRemaining(8))).toBe("r16");
  });

  it("names a round from the field size, not from how many ties are on screen", () => {
    expect(teamsRemainingAtRound(128, 1)).toBe(128);
    expect(cupPhaseId(teamsRemainingAtRound(128, 1))).toBe("r128");
    expect(cupPhaseId(teamsRemainingAtRound(128, 2))).toBe("r64");
    expect(cupPhaseId(teamsRemainingAtRound(128, 3))).toBe("r32");
    expect(cupPhaseId(teamsRemainingAtRound(128, 7))).toBe("final");
    expect(cupPhaseId(teamsRemainingAtRound(8, 1))).toBe("quarter");
  });

  it("marks a round title as first leg, return, or mixed", () => {
    expect(cupLegMark([fix("a", "b", 1, 1), fix("c", "d", 1, 1)])).toBe(1);
    expect(cupLegMark([fix("b", "a", 1, 2), fix("d", "c", 1, 2)])).toBe(2);
    expect(cupLegMark([fix("a", "b", 1, 1), fix("d", "c", 1, 2)])).toBe("mixed");
    expect(cupLegMark([fix("a", "b")])).toBeNull();
    expect(withCupLegLabel("16 avos de final", [fix("a", "b", 1, 1)], (key) => key)).toBe(
      "16 avos de final · desktop.fixtureGrid.cupLeg.first",
    );
  });
});
