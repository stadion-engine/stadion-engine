// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import type {
  CampaignInitProgressEvent,
  CampaignInitProgressPhase,
  CampaignPhase,
} from "@stadion-engine/football";
import type { ResolvedPacksResult, ResolveProgressEvent } from "@stadion-engine/pack-resolver";

export type { CampaignInitProgressEvent, CampaignInitProgressPhase };

export interface ResolvePacksRequest {
  type: "resolvePacks";
  packs: DataPack[];
  /** Built-in `@stadion-engine/default-world` pack ids to materialize inside the worker. */
  builtinPackIds?: string[];
  autoGenerateMissing: boolean;
  saveSeed: number | string;
  seasonYear?: number;
}

export interface ClubTacticsAxesView {
  mentality: number;
  pressing: number;
  defensiveLine: number;
  width: number;
  verticalSpread: number;
}

/** Crest rendered as inline SVG or an image URL / data URL from the pack. */
export type CompetitionCrestView = { kind: "svg"; markup: string } | { kind: "image"; src: string };

/** Simplified phase view for competition calendar. */
export interface CompetitionPhaseView {
  /** Phase type identifier. */
  type: string;
  /** Human-readable phase name. */
  name: string;
  /** Execution order. */
  order: number;
  /** Match format within this phase. */
  format: "round_robin" | "groups" | "knockout" | "single_match";
  /** Group stage configuration (if format === "groups"). */
  groupStage?: {
    groupCount: number;
    teamsPerGroup: number;
    advancePerGroup: number;
    bestRunnersUp?: number;
    format: "round_robin" | "single_round_robin";
    groupNames?: string[];
  };
  /** Number of teams qualifying from this phase to the next. */
  teamsQualify: number;
  /** Whether points carry over to next phase. */
  pointsCarryOver: boolean;
  /** Points multiplier for next phase. */
  pointsMultiplier?: number;
}

/** Simplified calendar view for competition. */
export interface CompetitionCalendarView {
  /** Calendar type. */
  type: string;
  /** Season start month (1-12). */
  startMonth: number;
  /** Season end month (1-12). */
  endMonth: number;
  /** Winter break configuration. */
  winterBreak?: { startMonth: number; endMonth: number };
  /** All phases in execution order. */
  phases: CompetitionPhaseView[];
}

export interface CountryView {
  id: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code: string;
  region?: string;
  flag?: CompetitionCrestView;
}

export interface CompetitionView {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  kind: "roundRobin" | "knockout" | "custom";
  tier?: number;
  /** Derived prestige (avg club reputation, or tier fallback). */
  reputation: number;
  /** Clubs entered in this competition (includes cup byes with no fixtures yet). */
  participantIds: string[];
  /** Optional competition logo/crest. */
  logo?: CompetitionCrestView;
  /** Optional owning country metadata. */
  countryId?: string;
  country?: CountryView;
  /** Optional calendar configuration. */
  calendar?: CompetitionCalendarView;
}

export interface LineupPlayerView {
  athleteId: string;
  name: string;
  position: string;
  currentAbility: number;
  form: number;
  attributes: Record<string, number>;
}

export interface SquadPlayerView {
  athleteId: string;
  name: string;
  position: string;
  currentAbility: number;
  potentialAbility: number;
  age: number;
  /** Form multiplier (~0.7–1.2). */
  form: number;
  /** Fatigue 0–100. */
  fatigue: number;
  marketValue: number;
  wage: number;
}

/** Crest rendered as inline SVG or an image URL / data URL from the pack. */
export type ClubCrestView = { kind: "svg"; markup: string } | { kind: "image"; src: string };

/** Presentation branding resolved from procedural graphics + optional pack overrides. */
export interface ClubGraphicsView {
  primary: string;
  secondary: string;
  accent: string;
  crest: ClubCrestView;
  homeKitMarkup: string;
  awayKitMarkup: string;
}

