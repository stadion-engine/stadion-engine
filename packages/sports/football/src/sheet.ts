// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AthleteId } from "@stadion-engine/kernel";
import type { FootballAttributes, FootballPosition } from "./attributes.js";
import type { FootballTactics } from "./tactics.js";

/** One starter in a football line-up. */
export interface FootballLineupPlayer {
  athleteId: AthleteId;
  position: FootballPosition;
  attributes: FootballAttributes;
  /** Form multiplier; defaults to 1 when omitted. */
  form?: number;
  /** Fatigue 0–100; high fatigue softens contribution. */
  fatigue?: number;
  /** Hidden consistency 0–100. */
  consistency?: number;
  /** Hidden big-game temperament 0–100. */
  bigGame?: number;
}

/**
 * Sport-pack match sheet: home is participants[0], away is participants[1].
 * Level 1/2 expect 11 starters per side. Tactics are optional (default balanced).
 */
export interface FootballMatchSheet {
  home: readonly FootballLineupPlayer[];
  away: readonly FootballLineupPlayer[];
  homeTactics?: FootballTactics;
  awayTactics?: FootballTactics;
  /** Big-occasion intensity 0–1 (derbies / top-table clashes). */
  occasion?: number;
  /**
   * Implicit preparation quality 0–1 (proximity to hidden ideal setup).
   * Applied as a positive strength multiplier; not shown in UI.
   */
  homePreparation?: number;
  awayPreparation?: number;
}
