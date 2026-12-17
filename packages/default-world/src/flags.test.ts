// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { BRA_UF_FLAGS } from "./geo/bra-uf-flags.js";
import { colorsFromFlag, regionFlagSpec, renderFlagSvg } from "./flags.js";
import type { FlagSpec } from "./types.js";

const BRAZIL: FlagSpec = {
  kind: "diamond",
  bg: "#009C3B",
  diamond: "#FFDF00",
  center: "#002776",
};

describe("regionFlagSpec", () => {
  it("uses curated Farroupilha-like colors for Rio Grande do Sul", () => {
    const spec = regionFlagSpec(BRAZIL, "BRA-RS");
    expect(spec).toEqual(BRA_UF_FLAGS.RS);
    expect(spec).toEqual({ kind: "diag", colors: ["#00923E", "#CE1126", "#FFDF00"] });
    const asset = renderFlagSvg(spec);
    expect(asset.kind).toBe("svg");
    if (asset.kind !== "svg") throw new Error("expected svg crest asset");
    expect(asset.markup).toContain("#00923E");
    expect(asset.markup).toContain("#CE1126");
    expect(asset.markup).toContain("#FFDF00");
  });

  it("covers all 27 Brazilian UFs with unique curated specs", () => {
    expect(Object.keys(BRA_UF_FLAGS)).toHaveLength(27);
    const specs = Object.values(BRA_UF_FLAGS).map((s) => JSON.stringify(s));
    expect(new Set(specs).size).toBe(27);
    expect(BRA_UF_FLAGS.AM).not.toEqual(BRA_UF_FLAGS.BA);
    expect(BRA_UF_FLAGS.PI).not.toEqual(BRA_UF_FLAGS.SE);
    expect(BRA_UF_FLAGS.PI).not.toEqual(BRA_UF_FLAGS.GO);
  });

  it("falls back to parent-derived procedural flags for non-curated regions", () => {
    const a = regionFlagSpec(BRAZIL, "ARG-BUE");
    const b = regionFlagSpec(BRAZIL, "ARG-CBA");
    expect(a).toEqual(regionFlagSpec(BRAZIL, "ARG-BUE"));
    expect(a).not.toEqual(b);
    expect(colorsFromFlag(a).length).toBeGreaterThanOrEqual(2);
  });
});
