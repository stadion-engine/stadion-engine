// SPDX-License-Identifier: AGPL-3.0-or-later

/** Data Pack schema version shipped with Milestone 5. */
export const DATA_PACK_SCHEMA_VERSION = 2 as const;

export type DataPackSportId = "football" | "basketball" | (string & {});

export const IMPLEMENTED_DATA_PACK_SPORTS = ["football", "basketball"] as const;

export const DATA_PACK_TYPES = [
  "atlas",
  "world",
  "continental",
  "country",
  "region",
  "local",
  "custom",
] as const;

export type DataPackType = (typeof DATA_PACK_TYPES)[number];

/** Territorial or hierarchical scope metadata identifying a Data Pack module. */
export interface DataPackScope {
  code: string;
  parentScope?: string;
  territoryId?: string;
  countryCode?: string;
  regionCode?: string;
  continentCode?: string;
}

/** Source selector within a child module's exported standings or winners. */
export type DataPackSlotLinkSource =
  | { kind: "ranking"; competitionId?: string; offset?: number }
  | { kind: "champion"; competitionId?: string }
  | { kind: "cupWinner"; competitionId?: string };

/** Unidirectional slot link from an upper module to a lower module scope. */
export interface DataPackSlotLink {
  competitionId: string;
  phaseName?: string;
  targetType?: Exclude<DataPackType, "atlas">;
  targetScope: string;
  slots: number;
  mode?: "qualification" | "promotion_bridge";
  source: DataPackSlotLinkSource;
  initialResolution?: "exports" | "seedTeamIds";
}

/** Neutral results exposed by a module so upper modules can consume slots. */
export interface DataPackExports {
  ranking?: string[];
  champions?: Record<string, string>;
  cupWinners?: Record<string, string>;
  rankingsByCompetition?: Record<string, string[]>;
}

/** Precedence policy declared by a module for shared sport rules. */
export interface DataPackRulePrecedence {
  foreignPlayerLimit?: "override" | "inherit";
  youthPlayerRequirements?: "override" | "inherit";
  transferWindows?: "extend" | "override" | "inherit";
}

/**
 * English-style feeder bridge: parallel lower leagues play off into an upper division,
 * with geographic relegation assignment and optional size band / reserve pools.
 */
export interface DataPackFeederBridge {
  /** Upper competition that receives promoted clubs (e.g. Gaúcho C). */
  targetCompetitionId: string;
  /** Parallel feeder league competition ids (e.g. RF div1 leagues). */
  feederCompetitionIds: string[];
  /** How many clubs promote from the feeder playoff / drop from the target. */
  promotionSlots: number;
  relegationSlots: number;
  /** Map team id → feeder region code used when a club is relegated. */
  homeRfByTeamId: Record<string, string>;
  /** Reserve (gated) team ids per feeder region code, highest priority first. */
  reserveTeamIdsByRf: Record<string, string[]>;
  /** Neighbor region codes per feeder, used when own reserves are exhausted. */
  adjacencyByRf?: Record<string, string[]>;
  /** Optional WGS84 coords for proximity when moving clubs across feeders. */
  teamCoordsByTeamId?: Record<string, { lat: number; lon: number }>;
  /** Feeder league size band after rebalance. */
  rfSizeMin: number;
  rfSizeMax: number;
}

export interface DataPackManifest {
  schemaVersion: 1 | 2;
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  version?: string;
  type: DataPackType;
  scope: DataPackScope;
  playable?: boolean;
  standalone?: boolean;
  sport: DataPackSportId;
  license: string;
  author: string;
  description?: string;
  country?: string;
  countryId?: string;
  links?: DataPackSlotLink[];
  exports?: DataPackExports;
  fallbackTeams?: Record<string, DataPackTeamRow[]>;
  /** Optional parallel-feeder promotion bridges (e.g. RF playoffs → state division C). */
  feederBridges?: DataPackFeederBridge[];
  rulePrecedence?: DataPackRulePrecedence;
  files: {
    teams?: string;
    athletes?: string;
    competitions?: string;
    /** Optional club branding sidecar (colors / crests / kits). */
    graphics?: string;
    /** Optional countries metadata (full/short names, codes, flags). */
    countries?: string;
    /** Optional recursive territory hierarchy (arbitrary depth). */
    territories?: string;
    /** Optional region/state entries linked to countries. */
    regions?: string;
  };
  /** Competition schema version used in this pack. */
  competitionSchemaVersion?: 1 | 2;
}

