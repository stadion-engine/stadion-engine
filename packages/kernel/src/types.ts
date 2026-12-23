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
  shortName?: string;
  code?: string;
  reputation: number;
  squad: AthleteId[];
  defaultStrategyId?: string;
  /** Optional owning territory id linking participant to a Territory node. */
  territoryId?: string;
  /** Optional canonical identity used to merge shared clubs across pack layers. */
  canonicalId?: string;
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

/** Phase type within a competition calendar. */
export type CompetitionPhaseType =
  | "regular_season"
  | "championship_group"
  | "relegation_group"
  | "playoff_promotion"
  | "playoff_relegation"
  | "playoff_championship"
  | "group_stage"
  | "knockout"
  | "final_four"
  | "two_legged_final"
  | "single_match_final";

/** Match format within a phase. */
export type PhaseMatchFormat = "round_robin" | "groups" | "knockout" | "single_match";

/** Knockout round configuration. */
export interface KnockoutRoundConfig {
  round: string;
  teams: number;
  twoLegged: boolean;
  awayGoals?: boolean;
  extraTime?: boolean;
}

/** Predefined fixed group in a group stage phase. */
export interface GroupDefinition {
  name?: string;
  teamIds: string[];
}

/** Group stage configuration. */
export interface GroupStageConfig {
  groupCount: number;
  teamsPerGroup: number;
  advancePerGroup: number;
  bestRunnersUp?: number;
  format: "round_robin" | "single_round_robin";
  points?: { win: number; draw: number; loss: number };
  groups?: GroupDefinition[];
}

/** Configuration for a single competition phase. */
export interface CompetitionPhaseConfig {
  type: CompetitionPhaseType;
  name: string;
  order: number;
  format: PhaseMatchFormat;
  matchesPerTeam?: number;
  groupStage?: GroupStageConfig;
  knockoutRounds?: KnockoutRoundConfig[];
  teamsQualify: number;
  pointsCarryOver: boolean;
  pointsMultiplier?: number;
  participantTeamIds?: string[];
  tieBreakers: string[];
  minTeams?: number;
}

/** Calendar type for the competition season. */
export type CalendarType = "european" | "calendar_year" | "apertura_clausura" | "split_season";

/** Calendar configuration for the competition. */
export interface CalendarConfig {
  type: CalendarType;
  startMonth: number;
  endMonth: number;
  winterBreak?: { startMonth: number; endMonth: number };
  phases: CompetitionPhaseConfig[];
}

export interface Country {
  id: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code: string;
  region?: string;
  flag?: CrestAsset;
}

/**
 * Recursive territory node (continent, country, region/state, city, district, etc.).
 * Supports arbitrary geographic or fictional hierarchy depth via `parentId`.
 */
export interface Territory {
  id: string;
  parentId?: string;
  kind: string;
  name: string;
  shortName?: string;
  fullName?: string;
  code: string;
  flag?: CrestAsset;
}

export interface Competition {
  id: CompetitionId;
  name: string;
  shortName?: string;
  code?: string;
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
  /** Optional owning country id (links competition to a Country entry). */
  countryId?: string;
  /** Optional owning region id (links competition to a regional/state entry). */
  regionId?: string;
  /** Optional owning territory id (links competition to any Territory depth). */
  territoryId?: string;
  /** Optional pyramid identifier scoping promotion/relegation independently per module. */
  pyramidId?: string;
  /** Calendar configuration with phases (group stage, knockout, etc.). */
  calendar?: CalendarConfig;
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

/** Continental qualification spots. */
export interface ContinentalQualification {
  /** Direct group stage spots. */
  directSpots: number;
  /** Preliminary/qualifying round spots. */
  preliminarySpots?: number;
  /** Whether eliminated teams drop to secondary competition. */
  dropToSecondary?: boolean;
  /** Secondary competition ID (e.g., a lower continental cup for clubs that drop out of the main one). */
  secondaryCompetitionId?: string;
}

/** Promotion/relegation rule between tiers. */
export interface PromotionRelegationRule {
  /** Source tier ID (e.g., "serie_b"). */
  fromTier: string;
  /** Destination tier ID (e.g., "serie_a"). */
  toTier: string;
  /** Direct promotion/relegation spots. */
  directSpots: number;
  /** Playoff spots for promotion/relegation. */
  playoffSpots: number;
  /** Playoff format. */
  playoffFormat?: "two_legged" | "single_match" | "final_four";
  /** Which positions participate in playoffs (e.g., ["3rd", "4th", "5th", "6th"]). */
  playoffParticipants?: string[];
  /** Whether this is promotion (true) or relegation (false). */
  isPromotion: boolean;
}