export interface LineupSlotView {
  athleteId: string;
  position: string;
}

export interface ClubView {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  /** Nation slug when provided by the Rust season view. */
  nationId?: string;
  reputation: number;
  strategyId: string;
  /** Effective tactic axes (preset merged with overrides). */
  tacticsAxes: ClubTacticsAxesView;
  lineup: LineupPlayerView[];
  /** Preferred XI slots when set by the manager (else mirrors auto lineup). */
  preferredLineup: LineupSlotView[];
  /** True when preferredLineup came from a saved override (not pure auto). */
  hasCustomLineup: boolean;
  /** Named matchday bench (athlete ids); derived from CA when not saved. */
  preferredBench: string[];
  /** True when preferredBench came from a saved override. */
  hasCustomBench: boolean;
  /** Full squad for market actions (may be larger than lineup). */
  squad: SquadPlayerView[];
  balance: number;
  transferBudget: number;
  wageBudget: number;
  /** Sum of current contract wages. */
  wageBill: number;
  /** Sum of estimated squad market values. */
  squadValue: number;
  graphics: ClubGraphicsView;
}

export type FinanceEntryKindView =
  "opening" | "projected" | "matchday" | "wages" | "transfer_in" | "transfer_out";

export interface FinanceLedgerEntryView {
  id: string;
  date: string;
  clubId: string;
  kind: FinanceEntryKindView;
  amount: number;
  balanceAfter: number;
  label: string;
}

export interface FixtureView {
  id: string;
  competitionId: string;
  competitionName: string;
  round: number;
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  homeScore: number | null;
  awayScore: number | null;
  scheduledOn?: string;
}

export interface StandingView {
  participantId: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scoreFor: number;
  scoreAgainst: number;
  points: number;
}

export interface MarketEventView {
  kind: "transfer" | "renewal" | "listed";
  athleteId: string;
  athleteName: string;
  fromId?: string;
  toId?: string;
  fromName?: string;
  toName?: string;
  fee?: number;
  wage?: number;
  detail: string;
}

export interface SeasonView {
  seed: number;
  teams: number;
  seasonYear: number;
  competitions: CompetitionView[];
  /** Optional countries registered by the loaded Data Pack. */
  countries?: CountryView[];
  /** Primary (top-tier) league standings — backward compatible. */
  standings: StandingView[];
  standingsByCompetitionId: Record<string, StandingView[]>;
  clubs: ClubView[];
  fixtures: FixtureView[];
  marketEvents: MarketEventView[];
  /** Club cash movements for the finances panel. */
  financeLedger: FinanceLedgerEntryView[];
  phase: CampaignPhase;
  nextRound: number;
  totalRounds: number;
  /** Highest round that already has results (0 if none played). */
  lastPlayedRound: number;
  /** ISO calendar date the campaign clock is on. */
  currentDate: string;
  seasonStartDate: string;
  winterDate: string;
  /** True during summer (pre-matchday) or winter window before AI runs. */
  transferWindowOpen: boolean;
  packId?: string;
  packName?: string;
  /** Present in manager-mode campaigns. */
  managedClubId?: string;
  /** Nation slugs the human may manage / act in (Rust path). */
  playableNationIds?: string[];
  /** Match days in the season, without the fixture rows. */
  fixtureDays?: FixtureDayView[];
  /** Managed club (or anyone, in observer mode) has an unplayed match today. */
  matchDay?: boolean;
  /** Latest date that already has a result. */
  lastPlayedDate?: string;
}

export interface FixtureDayView {
  date: string;
  count: number;
  competitionIds: string[];
  competitionNames: string[];
}

export type WorkerRequest = ResolvePacksRequest;

export type WorkerResponse =
  | { type: "resolveProgress"; progress: ResolveProgressEvent }
  | { type: "packsResolved"; result: ResolvedPacksResult }
  | { type: "error"; message: string };