/** `#RRGGBB` club palette fields (all optional in overrides). */
export interface DataPackGraphicsColors {
  primary?: string;
  secondary?: string;
  accent?: string;
}

/**
 * Club crest / logo asset.
 * - `svg` + `markup`: inline SVG
 * - `image` + `path`: raster file in the pack (resolved to `src` data URL on load)
 * - `image` + `src`: already-resolved URL / data URL
 * - `ref` + `path`: file resolved by extension (`.svg` → svg, `.png`/… → image)
 */
export type DataPackCrestAsset =
  | { kind: "svg"; markup: string }
  | { kind: "image"; path: string; src?: string }
  | { kind: "image"; src: string; path?: string }
  | { kind: "ref"; path: string };

export interface DataPackKitOverride {
  style?: "solid" | "stripes" | "hoops" | "sash";
  shirt?: string;
  shorts?: string;
  socks?: string;
  trim?: string;
  /** Optional full kit SVG override. */
  markup?: string;
}

export interface DataPackCountry {
  id: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code: string;
  region?: string;
  flag?: DataPackCrestAsset;
}

/** Recursive territory node (continent, country, region/state, city, district, etc.). */
export interface DataPackTerritory {
  id: string;
  parentId?: string;
  kind: string;
  name: string;
  shortName?: string;
  fullName?: string;
  code: string;
  flag?: DataPackCrestAsset;
}

/** Regional/state territory entry linked to a parent country. */
export interface DataPackRegion {
  id: string;
  countryId: string;
  name: string;
  shortName?: string;
  code: string;
  flag?: DataPackCrestAsset;
}

/** Per-team branding override in `graphics.json`. */
export interface DataPackGraphicsEntry {
  teamId: string;
  colors?: DataPackGraphicsColors;
  crest?: DataPackCrestAsset;
  kits?: {
    home?: DataPackKitOverride;
    away?: DataPackKitOverride;
  };
}

export interface DataPackTeamRow {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  reputation: number;
  balance: number;
  transferBudget: number;
  wageBudget: number;
  strategyId: string;
  countryId?: string;
  regionId?: string;
  territoryId?: string;
  canonicalId?: string;
}

export interface DataPackAthleteRow {
  id: string;
  teamId: string;
  name: string;
  birthDate: string;
  /** Pipe-separated positions, e.g. `mf|fw`. */
  positions: string[];
  currentAbility: number;
  potentialAbility: number;
  wage: number;
  contractExpires: string;
  nationalityCountryId?: string;
  /** Sport-specific numeric attributes keyed by name. */
  attributes: Record<string, number>;
}

/** Calendar type for the competition season. */
export type CalendarType = "european" | "calendar_year" | "apertura_clausura" | "split_season";

/** Competition format types covering all major football competition structures worldwide. */
export type CompetitionFormat =
  | "league_round_robin" // Traditional round-robin national league
  | "league_split" // Split into championship/relegation groups (Scotland, Belgium old)
  | "apertura_clausura" // Two tournaments per year
  | "league_with_playoffs" // Regular season + playoffs
  | "group_knockout" // Group stage + knockout
  | "pure_knockout" // Pure knockout national cup
  | "league_cup_hybrid" // Group stage + knockout, league cup style
  | "state_championship" // Regional/state championships (Brazilian estaduais)
  | "super_cup"; // Single match or two-legged final (Supercopa)

/** Phase types within a competition. */
export type CompetitionPhaseType =
  | "regular_season" // Main league phase
  | "championship_group" // Top teams group (Scotland, Belgium)
  | "relegation_group" // Bottom teams group (anti-relegation)
  | "playoff_promotion" // Promotion playoffs
  | "playoff_relegation" // Relegation playoffs
  | "playoff_championship" // Championship playoffs / Liguilla
  | "group_stage" // Group stage (continental cups)
  | "knockout" // Knockout rounds
  | "final_four" // Semi + final at neutral venue
  | "two_legged_final" // Final played over two legs
  | "single_match_final"; // Final played as single match

/** Format for matches within a phase. */
export type PhaseMatchFormat =
  | "round_robin"
  | "groups"
  | "knockout"
  | "single_match"
  /** Split groups ordered by the previous table: championship group, then relegation group. */
  | "split_groups"
  /** Round robin with every club of the competition, used by the second short tournament. */
  | "all_clubs"
  /** Groups with every club of the competition. */
  | "all_groups"
  /** One league table in which each club plays a limited number of opponents. */
  | "league_phase"
  /** Knockout among a range of places from the previous table. */
  | "playoff_range"
  /** Knockout that joins winners of the previous phase with clubs that had a bye. */
  | "merge_knockout"
  /** Two regional league tables with a limited number of matches per club. */
  | "regional_leagues"
  /** Opening knockout round played only by clubs without a bye. */
  | "preliminary_knockout"
  /** Knockout that adds seeded clubs to the winners of the preliminary round. */
  | "seeded_knockout";

