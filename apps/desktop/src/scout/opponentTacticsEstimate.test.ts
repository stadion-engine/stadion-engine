// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { FOOTBALL_STRATEGY_PRESETS } from "@stadion-engine/football";
import { estimateOpponentTactics, hashScoutSeed } from "./opponentTacticsEstimate";

describe("estimateOpponentTactics", () => {
  it("is stable for the same seed key", () => {
    const axes = FOOTBALL_STRATEGY_PRESETS.attacking;
    const a = estimateOpponentTactics(axes, "fix-1|club-a");
    const b = estimateOpponentTactics(axes, "fix-1|club-a");
    expect(a).toEqual(b);
    expect(hashScoutSeed("fix-1|club-a")).toBe(hashScoutSeed("fix-1|club-a"));
  });

  it("changes when the seed key changes", () => {
    const axes = FOOTBALL_STRATEGY_PRESETS.defensive;
    const a = estimateOpponentTactics(axes, "fix-1|club-a");
    const b = estimateOpponentTactics(axes, "fix-2|club-a");
    expect(a.axes.mentality).not.toEqual(b.axes.mentality);
  });

  it("keeps ranges within 0–100 and never exposes the exact truth as a single value", () => {
    const axes = FOOTBALL_STRATEGY_PRESETS.counter;
    const result = estimateOpponentTactics(axes, "fx|opp");
    for (const key of Object.keys(result.axes) as Array<keyof typeof result.axes>) {
      const band = result.axes[key];
      expect(band.low).toBeGreaterThanOrEqual(0);
      expect(band.high).toBeLessThanOrEqual(100);
      expect(band.low).toBeLessThanOrEqual(band.high);
      expect(band.high - band.low).toBeGreaterThanOrEqual(0);
      // Scout UI shows a band, not the raw save value as the only figure.
      expect(band.low === axes[key] && band.high === axes[key]).toBe(false);
    }
    expect(result.approachId in FOOTBALL_STRATEGY_PRESETS).toBe(true);
  });
});
