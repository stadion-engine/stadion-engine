// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FootballPosition } from "./attributes.js";

export const FOOTBALL_FORMATION_IDS = ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2"] as const;
export type FootballFormationId = (typeof FOOTBALL_FORMATION_IDS)[number];

export interface FormationSlotPoint {
  readonly x: number;
  readonly y: number;
}

export interface FootballFormation {
  id: FootballFormationId;
  /** Slot positions in XI order (length 11). */
  shape: readonly FootballPosition[];
  /** Home pitch metres for each slot (attacking +x). */
  slots: readonly FormationSlotPoint[];
}

/** Classic shapes used by auto XI, tactics board, and pitch placement. */
export const FOOTBALL_FORMATIONS = {
  "4-3-3": {
    id: "4-3-3",
    shape: ["gk", "df", "df", "df", "df", "mf", "mf", "mf", "fw", "fw", "fw"],
    slots: [
      { x: 8, y: 34 },
      { x: 22, y: 10 },
      { x: 24, y: 26 },
      { x: 24, y: 42 },
      { x: 22, y: 58 },
      { x: 42, y: 18 },
      { x: 40, y: 34 },
      { x: 42, y: 50 },
      { x: 62, y: 14 },
      { x: 68, y: 34 },
      { x: 62, y: 54 },
    ],
  },
  "4-4-2": {
    id: "4-4-2",
    shape: ["gk", "df", "df", "df", "df", "mf", "mf", "mf", "mf", "fw", "fw"],
    slots: [
      { x: 8, y: 34 },
      { x: 22, y: 10 },
      { x: 24, y: 26 },
      { x: 24, y: 42 },
      { x: 22, y: 58 },
      { x: 42, y: 10 },
      { x: 40, y: 26 },
      { x: 40, y: 42 },
      { x: 42, y: 58 },
      { x: 64, y: 26 },
      { x: 64, y: 42 },
    ],
  },
  "4-2-3-1": {
    id: "4-2-3-1",
    shape: ["gk", "df", "df", "df", "df", "mf", "mf", "mf", "mf", "mf", "fw"],
    slots: [
      { x: 8, y: 34 },
      { x: 22, y: 10 },
      { x: 24, y: 26 },
      { x: 24, y: 42 },
      { x: 22, y: 58 },
      { x: 36, y: 26 },
      { x: 36, y: 42 },
      { x: 52, y: 12 },
      { x: 54, y: 34 },
      { x: 52, y: 56 },
      { x: 70, y: 34 },
    ],
  },
  "3-5-2": {
    id: "3-5-2",
    shape: ["gk", "df", "df", "df", "mf", "mf", "mf", "mf", "mf", "fw", "fw"],
    slots: [
      { x: 8, y: 34 },
      { x: 24, y: 18 },
      { x: 22, y: 34 },
      { x: 24, y: 50 },
      { x: 40, y: 8 },
      { x: 38, y: 24 },
      { x: 36, y: 34 },
      { x: 38, y: 44 },
      { x: 40, y: 60 },
      { x: 64, y: 26 },
      { x: 64, y: 42 },
    ],
  },
} as const satisfies Record<FootballFormationId, FootballFormation>;

export const DEFAULT_FOOTBALL_FORMATION_ID: FootballFormationId = "4-3-3";

export function isFootballFormationId(value: string): value is FootballFormationId {
  return (FOOTBALL_FORMATION_IDS as readonly string[]).includes(value);
}

export function getFootballFormation(id: string | undefined): FootballFormation {
  if (id && isFootballFormationId(id)) return FOOTBALL_FORMATIONS[id];
  return FOOTBALL_FORMATIONS[DEFAULT_FOOTBALL_FORMATION_ID];
}

function positionCounts(positions: readonly FootballPosition[]): string {
  let gk = 0;
  let df = 0;
  let mf = 0;
  let fw = 0;
  for (const position of positions) {
    if (position === "gk") gk += 1;
    else if (position === "df") df += 1;
    else if (position === "mf") mf += 1;
    else fw += 1;
  }
  return `${gk}-${df}-${mf}-${fw}`;
}

const COUNT_TO_FORMATION: Record<string, FootballFormationId> = {
  "1-4-3-3": "4-3-3",
  "1-4-4-2": "4-4-2",
  "1-4-5-1": "4-2-3-1",
  "1-3-5-2": "3-5-2",
};

/** Infer formation from XI slot positions (falls back to 4-3-3). */
export function inferFormationId(
  slots: readonly { position: FootballPosition }[],
): FootballFormationId {
  if (slots.length !== 11) return DEFAULT_FOOTBALL_FORMATION_ID;
  const key = positionCounts(slots.map((slot) => slot.position));
  return COUNT_TO_FORMATION[key] ?? DEFAULT_FOOTBALL_FORMATION_ID;
}

export interface RemapLineupSlot {
  athleteId: string;
  position: FootballPosition;
}

/**
 * Keep the same players (and vacancies), reassign positions to match the formation shape.
 * Prefers keeping players in their previous sector when possible.
 */
export function remapLineupToFormation(
  lineup: readonly RemapLineupSlot[],
  formationId: FootballFormationId,
): RemapLineupSlot[] {
  const formation = getFootballFormation(formationId);
  if (lineup.length !== 11) {
    return formation.shape.map((position, index) => ({
      athleteId: lineup[index]?.athleteId ?? "",
      position,
    }));
  }

  const filled = lineup.filter((slot) => Boolean(slot.athleteId));
  const pools: Record<FootballPosition, RemapLineupSlot[]> = {
    gk: [],
    df: [],
    mf: [],
    fw: [],
  };
  for (const slot of filled) {
    pools[slot.position].push(slot);
  }

  const used = new Set<string>();
  const next: RemapLineupSlot[] = [];

  for (const position of formation.shape) {
    if (next.length >= filled.length) break;
    const fromPool = pools[position].find((slot) => !used.has(slot.athleteId));
    if (fromPool) {
      used.add(fromPool.athleteId);
      next.push({ athleteId: fromPool.athleteId, position });
      continue;
    }
    const fallback = filled.find((slot) => !used.has(slot.athleteId));
    if (!fallback) break;
    used.add(fallback.athleteId);
    next.push({ athleteId: fallback.athleteId, position });
  }

  while (next.length < 11) {
    next.push({
      athleteId: "",
      position: formation.shape[next.length] ?? "mf",
    });
  }

  return next;
}
