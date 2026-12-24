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
  format: string;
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
  /** Knockout rounds in this phase, including rounds not drawn yet. */
  knockoutRounds?: number;
  /** Points multiplier for next phase. */
  pointsMultiplier?: number;
  /** First reserved day of this phase, when the calendar already knows it. */
  windowStart?: string;
  /** Last reserved day of this phase, when the calendar already knows it. */
  windowEnd?: string;
  /** Day the draw of this phase is queued, when it is already on the calendar. */
  definedOn?: string;
  /** Last scheduled day of the previous phase, after which this one is defined. */
  definedAfter?: string;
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
  /** Highest knockout round that already has fixtures. */
  scheduledRounds?: number;
  /** Last calendar day already assigned in this competition. */
  lastFixtureDate?: string;
  /** Preferred kickoff weekday, `0` = Sunday … `6` = Saturday. */
  preferredWeekday?: number;
  /** Pack format (`league_round_robin`, `pure_knockout`, `super_cup`, …). */
  format?: string;
  /** Pyramid scope such as `country:BRA` or `region:BRA-RS`. */
  pyramidId?: string;
  /** Nation code when the competition belongs to one country. */
  nationCode?: string;
  /** Optional competition logo/crest. */
  logo?: CompetitionCrestView;
  /** Optional owning country metadata. */
  countryId?: string;
  country?: CountryView;
  /** Optional calendar configuration. */
  calendar?: CompetitionCalendarView;
  /** Pack and engine rules for the competition rules tab. */
  rules?: CompetitionRulesView;
}

export interface CompetitionRulesView {
  format: string;
  legs: number;
  clubCount: number;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  tiebreakers: string[];
  startMonth: number;
  endMonth: number;
  startDate: string;
  endDate: string;
  preferredWeekday: number;
  weekdaySpread: number;
  maxMatchesPerWeek: number;
  mondayMatches?: number;
  sundayLeadMin?: number;
  sundayLeadMax?: number;
  fridayOverflowMax?: number;
  lastRoundSameDay?: boolean;
  startDay?: number;
  startWeekday?: number;
  startAfter?: string;
  startAfterName?: string;
  startOffsetDays: number;
  endWeekLast: boolean;
  endWeekday?: number;
  endOffsetDays: number;
  roundMonths?: number[];
  roundLegs?: number[];
  promotionSlots: number;
  relegationSlots: number;
  promotionTo?: string;
  relegationTo?: string;
  cupDraw?: {
    shuffle: boolean;
    avoidSameRegionUntilTeams: number;
    avoidSameDivisionUntilTeams: number;
    oppositeDivisions: boolean;
    penaltiesOnDraw: boolean;
    drawDelayDays: number;
  };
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
  homePens?: number | null;
  awayPens?: number | null;
  /** `1` first leg, `2` return. Absent on single-match ties and league fixtures. */
  leg?: 1 | 2 | null;
  /** First-leg score oriented to this return fixture's home/away. */
  firstLegHome?: number | null;
  firstLegAway?: number | null;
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
  /** Calendar date of the fixture rows currently in `fixtures`. */
  fixturesDate?: string;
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
  /** Managed club has an unplayed match today. Always false in observer mode. */
  matchDay?: boolean;
  /** Latest date that already has a result. */
  lastPlayedDate?: string;
  /** Cup draws placed on the calendar. */
  drawDays?: CupDrawDayView[];
  /** Champions recorded so far, newest season first. */
  honours?: HonourView[];
  /** Club and nation coefficient rankings of each continent in the save. */
  coefficientRanking?: CoefficientRankingView;
  /** Four-year Club World Cup ranking of clubs in the save. */
  worldClubRanking?: WorldClubRankingView;
}

export interface WorldClubRankingRow {
  rank: number;
  clubId: string;
  clubName: string;
  nation: string;
  continent: string;
  pointsMilli: number;
}

export interface WorldClubRankingView {
  clubs: WorldClubRankingRow[];
}

export interface NationCoefficientView {
  rank: number;
  nation: string;
  nationName: string;
  coefficient: number;
  mainSlots: number;
  secondarySlots: number;
  tertiarySlots?: number;
}

export interface ContinentRankingView {
  continent: string;
  nations: NationCoefficientView[];
  clubs: ClubCoefficientView[];
  mainCompetitionName?: string;
  secondaryCompetitionName?: string;
  tertiaryCompetitionName?: string;
}

export interface ClubCoefficientView {
  rank: number;
  clubId: string;
  clubName: string;
  nation: string;
  coefficient: number;
}

export interface CoefficientRankingView {
  continents: ContinentRankingView[];
  nations: NationCoefficientView[];
  clubs: ClubCoefficientView[];
}

export interface HonourView {
  seasonYear: number;
  competitionId: string;
  competitionName: string;
  championId: string;
  championName: string;
  /** Places 2, 3 and 4, when the season kept them. */
  podium?: { clubId: string; name: string }[];
}

export interface SeasonHistoryStanding {
  position: number;
  clubId: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scoreFor: number;
  scoreAgainst: number;
  points: number;
}

export interface SeasonHistoryTable {
  competitionId: string;
  name: string;
  rows: SeasonHistoryStanding[];
}

export interface SeasonHistoryFixture {
  competitionId: string;
  competitionName: string;
  round: number;
  date: string;
  homeId: string;
  homeName: string;
  awayId: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  homePens?: number | null;
  awayPens?: number | null;
}

export interface SeasonHistoryView {
  seasonYear: number;
  competitionId: string;
  available: boolean;
  tables: SeasonHistoryTable[];
  fixtures: SeasonHistoryFixture[];
}

export interface CupDrawTieView {
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  scheduledOn?: string;
}

export interface CupDrawClubView {
  id: string;
  name: string;
  regionId: string;
  division?: number;
  reputation: number;
}

export interface CupDrawPotView {
  index: number;
  division?: number;
  divisionName?: string;
  clubs: CupDrawClubView[];
}

export interface CupDrawRulesView {
  shuffle: boolean;
  avoidSameRegionUntilTeams: number;
  avoidSameDivisionUntilTeams: number;
  oppositeDivisions: boolean;
  penaltiesOnDraw: boolean;
  drawDelayDays: number;
}

export interface CupDrawDayView {
  date: string;
  competitionId: string;
  competitionName: string;
  round: number;
  done: boolean;
  ties: CupDrawTieView[];
  legs?: number;
  entrantCount?: number;
  pots?: CupDrawPotView[];
  rules?: CupDrawRulesView;
  bye?: CupDrawClubView;
}

export interface FixtureDayView {
  date: string;
  count: number;
  competitionIds: string[];
  competitionNames: string[];
  /** Matches of each competition on this day. `count` is the day total. */
  countsByCompetitionId?: Record<string, number>;
}

export type WorkerRequest = ResolvePacksRequest;

export type WorkerResponse =
  | { type: "resolveProgress"; progress: ResolveProgressEvent }
  | { type: "packsResolved"; result: ResolvedPacksResult }
  | { type: "error"; message: string };
