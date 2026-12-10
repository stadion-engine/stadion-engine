// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { computeIdealTactics, preparationFactor, preparationScore } from "./preparation.js";
import { applyTacticsToStrength, computeTeamStrength } from "./strength.js";
import { createBalancedLineup } from "./calibrate.js";
import { FOOTBALL_STRATEGY_PRESETS } from "./tactics.js";

describe("tactical preparation", () => {
  it("pulls ideal mentality down against an attacking opponent", () => {
    const ideal = computeIdealTactics({
      opponentTactics: FOOTBALL_STRATEGY_PRESETS.attacking,
      isHome: true,
      ownReputation: 50,
      opponentReputation: 50,
    });
    expect(ideal.mentality).toBeLessThan(50);
  });

  it("scores 1 when chosen tactics match the ideal", () => {
    const ideal = computeIdealTactics({
      opponentTactics: FOOTBALL_STRATEGY_PRESETS.defensive,
      isHome: false,
      ownReputation: 55,
      opponentReputation: 48,
    });
    expect(preparationScore(ideal, ideal)).toBe(1);
    expect(preparationFactor(1)).toBeCloseTo(1.08);
  });

  it("scores much lower for opposite setups than a match", () => {
    const ideal = FOOTBALL_STRATEGY_PRESETS.attacking;
    const opposite = {
      mentality: 0,
      pressing: 0,
      defensiveLine: 0,
      width: 0,
      verticalSpread: 0,
    };
    expect(preparationScore(ideal, ideal)).toBe(1);
    expect(preparationScore(opposite, ideal)).toBeLessThan(0.25);
  });

  it("raises both attack and defense when preparation is high", () => {
    const base = computeTeamStrength(createBalancedLineup("prep"));
    const plain = applyTacticsToStrength(base, FOOTBALL_STRATEGY_PRESETS.balanced, 0);
    const prepared = applyTacticsToStrength(base, FOOTBALL_STRATEGY_PRESETS.balanced, 1);
    expect(prepared.atk).toBeGreaterThan(plain.atk);
    expect(prepared.def).toBeGreaterThan(plain.def);
    expect(prepared.atk / plain.atk).toBeCloseTo(1.08);
  });
});
