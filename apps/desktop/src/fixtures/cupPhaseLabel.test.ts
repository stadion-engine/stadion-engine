// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { countKnockoutTies, cupPhaseId, cupPhaseTeamsRemaining } from "./cupPhaseLabel";
import type { FixtureView } from "../worker/messages";

function fix(homeId: string, awayId: string, round = 1): FixtureView {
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
});
