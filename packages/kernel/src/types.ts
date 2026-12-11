// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AthleteId, CompetitionId, FixtureId, ParticipantId } from "./ids.js";

/** Generic crest/logo asset (sport-agnostic). */
export type CrestAsset =
  | { readonly kind: "svg"; readonly markup: string }
  | { readonly kind: "image"; readonly src: string };

/**
 * Employment terms binding an athlete to a participant.
 * Currency units are abstract integers (e.g. minor currency units).
 */
export interface Contract {
  participantId: ParticipantId;
  wage: number;
  /** ISO-8601 calendar date (YYYY-MM-DD). */
  expiresOn: string;
}

/**
 * Sport-agnostic athlete. Attribute shape is defined by the sport pack.
 */
export interface Athlete<TAttributes = Record<string, number>> {
  id: AthleteId;
  name: string;
  /** ISO-8601 calendar date (YYYY-MM-DD). */
  birthDate: string;
  /** Position labels interpreted by the active sport pack. */
  positions: string[];
  attributes: TAttributes;
  /** Current ability (CA), typically on a sport-pack scale. */
  currentAbility: number;
  /** Potential ability (PA), typically on a sport-pack scale. */
  potentialAbility: number;
  contract?: Contract;
  /** Form multiplier or rating; exact semantics belong to the sport pack. */
  form: number;
  /** Accumulated fatigue; exact semantics belong to the sport pack. */
  fatigue: number;
  /** Days remaining until the athlete is available again. */
  injuryDaysRemaining: number;
  /**
   * Hidden consistency 0–100 (default 50 when omitted).
   * Higher = steadier form; sport pack interprets the scale.
   */
  consistency?: number;
  /**
   * Hidden big-game temperament 0–100 (default 50 when omitted).
   * Higher = rises more on big occasions; sport pack interprets the scale.
   */
  bigGame?: number;
}

/** Participant finances. Units are abstract integers. */
export interface Finances {
  balance: number;
  transferBudget: number;
  wageBudget: number;
}

/**
 * A competition participant (club, national side, franchise, etc.).
 * Sport-specific strategy details live in the sport pack via `defaultStrategyId`.
 */
export interface Participant {
  id: ParticipantId;
  name: string;
  reputation: number;
  squad: AthleteId[];
  defaultStrategyId?: string;
  finances: Finances;
}

/** How fixtures are arranged in a competition. */
export type CompetitionFormat =
  | { readonly kind: "roundRobin"; readonly legs: 1 | 2 }
  | { readonly kind: "knockout"; readonly legs: 1 | 2 }
  | { readonly kind: "custom"; readonly description: string };

/**
 * Ordered tie-break criteria using agnostic scoring vocabulary
 * (score, not sport-specific "goals").
 */
export type TieBreakCriterion =
  "points" | "scoreDifference" | "scoreFor" | "headToHead" | "participantName";

export interface Competition {
  id: CompetitionId;
  name: string;
  format: CompetitionFormat;
  participantIds: ParticipantId[];
  tieBreakers: TieBreakCriterion[];
  /** Division tier (1 = top). Used with promotion/relegation between round-robin leagues. */
  tier?: number;
  /** Clubs promoted into this competition from the lower tier. */
  promotionSlots?: number;
  /** Clubs relegated from this competition into the lower tier. */
  relegationSlots?: number;
  /** Optional competition logo/crest asset. */
  logo?: CrestAsset;
}

/**
 * Minimal match outcome the kernel needs for tables and calendars.
 * Sport packs may extend this with richer result types.
 */
export interface MatchOutcome {
  scores: Readonly<Record<string, number>>;
  winner?: ParticipantId | "draw";
}

export interface Fixture {
  id: FixtureId;
  competitionId: CompetitionId;
  /** 1-based round index within the competition. */
  round: number;
  participantIds: ParticipantId[];
  result?: MatchOutcome;
  /** ISO-8601 calendar date (YYYY-MM-DD), if scheduled. */
  scheduledOn?: string;
}
