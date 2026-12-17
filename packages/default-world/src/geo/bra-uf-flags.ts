// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FlagSpec } from "../types.js";

/**
 * Geometric approximations of Brazilian UF flags (same approach as national atlas flags).
 * Keyed by official UF code (AC, RS, SP, …).
 */
export const BRA_UF_FLAGS: Readonly<Record<string, FlagSpec>> = {
  // Norte
  AC: { kind: "diag", colors: ["#FFED00", "#FFED00", "#00923E"] },
  AP: { kind: "h3", colors: ["#00923E", "#FFCC29", "#003DA5"] },
  // Amazonas: white–red–white with blue canton/stars → disc + mid stripe
  AM: { kind: "disc", bg: "#FFFFFF", fg: "#002776", stripe: "#CE1126" },
  PA: { kind: "diag", colors: ["#CE1126", "#FFFFFF", "#CE1126"] },
  RO: { kind: "chevron", chevron: "#00923E", top: "#002776", bottom: "#FFDF00" },
  RR: { kind: "diag", colors: ["#002776", "#FFFFFF", "#00923E"] },
  TO: { kind: "diag", colors: ["#002776", "#FFFFFF", "#FF8C00"] },

  // Nordeste
  AL: { kind: "v3", colors: ["#CE1126", "#FFFFFF", "#002776"] },
  // Bahia: many white/red bands + blue canton with white triangle
  BA: {
    kind: "canton",
    stripeA: "#FFFFFF",
    stripeB: "#CE1126",
    canton: "#002776",
    emblem: "#FFFFFF",
  },
  CE: { kind: "diamond", bg: "#009C3B", diamond: "#FFDF00", center: "#FFFFFF" },
  MA: { kind: "h3", colors: ["#CE1126", "#FFFFFF", "#111111"] },
  PB: { kind: "v2", colors: ["#111111", "#CE1126"] },
  PE: { kind: "h2", colors: ["#002776", "#FFFFFF"] },
  // Piauí: many green/yellow bands + blue canton
  PI: {
    kind: "canton",
    stripeA: "#00923E",
    stripeB: "#FFDF00",
    canton: "#002776",
    emblem: "#FFFFFF",
  },
  RN: { kind: "h2", colors: ["#00923E", "#FFFFFF"] },
  // Sergipe: few green/yellow bands + blue (stars canton), not the dense PI look
  SE: { kind: "h3", colors: ["#00923E", "#FFDF00", "#002776"] },

  // Centro-Oeste
  DF: { kind: "cross", bg: "#FFFFFF", fg: "#009C3B", inner: "#FFDF00" },
  // Goiás: yellow-led bands (vs Piauí green-led) + blue canton
  GO: {
    kind: "canton",
    stripeA: "#FFDF00",
    stripeB: "#00923E",
    canton: "#002776",
    emblem: "#FFFFFF",
  },
  MT: { kind: "diamond", bg: "#002776", diamond: "#FFFFFF", center: "#00923E" },
  MS: { kind: "diag", colors: ["#00923E", "#FFFFFF", "#002776"] },

  // Sudeste
  ES: { kind: "h3", colors: ["#002776", "#FFFFFF", "#E8A0BF"] },
  MG: { kind: "chevron", chevron: "#CE1126", top: "#FFFFFF", bottom: "#FFFFFF" },
  RJ: { kind: "diag", colors: ["#87CEEB", "#FFFFFF", "#87CEEB"] },
  SP: {
    kind: "canton",
    stripeA: "#111111",
    stripeB: "#FFFFFF",
    canton: "#CE1126",
    emblem: "#FFFFFF",
  },

  // Sul — RS Farroupilha green / red diagonal / yellow
  PR: { kind: "disc", bg: "#00923E", fg: "#002776", stripe: "#FFFFFF" },
  RS: { kind: "diag", colors: ["#00923E", "#CE1126", "#FFDF00"] },
  SC: { kind: "h3", colors: ["#CE1126", "#FFFFFF", "#CE1126"] },
};

/** Lookup curated regional flag by scope key (`BRA-RS`) or bare UF (`RS`). */
export function curatedBraUfFlag(regionKey: string): FlagSpec | null {
  const upper = regionKey.trim().toUpperCase();
  if (BRA_UF_FLAGS[upper]) return BRA_UF_FLAGS[upper]!;
  const match = /^BRA-([A-Z]{2})\b/.exec(upper);
  if (match?.[1] && BRA_UF_FLAGS[match[1]]) return BRA_UF_FLAGS[match[1]]!;
  return null;
}
