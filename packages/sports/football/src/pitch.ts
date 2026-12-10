// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FootballPosition } from "./attributes.js";
import { getFootballFormation, inferFormationId, type FootballFormationId } from "./formations.js";
import type { FootballLineupPlayer } from "./sheet.js";
import { normalizeTactics, type FootballTactics } from "./tactics.js";

/** Pitch coordinates in metres (length × width). Home attacks toward +x. */
export const PITCH_LENGTH = 105;
export const PITCH_WIDTH = 68;

export interface PitchPoint {
  x: number;
  y: number;
}

function mirrorPoint(point: PitchPoint): PitchPoint {
  return { x: PITCH_LENGTH - point.x, y: PITCH_WIDTH - point.y };
}

export interface PitchPlayer {
  athleteId: string;
  position: FootballPosition;
  side: "home" | "away";
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function axisOffset(value: number): number {
  return (value - 50) / 50;
}

/** Typical widest base slot distance from the touchline centre (e.g. FB at y=10). */
const REF_MAX_LATERAL = 24;
const SIDELINE_MARGIN = 2.5;

/**
 * Vertical stretch pivot follows the tactical approach: higher for attacking,
 * deeper for defensive/counter so amplitude expands around that block.
 */
export function verticalAmplitudePivot(tactics: FootballTactics): number {
  const t = normalizeTactics(tactics);
  const mentality = axisOffset(t.mentality);
  const pressing = axisOffset(t.pressing);
  const line = axisOffset(t.defensiveLine);
  return clamp(40 + mentality * 12 + line * 10 + pressing * 4, 26, 58);
}

/**
 * Horizontal factor: 50 = formation width; 100 ≈ widest players near the touchline;
 * 0 = compressed toward the centre.
 */
function horizontalAmplitudeFactor(widthAxis: number): number {
  const w = clamp(widthAxis, 0, 100) / 100;
  const factorAt100 = (PITCH_WIDTH / 2 - SIDELINE_MARGIN) / REF_MAX_LATERAL;
  if (w <= 0.5) {
    return 0.38 + (1 - 0.38) * (w / 0.5);
  }
  return 1 + (factorAt100 - 1) * ((w - 0.5) / 0.5);
}

/**
 * Shifts a formation slot by tactical axes for the tactics board / kickoff shape.
 * Mentality + line push depth; width = horizontal amplitude; verticalSpread = depth stretch
 * around an approach-dependent pivot.
 */
export function shapeFormationSlotForTactics(
  point: PitchPoint,
  position: FootballPosition,
  tactics: FootballTactics | undefined,
): PitchPoint {
  if (!tactics) return { x: point.x, y: point.y };
  const t = normalizeTactics(tactics);
  const mentality = axisOffset(t.mentality);
  const pressing = axisOffset(t.pressing);
  const line = axisOffset(t.defensiveLine);
  const vertical = axisOffset(t.verticalSpread);
  const centerY = PITCH_WIDTH / 2;
  const blockCenterX = verticalAmplitudePivot(t);

  if (position === "gk") {
    return {
      x: clamp(point.x + line * 2.2, 5, 14),
      y: point.y,
    };
  }

  // Strong depth response so attacking presets park forwards near the final third.
  const lineWeight = position === "df" ? 1 : position === "mf" ? 0.6 : 0.25;
  const mentWeight = position === "fw" ? 1.4 : position === "mf" ? 0.75 : 0.3;
  const pressWeight = position === "mf" ? 1 : position === "fw" ? 0.7 : 0.4;
  const mentScale = position === "fw" ? 34 : position === "mf" ? 12 : 7;
  const maxX = position === "fw" ? PITCH_LENGTH - 4 : PITCH_LENGTH - 12;

  const pushedX =
    point.x +
    line * 10 * lineWeight +
    mentality * mentScale * mentWeight +
    pressing * 5 * pressWeight;
  // verticalSpread scales distance from the approach pivot (compact ↔ stretched).
  const depthScale = 1 + vertical * 0.62;
  const x = clamp(blockCenterX + (pushedX - blockCenterX) * depthScale, 8, maxX);

  const lateral = point.y - centerY;
  const y = clamp(
    centerY + lateral * horizontalAmplitudeFactor(t.width),
    SIDELINE_MARGIN,
    PITCH_WIDTH - SIDELINE_MARGIN,
  );
  return { x, y };
}

const DEFAULT_SLOT_SEPARATION_M = 9;

/**
 * Pushes overlapping pitch points apart while keeping the GK nearly fixed.
 */
export function separatePitchPoints(
  points: readonly PitchPoint[],
  positions: readonly FootballPosition[],
  minDistance = DEFAULT_SLOT_SEPARATION_M,
): PitchPoint[] {
  const next = points.map((point) => ({ x: point.x, y: point.y }));
  const count = Math.min(next.length, positions.length);

  for (let iter = 0; iter < 16; iter += 1) {
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const a = next[i]!;
        const b = next[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.05) {
          dx = 0.05;
          dy = (j - i) * 0.4 || 0.4;
          dist = Math.hypot(dx, dy);
        }
        if (dist >= minDistance) continue;

        const push = (minDistance - dist) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        const aIsGk = positions[i] === "gk";
        const bIsGk = positions[j] === "gk";
        const aPush = aIsGk ? 0 : bIsGk ? push * 2 : push;
        const bPush = bIsGk ? 0 : aIsGk ? push * 2 : push;
        a.x -= ux * aPush;
        a.y -= uy * aPush;
        b.x += ux * bPush;
        b.y += uy * bPush;
      }
    }

