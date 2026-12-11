// SPDX-License-Identifier: AGPL-3.0-or-later
import { athleteId } from "@stadion-engine/kernel";
import { describe, expect, it } from "vitest";
import { FOOTBALL_FORMATIONS, inferFormationId, remapLineupToFormation } from "./formations.js";
import {
  placeLineupOnPitch,
  shapeFormationSlotForTactics,
  shapeFormationSlotsForTactics,
  verticalAmplitudePivot,
} from "./pitch.js";
import type { FootballLineupPlayer } from "./sheet.js";
import { FOOTBALL_STRATEGY_PRESETS } from "./tactics.js";

function fakeLineup(shape: readonly string[]): FootballLineupPlayer[] {
  return shape.map((position, index) => ({
    athleteId: athleteId(`p${index}`),
    position: position as FootballLineupPlayer["position"],
    attributes: {
      finishing: 10,
      shooting: 10,
      passing: 10,
      tackling: 10,
      positioning: 10,
      pace: 10,
      stamina: 10,
    },
    form: 1,
  }));
}

describe("football formations", () => {
  it("infers formation from position counts", () => {
    expect(
      inferFormationId(FOOTBALL_FORMATIONS["4-4-2"].shape.map((position) => ({ position }))),
    ).toBe("4-4-2");
    expect(
      inferFormationId(FOOTBALL_FORMATIONS["4-2-3-1"].shape.map((position) => ({ position }))),
    ).toBe("4-2-3-1");
    expect(
      inferFormationId(FOOTBALL_FORMATIONS["3-5-2"].shape.map((position) => ({ position }))),
    ).toBe("3-5-2");
  });

  it("remaps players into a new shape while keeping the same XI", () => {
    const lineup = FOOTBALL_FORMATIONS["4-3-3"].shape.map((position, index) => ({
      athleteId: `a${index}`,
      position,
    }));
    const remapped = remapLineupToFormation(lineup, "4-4-2");
    expect(remapped).toHaveLength(11);
    expect(new Set(remapped.map((slot) => slot.athleteId)).size).toBe(11);
    expect(remapped.map((slot) => slot.position)).toEqual([...FOOTBALL_FORMATIONS["4-4-2"].shape]);
  });

  it("places lineup slots on the formation grid", () => {
    const placed = placeLineupOnPitch(
      fakeLineup(FOOTBALL_FORMATIONS["3-5-2"].shape),
      "home",
      "3-5-2",
    );
    expect(placed).toHaveLength(11);
    expect(placed[0]?.x).toBe(FOOTBALL_FORMATIONS["3-5-2"].slots[0]?.x);
    expect(placed[0]?.y).toBe(FOOTBALL_FORMATIONS["3-5-2"].slots[0]?.y);
  });

  it("pushes the shape higher and wider for attacking tactics", () => {
    const base = FOOTBALL_FORMATIONS["4-3-3"].slots[9]!; // centre forward
    const attacking = shapeFormationSlotForTactics(base, "fw", FOOTBALL_STRATEGY_PRESETS.attacking);
    const defensive = shapeFormationSlotForTactics(base, "fw", FOOTBALL_STRATEGY_PRESETS.defensive);
    expect(attacking.x).toBeGreaterThan(defensive.x);
    expect(attacking.x).toBeGreaterThan(88);

    const wideBase = FOOTBALL_FORMATIONS["4-3-3"].slots[1]!; // left back
    const wide = shapeFormationSlotForTactics(wideBase, "df", FOOTBALL_STRATEGY_PRESETS.attacking);
    const narrow = shapeFormationSlotForTactics(
      wideBase,
      "df",
      FOOTBALL_STRATEGY_PRESETS.defensive,
    );
    expect(Math.abs(wide.y - 34)).toBeGreaterThan(Math.abs(narrow.y - 34) + 1);
  });

  it("keeps shaped slots separated after tactical push", () => {
    const formation = FOOTBALL_FORMATIONS["4-3-3"];
    const slots = shapeFormationSlotsForTactics(
      formation.slots,
      formation.shape,
      FOOTBALL_STRATEGY_PRESETS.attacking,
      9,
    );
    expect(slots).toHaveLength(11);
    for (let i = 0; i < slots.length; i += 1) {
      for (let j = i + 1; j < slots.length; j += 1) {
        const a = slots[i]!;
        const b = slots[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(8.5);
      }
    }
  });

  it("stretches depth and width with amplitude axes", () => {
    const formation = FOOTBALL_FORMATIONS["4-3-3"];
    const base = {
      ...FOOTBALL_STRATEGY_PRESETS.balanced,
      width: 50,
      verticalSpread: 50,
    };
    const tall = shapeFormationSlotsForTactics(formation.slots, formation.shape, {
      ...base,
      verticalSpread: 100,
    });
    const flat = shapeFormationSlotsForTactics(formation.slots, formation.shape, {
      ...base,
      verticalSpread: 0,
    });
    const dfTall = tall[2]!;
    const fwTall = tall[9]!;
    const dfFlat = flat[2]!;
    const fwFlat = flat[9]!;
    expect(Math.abs(fwTall.x - dfTall.x)).toBeGreaterThan(Math.abs(fwFlat.x - dfFlat.x));

    const wide = shapeFormationSlotForTactics(formation.slots[1]!, "df", {
      ...base,
      width: 100,
    });
    const narrow = shapeFormationSlotForTactics(formation.slots[1]!, "df", {
      ...base,
      width: 0,
    });
    expect(Math.abs(wide.y - 34)).toBeGreaterThan(Math.abs(narrow.y - 34));
    // Max horizontal amplitude parks the widest players almost on the touchline.
    expect(wide.y).toBeLessThanOrEqual(3);
    expect(wide.y).toBeGreaterThanOrEqual(2);
  });

  it("moves the vertical amplitude pivot with the tactical approach", () => {
    expect(verticalAmplitudePivot(FOOTBALL_STRATEGY_PRESETS.attacking)).toBeGreaterThan(
      verticalAmplitudePivot(FOOTBALL_STRATEGY_PRESETS.defensive),
    );
    expect(verticalAmplitudePivot(FOOTBALL_STRATEGY_PRESETS.attacking)).toBeGreaterThan(
      verticalAmplitudePivot(FOOTBALL_STRATEGY_PRESETS.counter),
    );
  });
});