/** Knockout draw and tie rules. Omitted fields use the engine defaults. */
export interface CupDrawConfig {
  /** Shuffle entrants before pairing. Default true. */
  shuffle?: boolean;
  /** Keep same-region ties apart while at least this many clubs remain. `0` disables. Default 32. */
  avoidSameRegionUntilTeams?: number;
  /** Keep same-division ties apart while at least this many clubs remain. `0` disables. Default 32. */
  avoidSameDivisionUntilTeams?: number;
  /** Prefer opposite divisions (D1×Dn, D2×D(n-1)). Default true. */
  oppositeDivisions?: boolean;
  /** Level knockout ties go to penalties. Default true. */
  penaltiesOnDraw?: boolean;
  /**
   * Days after a phase closes before the next draw is marked on the calendar.
   * `0` draws as soon as the phase ends. The opening draw uses the same delay from season start.
   */
  drawDelayDays?: number;
}

/** Knockout round configuration. */
export interface KnockoutRoundConfig {
  /** Round identifier (e.g., "round_of_16", "quarter", "semi", "final"). */
  round: string;
  /** Number of teams entering this round. */
  teams: number;
  /** Whether matches are two-legged. */
  twoLegged: boolean;
  /** Away goals rule (legacy, mostly deprecated but still used in some cups). */
  awayGoals?: boolean;
  /** Extra time before penalties. */
  extraTime?: boolean;
  /** Teams qualified from previous round (optional, for seeding). */
  qualifiedFrom?: string[];
}

/** Predefined fixed group in a group stage phase. */
export interface DataPackGroupDefinition {
  /** Optional display name (e.g. "Grupo A"). */
  name?: string;
  /** Team IDs belonging to this group. */
  teamIds: string[];
}

/** Group stage configuration. */
export interface GroupStageConfig {
  /** Number of groups. */
  groupCount: number;
  /** Teams per group. */
  teamsPerGroup: number;
  /** Teams advancing from each group. */
  advancePerGroup: number;
  /** Best runners-up advancing (for uneven advancement). */
  bestRunnersUp?: number;
  /** Match format within group. */
  format: "round_robin" | "single_round_robin";
  /** Points for win/draw/loss in group stage. */
  points?: { win: number; draw: number; loss: number };
  /** Optional predefined fixed groups (overrides random draw). */
  groups?: DataPackGroupDefinition[];
}