    for (let i = 0; i < count; i += 1) {
      const point = next[i]!;
      if (positions[i] === "gk") {
        point.x = clamp(point.x, 5, 14);
        point.y = clamp(point.y, 20, PITCH_WIDTH - 20);
      } else {
        const maxX = positions[i] === "fw" ? PITCH_LENGTH - 4 : PITCH_LENGTH - 10;
        point.x = clamp(point.x, 8, maxX);
        point.y = clamp(point.y, 3, PITCH_WIDTH - 3);
      }
    }
  }

  return next;
}

/**
 * Shape every formation slot by tactics, then separate overlaps for readable boards.
 */
export function shapeFormationSlotsForTactics(
  slots: readonly PitchPoint[],
  positions: readonly FootballPosition[],
  tactics: FootballTactics | undefined,
  minDistance = DEFAULT_SLOT_SEPARATION_M,
): PitchPoint[] {
  const shaped = slots.map((slot, index) =>
    shapeFormationSlotForTactics(slot, positions[index] ?? "mf", tactics),
  );
  return separatePitchPoints(shaped, positions, minDistance);
}

/**
 * Places starters on the formation grid for Level-3 visualisation / tactics board.
 * When formationId is omitted, infers from lineup position counts.
 * Optional tactics reshape depth and width for the chosen approach.
 */
export function placeLineupOnPitch(
  lineup: readonly FootballLineupPlayer[],
  side: "home" | "away",
  formationId?: FootballFormationId,
  tactics?: FootballTactics,
): PitchPlayer[] {
  const formation = getFootballFormation(formationId ?? inferFormationId(lineup));
  const positions = lineup.map(
    (starter, index) => starter.position || formation.shape[index] || "mf",
  );
  const shaped = shapeFormationSlotsForTactics(formation.slots, positions, tactics);

  return lineup.map((starter, index) => {
    const shapedPoint = shaped[index] ?? { x: 40, y: 34 };
    const point = side === "home" ? shapedPoint : mirrorPoint(shapedPoint);
    return {
      athleteId: starter.athleteId,
      position: starter.position,
      side,
      x: point.x,
      y: point.y,
    };
  });
}

/**
 * Coarse per-frame shape: keep formation structure, drift toward the ball,
 * push the side in possession slightly up the pitch.
 */
export function shapePlayersForBall(
  base: readonly PitchPlayer[],
  ballX: number,
  ballY: number,
  possession: "home" | "away",
): PitchPlayer[] {
  return base.map((player) => {
    const follow =
      player.position === "gk"
        ? 0.06
        : player.position === "df"
          ? 0.22
          : player.position === "mf"
            ? 0.38
            : 0.55;
    const sideSign = player.side === "home" ? 1 : -1;
    const attackBias = player.side === possession ? 0.12 : -0.07;

    let x = player.x + (ballX - player.x) * follow * 0.4 + attackBias * sideSign * 10;
    let y = player.y + (ballY - player.y) * follow * 0.5;

    if (player.position === "gk") {
      x = player.side === "home" ? clamp(x, 4, 16) : clamp(x, PITCH_LENGTH - 16, PITCH_LENGTH - 4);
      y = clamp(y, 20, PITCH_WIDTH - 20);
    } else {
      x = clamp(x, 3, PITCH_LENGTH - 3);
      y = clamp(y, 3, PITCH_WIDTH - 3);
    }

    return { ...player, x, y };
  });
}
