// SPDX-License-Identifier: AGPL-3.0-or-later
import { createRng, participantId, type MatchInput } from "@stadion-engine/kernel";
import { describe, expect, it } from "vitest";
import { createBalancedLineup } from "./calibrate.js";
import { createFootballLevel2Engine } from "./match-engine.js";
import type { FootballMatchSheet } from "./sheet.js";
import { applyTacticsToStrength, computeExpectedGoals, computeTeamStrength } from "./strength.js";
import {
  computeTacticalModifiers,
  FOOTBALL_STRATEGY_PRESETS,
  resolveClubTactics,
  tacticsFromStrategyId,
} from "./tactics.js";

describe("football tactics level 2", () => {
  it("raises attack for attacking mentality vs defensive", () => {
    const base = computeTeamStrength(createBalancedLineup("base"));
    const attacking = applyTacticsToStrength(base, FOOTBALL_STRATEGY_PRESETS.attacking);
    const defensive = applyTacticsToStrength(base, FOOTBALL_STRATEGY_PRESETS.defensive);
    expect(attacking.atk).toBeGreaterThan(defensive.atk);
    expect(defensive.def).toBeGreaterThan(attacking.def);
  });

  it("shifts expected goals when only home tactics change", () => {
    const strength = computeTeamStrength(createBalancedLineup("side"));
    const balanced = computeExpectedGoals(strength, strength);
    const homeBoosted = computeExpectedGoals(
      applyTacticsToStrength(strength, FOOTBALL_STRATEGY_PRESETS.attacking),
      applyTacticsToStrength(strength, FOOTBALL_STRATEGY_PRESETS.defensive),
    );
    expect(homeBoosted.home).toBeGreaterThan(balanced.home);
  });

  it("maps strategy ids to presets", () => {
    expect(tacticsFromStrategyId("attacking")).toEqual(FOOTBALL_STRATEGY_PRESETS.attacking);
    expect(tacticsFromStrategyId("unknown").mentality).toBe(50);
  });

  it("merges any tactic-axis overrides onto the strategy preset", () => {
    const resolved = resolveClubTactics("defensive", {
      mentality: 55,
      width: 90,
      verticalSpread: 80,
    });
    expect(resolved.mentality).toBe(55);
    expect(resolved.pressing).toBe(FOOTBALL_STRATEGY_PRESETS.defensive.pressing);
    expect(resolved.width).toBe(90);
    expect(resolved.verticalSpread).toBe(80);
  });

  it("rewards stretched / wide amplitude with more attack and less defense", () => {
    const compact = computeTacticalModifiers({
      ...FOOTBALL_STRATEGY_PRESETS.balanced,
      width: 20,
      verticalSpread: 20,
    });
    const stretched = computeTacticalModifiers({
      ...FOOTBALL_STRATEGY_PRESETS.balanced,
      width: 90,
      verticalSpread: 90,
    });
    expect(stretched.attackFactor).toBeGreaterThan(compact.attackFactor);
    expect(stretched.defenseFactor).toBeLessThan(compact.defenseFactor);
  });

  it("keeps modifiers bounded", () => {
    const mods = computeTacticalModifiers({
      mentality: 100,
      pressing: 100,
      defensiveLine: 100,
      width: 100,
      verticalSpread: 100,
    });
    expect(mods.attackFactor).toBeLessThanOrEqual(1.3);
    expect(mods.defenseFactor).toBeGreaterThanOrEqual(0.75);
  });

  it("level-2 engine is deterministic", () => {
    const engine = createFootballLevel2Engine();
    const sheet: FootballMatchSheet = {
      home: createBalancedLineup("home"),
      away: createBalancedLineup("away"),
      homeTactics: FOOTBALL_STRATEGY_PRESETS.attacking,
      awayTactics: FOOTBALL_STRATEGY_PRESETS.defensive,
    };
    const input: MatchInput<FootballMatchSheet> = {
      participants: [participantId("home"), participantId("away")],
      sheet,
    };
    expect(engine.simulate(input, createRng(11))).toEqual(engine.simulate(input, createRng(11)));
  });

  it("attacking produces more shot events than defensive vs same opponent", () => {
    const engine = createFootballLevel2Engine();
    const away = createBalancedLineup("away");
    const homeId = participantId("home");
    const awayId = participantId("away");

    const attacking = engine.simulate(
      {
        participants: [homeId, awayId],
        sheet: {
          home: createBalancedLineup("home-a"),
          away,
          homeTactics: FOOTBALL_STRATEGY_PRESETS.attacking,
          awayTactics: FOOTBALL_STRATEGY_PRESETS.balanced,
        },
      },
      createRng(99),
    );
    const defensive = engine.simulate(
      {
        participants: [homeId, awayId],
        sheet: {
          home: createBalancedLineup("home-d"),
          away,
          homeTactics: FOOTBALL_STRATEGY_PRESETS.defensive,
          awayTactics: FOOTBALL_STRATEGY_PRESETS.balanced,
        },
      },
      createRng(99),
    );

    const countShots = (side: typeof homeId, result: typeof attacking) =>
      result.events.filter((event) => event.kind === "shot" && event.participantId === side).length;

    expect(countShots(homeId, attacking)).toBeGreaterThanOrEqual(countShots(homeId, defensive));
  });
});