/** Configuration for a single competition phase. */
export interface CompetitionPhaseConfig {
  /** Phase type identifier. */
  type: CompetitionPhaseType;
  /** Human-readable phase name (e.g., "Apertura", "Championship Group", "Liguilla"). */
  name: string;
  /** Execution order (1 = first phase). */
  order: number;
  /** Match format within this phase. */
  format: PhaseMatchFormat;
  /** Number of matches each team plays (for round_robin). */
  matchesPerTeam?: number;
  /** Group stage configuration (if format === "groups"). */
  groupStage?: GroupStageConfig;
  /** Knockout rounds configuration (if format === "knockout"). */
  knockoutRounds?: KnockoutRoundConfig[];
  /** Number of teams qualifying from this phase to the next. */
  teamsQualify: number;
  /** Whether points carry over to next phase (Scotland: true, Belgium: false/halved). */
  pointsCarryOver: boolean;
  /** Points multiplier for next phase (Belgium playoffs: 0.5). */
  pointsMultiplier?: number;
  /** Teams participating in this phase (empty = all from previous phase). */
  participantTeamIds?: string[];
  /** Tie-breaker criteria for this phase. */
  tieBreakers: string[];
  /** Minimum teams required for this phase to run. */
  minTeams?: number;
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

/** Calendar configuration for the competition. */
export interface CalendarConfig {
  /** Calendar type. */
  type: CalendarType;
  /** Season start month (1-12). */
  startMonth: number;
  /** Season end month (1-12). */
  endMonth: number;
  /** Winter break configuration (for European calendars). */
  winterBreak?: { startMonth: number; endMonth: number };
  /** Preferred kickoff weekday: `0` Sunday … `6` Saturday, or a weekday name. */
  preferredWeekday?: number | string;
  /** Days a match may drift from `preferredWeekday`. */
  weekdaySpread?: number;
  /** Max fixtures of this competition in one preferred-day week. */
  maxMatchesPerWeek?: number;
  /** Opening date as `MM-DD` inside `startMonth`. */
  startDate?: string;
  /**
   * Date as `MM-DD` on which this edition is defined: participants, fixtures and draw dates.
   * It comes before the opening date. When omitted, the definition date of the nation or continent is used.
   */
  definitionDate?: string;
  /** Weekday the opening date snaps forward to. */
  startWeekday?: number | string;
  /** Competition id whose opening match this one waits for. */
  startAfter?: string;
  /** Days after the `startAfter` opening match. */
  startOffsetDays?: number;
  /** `"last"` pins the close to the final `endWeekday` of `endMonth`. */
  endWeek?: "last";
  /** Weekday of the decisive last match. */
  endWeekday?: number | string;
  /** Days added to the resolved end date. Negative finishes earlier. */
  endOffsetDays?: number;
  /** Month of each knockout round, opening round first. */
  roundMonths?: number[];
  /** Games of a regular round pinned to Monday. */
  mondayMatches?: number;
  /** Sunday has at least this many more games than Saturday. */
  sundayLeadMin?: number;
  /** Sunday has at most this many more games than Saturday. */
  sundayLeadMax?: number;
  /** Friday games allowed when the calendar is tight. */
  fridayOverflowMax?: number;
  /** Last round of the league is played entirely on one day. */
  lastRoundSameDay?: boolean;
  /** All phases in execution order. */
  phases: CompetitionPhaseConfig[];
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

/** Competition configuration with full format support. */
export interface DataPackCompetition {
  /** Unique competition identifier. */
  id: string;
  /** Human-readable competition name. */
  name: string;
  /** Optional abbreviated/short competition name for compact UI lists. */
  shortName?: string;
  /** Optional uppercase competition code/acronym (e.g., "BRA", "UCL"). */
  code?: string;
  /** Extended format type. */
  format: CompetitionFormat;
  /** Number of legs for knockout matches (1 or 2). */
  legs: 1 | 2;
  /** Team IDs participating in this competition. */
  teamIds: string[];
  /** Tie-breaker criteria. */
  tieBreakers: string[];
  /** Division tier (1 = top). Required when the pack has 2+ leagues. */
  tier?: number;
  /** Clubs promoted into this competition from the lower tier (roundRobin only). */
  promotionSlots?: number;
  /** Clubs relegated from this competition into the lower tier (roundRobin only). */
  relegationSlots?: number;
  /** Optional competition logo/crest asset. */
  logo?: DataPackCrestAsset;
  /** Calendar configuration. */
  calendar?: CalendarConfig;
  /** Promotion/relegation rules. */
  promotionRelegation?: PromotionRelegationRule[];
  /** Continental qualification configuration. */
  continentalQualification?: Record<string, ContinentalQualification>;
  /** Whether this competition is a cup (affects scheduling, squad rules). */
  isCup?: boolean;
  /** Owning country id matching an entry in `countries.json`. */
  countryId?: string;
  /** Country or region label used to organize competitions in setup wizards. */
  country?: string;
  /** Owning region id matching an entry in `regions.json`. */
  regionId?: string;
  /** Owning territory id matching an entry in `territories.json`. */
  territoryId?: string;
  /** Optional pyramid identifier scoping promotion/relegation independently per module. */
  pyramidId?: string;
  /** Maximum squad size for this competition. */
  maxSquadSize?: number;
  /** Foreign player limit. */
  foreignPlayerLimit?: number;
  /** U21/U23 player requirements. */
  youthPlayerRequirements?: { minCount: number; ageLimit: number };
  /** Competition-specific rules. */
  rules?: Record<string, unknown>;
  /** Knockout draw constraints. Defaults apply when omitted. */
  cupDraw?: CupDrawConfig;
}

/** Full DataPack with extended competition support. */
export interface DataPack {
  manifest: DataPackManifest;
  teams: DataPackTeamRow[];
  athletes: DataPackAthleteRow[];
  competitions: DataPackCompetition[];
  countries?: DataPackCountry[];
  territories?: DataPackTerritory[];
  regions?: DataPackRegion[];
  graphics?: DataPackGraphicsEntry[];
}

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

export type ValidateDataPackResult =
  | { ok: true; pack: DataPack; warnings: ValidationIssue[] }
  | { ok: false; errors: ValidationIssue[]; warnings: ValidationIssue[] };
