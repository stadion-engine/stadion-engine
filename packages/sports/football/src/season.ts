// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackFeederBridge } from "@stadion-engine/data";
import type { LinkBinding, ResolvedPacksResult } from "@stadion-engine/pack-resolver";
import { applyRegionalFeederBridges } from "./feeder-bridge.js";
import {
  advanceKnockoutAfterResults,
  applyFixtureResult,
  applyMatchdayRevenue,
  createEmptyStandings,
  createRng,
  formatStandingsTable as formatKernelStandingsTable,
  groupKnockoutTies,
  isKnockoutTieComplete,
  paySquadWages,
  sortStandings,
  winnerOfKnockoutTie,
  type Competition,
  type Fixture,
  type ParticipantId,
  type StandingRow,
} from "@stadion-engine/kernel";
import { addDaysIso, lastScheduledDate } from "./dates.js";
import { footballUniverseFromDataPack } from "./from-datapack.js";
import { generateFootballUniverse, type FootballUniverse } from "./generate.js";
import { computeMatchOccasion } from "./hidden.js";
import {
  preferredSlotsFromAutoXi,
  resolveStartingEleven,
  type FootballLineupSlot,
  validateFootballBench,
  validateFootballLineup,
} from "./lineup.js";
import {
  recordMarketTransferEvents,
  recordMatchdayRevenue,
  recordWagePayment,
  seedOpeningFinanceLedger,
  type FinanceLedgerEntry,
} from "./finance-ledger.js";
import { runFootballTransferWindow, type MarketEvent } from "./market-ai.js";
import { applyMatchFatigue, developAthlete, recoverDaily } from "./progression.js";
import {
  baseCompetitionIdOf,
  buildSeasonSchedule,
  calculatePhaseDateRanges,
  computeStaggeredCupEntrants,
  flattenCupKnockoutSteps,
  generateDirectKnockoutRoundFixtures,
  isFixtureOfCompetition,
  isPhasedLeagueCompetition,
  isPureKnockoutCalendarCompetition,
  scheduleNewFixtures,
} from "./schedule.js";
import { createFootballSportPack } from "./sport-pack.js";
import { planLeaguePhaseAdvance, scheduleGeneratedLeagueFixtures } from "./league-phases.js";
import { computeIdealTactics, preparationScore } from "./preparation.js";
import { resolveClubTactics, type FootballTacticsAxesOverride } from "./tactics.js";

export interface SeasonResult {
  universe: FootballUniverse;
  fixtures: Fixture[];
  /** Primary (top-tier) league standings — CLI / legacy. */
  standings: StandingRow[];
  standingsByCompetitionId: Record<string, StandingRow[]>;
  averageCurrentAbility: number;
  marketEvents: MarketEvent[];
}

export interface RunSeasonOptions {
  seed: number;
  teams?: number;
  seasonYear?: number;
  /** Optional per-club strategy overrides keyed by participant id. */
  strategyByClubId?: Readonly<Record<string, string>>;
  /** When set, campaign is human-managed for this club. */
  managedClubId?: string;
}

/** Mid-season / observer campaign — advance by calendar day (or matchday shortcut). */
export type CampaignPhase = "playing" | "ended";

export interface FootballCampaign {
  universe: FootballUniverse;
  fixtures: Fixture[];
  standingsByCompetitionId: Record<string, StandingRow[]>;
  marketEvents: MarketEvent[];
  /** Club cash movements (matchday, wages, transfers) with running balance. */
  financeLedger: FinanceLedgerEntry[];
  /** User-facing campaign seed (options.seed). */
  seed: number;
  /** Internal season RNG seed (options.seed + 17). */
  seasonSeed: number;
  teams: number;
  /** Next league round number to play (from fixture schedule). */
  nextRound: number;
  totalRounds: number;
  winterRound: number;
  winterDone: boolean;
  phase: CampaignPhase;
  /** Mulberry32 state for the season RNG (windows + end-of-season aging). */
  rngState: number;
  rounds: number[];
  /** ISO calendar date the campaign clock is on (YYYY-MM-DD). */
  currentDate: string;
  /** First matchday date / season kickoff (YYYY-MM-DD). */
  seasonStartDate: string;
  /** ISO date when the winter transfer window runs. */
  winterDate: string;
  /** Human-managed club id (manager mode). */
  managedClubId?: string;
  /** Preferred XI slots keyed by club id (manager / future AI overrides). */
  lineupByClubId?: Record<string, FootballLineupSlot[]>;
  /** Named matchday bench (athlete ids) keyed by club id. */
  benchByClubId?: Record<string, string[]>;
  /** Amplitude overrides (width / verticalSpread) keyed by club id. */
  tacticsAxesByClubId?: Record<string, FootballTacticsAxesOverride>;
  /** Opening-round knockout byes keyed by competition id. */
  knockoutByeIdsByCompetition?: Record<string, ParticipantId[]>;
  /** Resolved inter-module qualification/bridge bindings updated at season rollover. */
  linkBindings?: LinkBinding[];
  /** English-style geographic feeder bridges (e.g. Norte/Sul → Gaúcho C). */
  feederBridges?: DataPackFeederBridge[];
}

/** Top-tier round-robin league, or first competition as fallback. */
export function primaryLeague(universe: FootballUniverse): Competition {
  const leagues = universe.competitions.filter((c) => c.format.kind === "roundRobin");
  if (leagues.length === 0) {
    const first = universe.competitions[0];
    if (!first) throw new Error("universe has no competitions");
    return first;
  }
  return [...leagues].sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99))[0]!;
}

/**
 * Resolves the standings key for a round-robin league's primary table
 * (`baseId__PHASE__FirstPhase` when calendar phases exist and it is not a group stage,
 * otherwise `baseId`).
 */
export function primaryPhaseStandingsIdFor(
  competition: Competition,
  standingsByCompetitionId: Readonly<Record<string, StandingRow[]>>,
): string {
  const sortedPhases = competition.calendar?.phases
    ? [...competition.calendar.phases].sort((a, b) => a.order - b.order)
    : [];
  const firstPhase = sortedPhases[0];
  if (firstPhase && firstPhase.format !== "groups") {
    const phaseId = `${competition.id}__PHASE__${firstPhase.name}`;
    if (standingsByCompetitionId[phaseId] !== undefined) {
      return phaseId;
    }
  }
  return competition.id;
}

export function primaryStandings(campaign: FootballCampaign): StandingRow[] {
  const league = primaryLeague(campaign.universe);
  const standingsCompetitionId = primaryPhaseStandingsIdFor(
    league,
    campaign.standingsByCompetitionId,
  );
  return (
    campaign.standingsByCompetitionId[standingsCompetitionId] ??
    campaign.standingsByCompetitionId[league.id] ??
    createEmptyStandings(league.participantIds)
  );
}

function averageCa(universe: FootballUniverse): number {
  const athletes = Object.values(universe.athletes);
  if (athletes.length === 0) return 0;
  return athletes.reduce((sum, athlete) => sum + athlete.currentAbility, 0) / athletes.length;
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function sortedStandingsFor(
  standings: StandingRow[],
  fixtures: Fixture[],
  competitionId: string,
): StandingRow[] {
  const pack = createFootballSportPack();
  const competitionFixtures = fixtures.filter(
    (fixture) =>
      fixture.competitionId === competitionId ||
      (!competitionId.includes("__PHASE__") &&
        isFixtureOfCompetition(fixture.competitionId, competitionId)),
  );
  return sortStandings({
    standings,
    tieBreakers: pack.competitionRules.tieBreakers,
    points: pack.competitionRules.points,
    fixtures: competitionFixtures,
  });
}

function campaignToSeasonResult(campaign: FootballCampaign): SeasonResult {
  // Sort standings for all competition IDs (including phase-specific)
  const allSortedStandings: Record<string, StandingRow[]> = {};
  for (const [id, rows] of Object.entries(campaign.standingsByCompetitionId)) {
    allSortedStandings[id] = sortedStandingsFor(rows, campaign.fixtures, id);
  }

  const primary = primaryLeague(campaign.universe);
  const primaryStandingsCompetitionId = primaryPhaseStandingsIdFor(
    primary,
    campaign.standingsByCompetitionId,
  );
  const primaryStandingsRows =
    allSortedStandings[primaryStandingsCompetitionId] ??
    allSortedStandings[primary.id] ??
    primaryStandings(campaign);

  // Return only base competition IDs in standingsByCompetitionId (for backward compatibility)
  // Phase-specific standings are internal. Only include roundRobin leagues.
  const baseStandingsByCompetitionId: Record<string, StandingRow[]> = {};
  for (const competition of campaign.universe.competitions) {
    if (competition.format.kind !== "roundRobin") continue;
    const key = primaryPhaseStandingsIdFor(competition, campaign.standingsByCompetitionId);
    const compStandings = allSortedStandings[key] ?? allSortedStandings[competition.id];
    if (compStandings) {
      baseStandingsByCompetitionId[competition.id] = compStandings;
    }
  }

  return {
    universe: campaign.universe,
    fixtures: campaign.fixtures,
    standings: primaryStandingsRows,
    standingsByCompetitionId: baseStandingsByCompetitionId,
    averageCurrentAbility: averageCa(campaign.universe),
    marketEvents: campaign.marketEvents,
  };
}

function standingsForFixture(
  campaign: FootballCampaign,
  fixture: Fixture,
): StandingRow[] | undefined {
  return campaign.standingsByCompetitionId[fixture.competitionId];
}

function simulateFixture(campaign: FootballCampaign, fixture: Fixture): void {
  if (fixture.result) return;
  if (!campaign.financeLedger) campaign.financeLedger = [];

  const pack = createFootballSportPack();
  const { universe, seasonSeed } = campaign;
  const homeId = fixture.participantIds[0];
  const awayId = fixture.participantIds[1];
  if (!homeId || !awayId) return;

  const home = universe.participants.find((p) => p.id === homeId);
  const away = universe.participants.find((p) => p.id === awayId);
  if (!home || !away) return;

  const standings = standingsForFixture(campaign, fixture);
  const table = standings
    ? sortedStandingsFor(standings, campaign.fixtures, fixture.competitionId)
    : [];
  const homeRank = table.findIndex((row) => row.participantId === homeId) + 1 || undefined;
  const awayRank = table.findIndex((row) => row.participantId === awayId) + 1 || undefined;
  const occasion = computeMatchOccasion({
    homeReputation: home.reputation,
    awayReputation: away.reputation,
    ...(homeRank ? { homeRank } : {}),
    ...(awayRank ? { awayRank } : {}),
    teamCount: universe.participants.length,
  });

  const homeTactics = resolveClubTactics(
    home.defaultStrategyId,
    campaign.tacticsAxesByClubId?.[homeId],
  );
  const awayTactics = resolveClubTactics(
    away.defaultStrategyId,
    campaign.tacticsAxesByClubId?.[awayId],
  );
  const idealHome = computeIdealTactics({
    opponentTactics: awayTactics,
    isHome: true,
    ownReputation: home.reputation,
    opponentReputation: away.reputation,
  });
  const idealAway = computeIdealTactics({
    opponentTactics: homeTactics,
    isHome: false,
    ownReputation: away.reputation,
    opponentReputation: home.reputation,
  });

  const sheet = {
    home: resolveStartingEleven(home, universe.athletes, campaign.lineupByClubId?.[homeId]),
    away: resolveStartingEleven(away, universe.athletes, campaign.lineupByClubId?.[awayId]),
    homeTactics,
    awayTactics,
    homePreparation: preparationScore(homeTactics, idealHome),
    awayPreparation: preparationScore(awayTactics, idealAway),
    occasion,
  };

  const matchRng = createRng((seasonSeed ^ hashString(fixture.id) ^ (fixture.round * 7919)) >>> 0);
  const result = pack.matchEngine.simulate({ participants: [homeId, awayId], sheet }, matchRng);

  const outcome = {
    scores: result.scores,
    ...(result.winner === undefined ? {} : { winner: result.winner }),
  };
  fixture.result = outcome;
  if (standings) {
    applyFixtureResult(standings, fixture, outcome, pack.competitionRules.points);
    // Keep the base competition table in sync when the fixture belongs to a league's
    // primary round-robin phase (e.g. "serie_a__PHASE__Temporada Regular" -> "serie_a").
    if (fixture.competitionId.includes("__PHASE__")) {
      const baseId = baseCompetitionIdOf(fixture.competitionId);
      const baseCompetition = universe.competitions.find((c) => c.id === baseId);
      if (
        baseCompetition &&
        baseCompetition.format.kind === "roundRobin" &&
        primaryPhaseStandingsIdFor(baseCompetition, campaign.standingsByCompetitionId) ===
          fixture.competitionId
      ) {
        campaign.standingsByCompetitionId[baseId] = standings.map((row) => ({ ...row }));
      }
    }
  }

  const date = fixture.scheduledOn ?? campaign.currentDate;
  const revenue = applyMatchdayRevenue(home, away);
  recordMatchdayRevenue(campaign.financeLedger, {
    date,
    home,
    awayName: away.name,
    amount: revenue,
  });
  const homeWages = paySquadWages(home, universe.athletes);
  recordWagePayment(campaign.financeLedger, { date, club: home, amount: homeWages });
  const awayWages = paySquadWages(away, universe.athletes);
  recordWagePayment(campaign.financeLedger, { date, club: away, amount: awayWages });

  const homeStarters = new Set(sheet.home.map((p) => p.athleteId));
  const awayStarters = new Set(sheet.away.map((p) => p.athleteId));

  for (const athleteId of home.squad) {
    const athlete = universe.athletes[athleteId];
    if (!athlete) continue;
    universe.athletes[athleteId] = applyMatchFatigue(
      athlete,
      homeStarters.has(athlete.id),
      matchRng,
      { pressing: sheet.homeTactics?.pressing },
    );
  }
  for (const athleteId of away.squad) {
    const athlete = universe.athletes[athleteId];
    if (!athlete) continue;
    universe.athletes[athleteId] = applyMatchFatigue(
      athlete,
      awayStarters.has(athlete.id),
      matchRng,
      { pressing: sheet.awayTactics?.pressing },
    );
  }
}

function syncNextRoundFromResults(campaign: FootballCampaign): void {
  for (const round of campaign.rounds) {
    const fixtures = campaign.fixtures.filter(
      (fixture) =>
        fixture.round === round &&
        campaign.universe.competitions.some(
          (c) =>
            c.format.kind === "roundRobin" && isFixtureOfCompetition(fixture.competitionId, c.id),
        ),
    );
    const allPlayed = fixtures.length > 0 && fixtures.every((fixture) => fixture.result);
    if (!allPlayed) {
      campaign.nextRound = round;
      return;
    }
  }
  const last = campaign.rounds[campaign.rounds.length - 1];
  campaign.nextRound = (last ?? 0) + 1;
}

function applyDailyRecovery(campaign: FootballCampaign): void {
  for (const athleteId of Object.keys(campaign.universe.athletes)) {
    const athlete = campaign.universe.athletes[athleteId];
    if (!athlete) continue;
    campaign.universe.athletes[athleteId] = recoverDaily(athlete);
  }
}

function competitionLegs(competition: Competition): 1 | 2 {
  if (competition.format.kind === "roundRobin" || competition.format.kind === "knockout") {
    return competition.format.legs;
  }
  return 1;
}

/** After cup results, generate and date the next knockout round when ready. */
function knockoutAdvanceOptions(campaign: FootballCampaign, competition: Competition) {
  const byes = campaign.knockoutByeIdsByCompetition?.[competition.id];
  return {
    competitionId: competition.id,
    fixtures: campaign.fixtures,
    legs: competitionLegs(competition),
    ...(byes === undefined ? {} : { byeParticipantIds: byes }),
  };
}

/**
 * Advances a calendar-phase pure-knockout cup (e.g. Copa do Brasil, sample_cup) by one step
 * when its latest generated round is complete. Returns `{ advanced, complete }`.
 */
function advanceCalendarCupStep(
  campaign: FootballCampaign,
  competition: Competition,
): { advanced: boolean; complete: boolean } {
  if (!competition.calendar) return { advanced: false, complete: true };
  const steps = flattenCupKnockoutSteps(competition);
  if (steps.length === 0) return { advanced: false, complete: true };

  const cupFixtures = campaign.fixtures.filter((f) =>
    isFixtureOfCompetition(f.competitionId, competition.id),
  );
  if (cupFixtures.length === 0) {
    return { advanced: false, complete: competition.participantIds.length < 2 };
  }

  const maxRound = Math.max(...cupFixtures.map((f) => f.round));
  const currentStep = steps.find((s) => s.roundNumber === maxRound);
  if (!currentStep) {
    return { advanced: false, complete: cupFixtures.every((f) => Boolean(f.result)) };
  }

  const roundFixtures = cupFixtures.filter((f) => f.round === maxRound);
  const currentLegs: 1 | 2 = currentStep.roundConfig.twoLegged ? 2 : 1;
  const ties = groupKnockoutTies(roundFixtures, currentLegs);
  if (ties.length === 0 || !ties.every((tie) => isKnockoutTieComplete(tie, currentLegs))) {
    return { advanced: false, complete: false };
  }

  const nextStep = steps.find((s) => s.roundNumber === maxRound + 1);
  if (!nextStep) {
    // Final round is complete
    return { advanced: false, complete: true };
  }

  // Avoid regenerating if next round already exists (e.g. legacy pre-generated save)
  if (cupFixtures.some((f) => f.round === nextStep.roundNumber)) {
    return { advanced: false, complete: false };
  }

  const winners = ties
    .map((tie) => winnerOfKnockoutTie(tie))
    .filter((id): id is ParticipantId => id !== undefined);

  // Include odd-pool bye from current step (if any, only when maxRound === 1)
  const oddOpeningBye =
    maxRound === 1
      ? (campaign.knockoutByeIdsByCompetition?.[currentStep.phaseCompetitionId] ?? [])
      : [];

  // Staggered entrants scheduled to enter at nextStep (persisted in campaign or computed from config)
  const storedNewEntrants = campaign.knockoutByeIdsByCompetition?.[nextStep.phaseCompetitionId];
  const computedEntrants =
    storedNewEntrants ??
    computeStaggeredCupEntrants(competition).entrantsByRound.get(nextStep.roundNumber) ??
    [];

  // Merge without duplicates; if nextStep.roundConfig.teams > 0 and fewer entrants exist (e.g. sample_cup 20 -> 16),
  // cap to expected size so later bracket rounds stay power-of-two aligned.
  const mergedSet = new Set<ParticipantId>([...computedEntrants, ...oddOpeningBye, ...winners]);
  let nextParticipants = [...mergedSet];
  if (nextStep.roundConfig.teams > 0 && nextParticipants.length > nextStep.roundConfig.teams) {
    nextParticipants = nextParticipants.slice(0, nextStep.roundConfig.teams);
  }

  if (nextParticipants.length < 2) {
    return { advanced: false, complete: true };
  }

  const nextLegs: 1 | 2 = nextStep.roundConfig.twoLegged ? 2 : 1;
  const nextFixtures = generateDirectKnockoutRoundFixtures({
    competitionId: nextStep.phaseCompetitionId,
    participantIds: nextParticipants,
    legs: nextLegs,
    round: nextStep.roundNumber,
    nextSerial: cupFixtures.length,
  });
  if (nextFixtures.length === 0) {
    return { advanced: false, complete: true };
  }

  // Place dates inside the target phase's calendar window (never earlier than tomorrow).
  const phaseRanges = calculatePhaseDateRanges(
    competition.calendar,
    campaign.universe.seasonYear,
    campaign.seasonStartDate,
  );
  const phaseRange = phaseRanges.get(nextStep.phase.name);
  const earliestAllowed = addDaysIso(campaign.currentDate, 1);
  const notBefore =
    phaseRange && phaseRange.start > earliestAllowed ? phaseRange.start : earliestAllowed;

  scheduleNewFixtures(nextFixtures, campaign.fixtures, notBefore, phaseRange?.end);
  campaign.fixtures.push(...nextFixtures);
  return { advanced: true, complete: false };
}

function maybeAdvanceKnockouts(campaign: FootballCampaign): void {
  for (const competition of campaign.universe.competitions) {
    if (competition.format.kind !== "knockout") continue;
    if (isPureKnockoutCalendarCompetition(competition)) {
      advanceCalendarCupStep(campaign, competition);
      continue;
    }
    if (competition.calendar && competition.calendar.phases.length > 0) continue;
    const result = advanceKnockoutAfterResults(knockoutAdvanceOptions(campaign, competition));
    if (result.nextFixtures.length === 0) continue;
    scheduleNewFixtures(
      result.nextFixtures,
      campaign.fixtures,
      addDaysIso(campaign.currentDate, 1),
    );
    campaign.fixtures.push(...result.nextFixtures);
  }
}

function leaguePhaseState(campaign: FootballCampaign, competition: Competition) {
  return {
    competition,
    fixtures: campaign.fixtures,
    standingsByCompetitionId: campaign.standingsByCompetitionId,
    ...(campaign.knockoutByeIdsByCompetition === undefined
      ? {}
      : { knockoutByeIdsByCompetition: campaign.knockoutByeIdsByCompetition }),
  };
}

/**
 * Multi-phase leagues: once the current phase (or knockout round) is fully played,
 * generate and date the next one from the real qualifiers / winners.
 */
function maybeAdvanceLeaguePhases(campaign: FootballCampaign): void {
  for (const competition of campaign.universe.competitions) {
    if (!isPhasedLeagueCompetition(competition)) continue;
    const plan = planLeaguePhaseAdvance(leaguePhaseState(campaign, competition));
    if (plan.kind !== "generate") continue;

    scheduleGeneratedLeagueFixtures({
      competition,
      phase: plan.phase,
      fixtures: plan.fixtures,
      existing: campaign.fixtures,
      currentDate: campaign.currentDate,
      seasonStartDate: campaign.seasonStartDate,
      seasonYear: campaign.universe.seasonYear,
    });
    campaign.fixtures.push(...plan.fixtures);
    for (const [id, rows] of Object.entries(plan.standings)) {
      if (campaign.standingsByCompetitionId[id] === undefined) {
        campaign.standingsByCompetitionId[id] = rows;
      }
    }
    if (plan.byeIds.length > 0) {
      const phaseId = plan.fixtures[0]!.competitionId;
      campaign.knockoutByeIdsByCompetition = {
        ...(campaign.knockoutByeIdsByCompetition ?? {}),
        [phaseId]: plan.byeIds,
      };
    }
    if (competition.format.kind === "roundRobin") {
      const rounds = new Set(campaign.rounds);
      for (const fixture of plan.fixtures) rounds.add(fixture.round);
      campaign.rounds = [...rounds].sort((a, b) => a - b);
      campaign.totalRounds = campaign.rounds.length;
    }
  }
}

function allCompetitionsComplete(campaign: FootballCampaign): boolean {
  const unfinished = campaign.fixtures.some((fixture) => !fixture.result);
  if (unfinished) return false;

  for (const competition of campaign.universe.competitions) {
    if (isPhasedLeagueCompetition(competition)) {
      const plan = planLeaguePhaseAdvance(leaguePhaseState(campaign, competition));
      if (plan.kind !== "complete") return false;
      continue;
    }
    if (competition.format.kind !== "knockout") continue;
    if (isPureKnockoutCalendarCompetition(competition)) {
      const steps = flattenCupKnockoutSteps(competition);
      const cupFixtures = campaign.fixtures.filter((f) =>
        isFixtureOfCompetition(f.competitionId, competition.id),
      );
      if (competition.participantIds.length >= 2 && cupFixtures.length === 0) return false;
      const maxRound = cupFixtures.length > 0 ? Math.max(...cupFixtures.map((f) => f.round)) : 0;
      if (maxRound < steps.length) return false;
      continue;
    }
    if (competition.calendar && competition.calendar.phases.length > 0) {
      const cupFixtures = campaign.fixtures.filter((f) =>
        isFixtureOfCompetition(f.competitionId, competition.id),
      );
      if (competition.participantIds.length >= 2 && cupFixtures.length === 0) return false;
      continue;
    }
    const result = advanceKnockoutAfterResults(knockoutAdvanceOptions(campaign, competition));
    if (result.nextFixtures.length > 0) return false;
    if (!result.complete && competition.participantIds.length >= 2) {
      // No fixtures at all yet should not happen mid-season; treat incomplete bracket as not done.
      const cupFixtures = campaign.fixtures.filter((f) => f.competitionId === competition.id);
      if (cupFixtures.length === 0) return false;
    }
  }
  return true;
}

/** End-of-season reputation, budgets, aging. Idempotent only when phase is playing and rounds done. */
export function finishFootballSeason(campaign: FootballCampaign): FootballCampaign {
  if (campaign.phase === "ended") return campaign;

  const pack = createFootballSportPack();
  for (const competition of campaign.universe.competitions) {
    if (competition.format.kind !== "roundRobin") continue;
    const tableKey = primaryPhaseStandingsIdFor(competition, campaign.standingsByCompetitionId);
    const rows =
      campaign.standingsByCompetitionId[tableKey] ??
      campaign.standingsByCompetitionId[competition.id];
    if (!rows) continue;
    const sorted = sortStandings({
      standings: rows,
      tieBreakers: pack.competitionRules.tieBreakers,
      points: pack.competitionRules.points,
      fixtures: campaign.fixtures.filter((f) =>
        tableKey === competition.id
          ? isFixtureOfCompetition(f.competitionId, competition.id)
          : f.competitionId === tableKey,
      ),
    });
    campaign.standingsByCompetitionId[tableKey] = sorted;
    if (tableKey !== competition.id) {
      campaign.standingsByCompetitionId[competition.id] = sorted.map((row) => ({ ...row }));
    }

    // Reputation only from the primary league table.
    if (competition.id !== primaryLeague(campaign.universe).id) continue;

    const midpoint = (sorted.length - 1) / 2;
    for (let index = 0; index < sorted.length; index += 1) {
      const row = sorted[index];
      if (!row) continue;
      const participant = campaign.universe.participants.find(
        (entry) => entry.id === row.participantId,
      );
      if (!participant) continue;
      const delta = Math.round((midpoint - index) * 35);
      participant.reputation = Math.min(10_000, Math.max(1_000, participant.reputation + delta));
      participant.finances.transferBudget = Math.max(
        50_000,
        Math.round(participant.reputation * 25 + participant.finances.balance * 0.08),
      );
      participant.finances.wageBudget = Math.max(40_000, Math.round(participant.reputation * 12));
    }
  }

  const seasonRng = createRng(campaign.rngState);
  const nextYear = campaign.universe.seasonYear + 1;
  for (const athleteId of Object.keys(campaign.universe.athletes)) {
    const athlete = campaign.universe.athletes[athleteId];
    if (!athlete) continue;
    campaign.universe.athletes[athleteId] = developAthlete(athlete, nextYear, seasonRng);
  }
  campaign.universe.seasonYear = nextYear;
  campaign.rngState = seasonRng.state();
  campaign.phase = "ended";
  return campaign;
}

function emptyStandingsMap(competitions: readonly Competition[]): Record<string, StandingRow[]> {
  const map: Record<string, StandingRow[]> = {};
  for (const competition of competitions) {
    if (competition.format.kind === "roundRobin") {
      map[competition.id] = createEmptyStandings(competition.participantIds);
    }
  }
  return map;
}

/** Participant ids appearing in fixtures, keyed by fixture competition id. */
function fixtureParticipantsByCompetitionId(
  fixtures: readonly Pick<Fixture, "competitionId" | "participantIds">[],
): Map<string, Set<string>> {
  const byCompetition = new Map<string, Set<string>>();
  for (const fixture of fixtures) {
    const set = byCompetition.get(fixture.competitionId) ?? new Set<string>();
    for (const id of fixture.participantIds) set.add(id);
    byCompetition.set(fixture.competitionId, set);
  }
  return byCompetition;
}

/**
 * Drops rows from phase-specific standings (`__PHASE__` ids) for clubs that have no
 * fixture in that phase/group. Repairs saves created when every phase/group table
 * was seeded with all of the base competition's participants.
 */
export function restrictPhaseStandingsToFixtures(
  standingsByCompetitionId: Record<string, StandingRow[]>,
  fixtures: readonly Pick<Fixture, "competitionId" | "participantIds">[],
): Record<string, StandingRow[]> {
  const participantsByCompetitionId = fixtureParticipantsByCompetitionId(fixtures);
  const result: Record<string, StandingRow[]> = {};
  for (const [id, rows] of Object.entries(standingsByCompetitionId)) {
    const playing = participantsByCompetitionId.get(id);
    if (id.includes("__PHASE__") && playing) {
      result[id] = rows.filter((row) => playing.has(row.participantId));
    } else {
      result[id] = rows;
    }
  }
  return result;
}

/** Build standings map including phase-specific competition IDs from fixtures. */
function buildStandingsMap(
  competitions: readonly Competition[],
  fixtures: readonly Fixture[],
): Record<string, StandingRow[]> {
  const map = emptyStandingsMap(competitions);

  // Extract all unique competition IDs from fixtures (including phase-specific ones)
  const fixtureCompetitionIds = new Set<string>();
  for (const fixture of fixtures) {
    fixtureCompetitionIds.add(fixture.competitionId);
  }

  const participantsByCompetitionId = fixtureParticipantsByCompetitionId(fixtures);

  // Create standings ONLY for phase-specific competition IDs (not legacy knockout cups)
  for (const compId of fixtureCompetitionIds) {
    if (map[compId] === undefined && compId.includes("__PHASE__")) {
      // Find the base competition to get participant IDs
      // Phase-specific IDs use format: {baseId}__PHASE__{phaseName}[__GROUP__{n}]
      const baseCompetition = competitions.find((c) => compId.startsWith(`${c.id}__PHASE__`));
      if (baseCompetition) {
        // Skip pure knockout phases (no points table needed; avoids failing when bracket byes advance)
        const phaseName = (compId.split("__PHASE__")[1] ?? "").replace(/__GROUP__\d+$/, "");
        const phaseCfg = baseCompetition.calendar?.phases.find((p) => p.name === phaseName);
        if (phaseCfg?.format === "knockout" || phaseCfg?.format === "single_match") {
          continue;
        }
        // Only the clubs that actually play in this phase/group belong in its table
        // (e.g. one group out of 16), kept in the base competition's order.
        const playing = participantsByCompetitionId.get(compId) ?? new Set<string>();
        const ordered = baseCompetition.participantIds.filter((id) => playing.has(id));
        const extras = [...playing]
          .filter((id) => !baseCompetition.participantIds.includes(id as ParticipantId))
          .map((id) => id as ParticipantId);
        map[compId] = createEmptyStandings([...ordered, ...extras]);
      }
    }
  }

  // Also ensure round-robin base competition IDs have standings (for primaryStandings lookup)
  // Pure knockout cups do not maintain a points table.
  for (const competition of competitions) {
    if (competition.format.kind === "roundRobin" && map[competition.id] === undefined) {
      map[competition.id] = createEmptyStandings(competition.participantIds);
    }
  }

  return map;
}

/** Progress phases while assembling a new campaign season. */
export type CampaignInitProgressPhase =
  | "building_universe"
  | "transfer_window"
  | "building_schedule"
  | "simulating_history"
  | "finalizing";

export interface CampaignInitProgressEvent {
  phase: CampaignInitProgressPhase;
  current: number;
  total: number;
  /** Month reached by the history simulation, 1–12. */
  historyMonth?: number;
  /** Year reached by the history simulation. */
  historyYear?: number;
  /** Year in which the simulated history season begins. */
  historySeasonYear?: number;
  /** Season being simulated within the history, starting at 1. */
  historySeason?: number;
  historySeasonCount?: number;
  /** Completed share of the history simulation, from 0 to 1. */
  historyFraction?: number;
}

const CAMPAIGN_INIT_TOTAL_STEPS = 4;

function reportCampaignInitProgress(
  onProgress: ((event: CampaignInitProgressEvent) => void) | undefined,
  phase: CampaignInitProgressPhase,
  current: number,
): void {
  onProgress?.({ phase, current, total: CAMPAIGN_INIT_TOTAL_STEPS });
}

/**
 * Creates a pausable campaign: summer window done, fixtures scheduled, round 1 ready.
 */
export function createFootballCampaignFromUniverse(
  universe: FootballUniverse,
  seasonSeed: number,
  options: {
    seed: number;
    teams: number;
    managedClubId?: string;
    linkBindings?: LinkBinding[];
    feederBridges?: DataPackFeederBridge[];
    onProgress?: (event: CampaignInitProgressEvent) => void;
  },
): FootballCampaign {
  reportCampaignInitProgress(options.onProgress, "transfer_window", 2);
  const seasonRng = createRng(seasonSeed);
  const marketEvents: MarketEvent[] = [
    ...runFootballTransferWindow(universe, seasonRng, { maxTransfers: 10 }),
  ];

  reportCampaignInitProgress(options.onProgress, "building_schedule", 3);
  const schedule = buildSeasonSchedule(universe.competitions, universe.seasonYear);
  const standingsByCompetitionId = buildStandingsMap(universe.competitions, schedule.fixtures);
  const rounds = schedule.leagueRounds;
  const nextRound = rounds[0] ?? 1;

  const managedClubId = options.managedClubId;
  if (managedClubId && !universe.participants.some((p) => p.id === managedClubId)) {
    throw new Error(`managedClubId "${managedClubId}" is not in the universe`);
  }

  reportCampaignInitProgress(options.onProgress, "finalizing", 4);
  return {
    universe,
    fixtures: schedule.fixtures,
    standingsByCompetitionId,
    marketEvents,
    financeLedger: seedOpeningFinanceLedger(universe.participants, schedule.seasonStartDate),
    seed: options.seed,
    seasonSeed,
    teams: options.teams,
    nextRound,
    totalRounds: rounds.length,
    winterRound: schedule.winterRound,
    winterDone: false,
    phase: schedule.fixtures.length === 0 ? "ended" : "playing",
    rngState: seasonRng.state(),
    rounds,
    currentDate: schedule.seasonStartDate,
    seasonStartDate: schedule.seasonStartDate,
    winterDate: schedule.winterDate,
    ...(managedClubId === undefined ? {} : { managedClubId }),
    lineupByClubId: {},
    benchByClubId: {},
    tacticsAxesByClubId: {},
    knockoutByeIdsByCompetition: schedule.knockoutByeIdsByCompetition,
    ...(options.linkBindings !== undefined
      ? {
          linkBindings: options.linkBindings.map((b) => ({
            ...b,
            resolvedTeamIds: [...b.resolvedTeamIds],
          })),
        }
      : {}),
    ...(options.feederBridges !== undefined && options.feederBridges.length > 0
      ? { feederBridges: options.feederBridges.map((b) => ({ ...b })) }
      : {}),
  };
}

function applyStrategyOverrides(
  universe: FootballUniverse,
  strategyByClubId?: Readonly<Record<string, string>>,
): void {
  if (!strategyByClubId) return;
  for (const participant of universe.participants) {
    const strategy = strategyByClubId[participant.id];
    if (strategy) participant.defaultStrategyId = strategy;
  }
}

export function createFootballCampaign(
  options: RunSeasonOptions & {
    onProgress?: (event: CampaignInitProgressEvent) => void;
  },
): FootballCampaign {
  const teams = options.teams ?? 20;
  const seasonYear = options.seasonYear ?? 2027;
  reportCampaignInitProgress(options.onProgress, "building_universe", 1);
  const rng = createRng(options.seed);
  const universe = generateFootballUniverse(rng, { teamCount: teams, seasonYear });
  applyStrategyOverrides(universe, options.strategyByClubId);
  const seasonSeed = (options.seed + 17) >>> 0;
  return createFootballCampaignFromUniverse(universe, seasonSeed, {
    seed: options.seed,
    teams,
    ...(options.managedClubId === undefined ? {} : { managedClubId: options.managedClubId }),
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
  });
}

/** Starts a campaign from a validated football Data Pack (observer or manager). */
export function createFootballCampaignFromDataPack(
  pack: DataPack,
  options: {
    seed: number;
    seasonYear?: number;
    strategyByClubId?: Readonly<Record<string, string>>;
    managedClubId?: string;
    linkBindings?: LinkBinding[];
    feederBridges?: DataPackFeederBridge[];
    onProgress?: (event: CampaignInitProgressEvent) => void;
  },
): FootballCampaign {
  reportCampaignInitProgress(options.onProgress, "building_universe", 1);
  const universe = footballUniverseFromDataPack(pack, {
    seasonYear: options.seasonYear ?? 2027,
  });
  applyStrategyOverrides(universe, options.strategyByClubId);
  const seasonSeed = (options.seed + 17) >>> 0;
  const feederBridges = options.feederBridges ?? pack.manifest.feederBridges;
  return createFootballCampaignFromUniverse(universe, seasonSeed, {
    seed: options.seed,
    teams: universe.participants.length,
    ...(options.managedClubId === undefined ? {} : { managedClubId: options.managedClubId }),
    ...(options.linkBindings === undefined ? {} : { linkBindings: options.linkBindings }),
    ...(feederBridges !== undefined && feederBridges.length > 0
      ? { feederBridges: [...feederBridges] }
      : {}),
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
  });
}

/** Starts a campaign from a resolved multi-pack universe, preserving `linkBindings` for future seasons. */
export function createFootballCampaignFromResolvedPacks(
  resolved: ResolvedPacksResult,
  options: {
    seed: number;
    seasonYear?: number;
    strategyByClubId?: Readonly<Record<string, string>>;
    managedClubId?: string;
    onProgress?: (event: CampaignInitProgressEvent) => void;
  },
): FootballCampaign {
  if (!resolved.ok || !resolved.mergedPack) {
    throw new Error(
      resolved.errors.map((e) => e.message).join("; ") || "Resolved packs bundle is not playable",
    );
  }
  return createFootballCampaignFromDataPack(resolved.mergedPack, {
    ...options,
    linkBindings: resolved.linkBindings,
  });
}

/** Persist a preferred XI for a club (manager mode). */
export function setFootballClubLineup(
  campaign: FootballCampaign,
  clubId: string,
  slots: readonly FootballLineupSlot[],
): { ok: true } | { ok: false; reason: string } {
  const club = campaign.universe.participants.find((participant) => participant.id === clubId);
  if (!club) return { ok: false, reason: `club not found: ${clubId}` };
  if (campaign.managedClubId && clubId !== campaign.managedClubId) {
    return { ok: false, reason: "can only edit the managed club lineup" };
  }
  const validated = validateFootballLineup(club, campaign.universe.athletes, slots);
  if (!validated.ok) return validated;
  const map = { ...(campaign.lineupByClubId ?? {}) };
  map[clubId] = validated.slots;
  campaign.lineupByClubId = map;

  // Drop any bench players who just entered the XI.
  const startingIds = new Set(
    validated.slots.map((slot) => slot.athleteId).filter((id) => Boolean(id)),
  );
  const bench = campaign.benchByClubId?.[clubId];
  if (bench && bench.length > 0) {
    const nextBench = bench.filter((id) => !startingIds.has(id));
    const benchMap = { ...(campaign.benchByClubId ?? {}) };
    benchMap[clubId] = nextBench;
    campaign.benchByClubId = benchMap;
  }
  return { ok: true };
}

/** Persist strategy preset + full tactic axes for a club (manager mode). */
export function setFootballClubTactics(
  campaign: FootballCampaign,
  clubId: string,
  strategyId: string,
  axes: FootballTacticsAxesOverride,
): { ok: true } | { ok: false; reason: string } {
  const club = campaign.universe.participants.find((participant) => participant.id === clubId);
  if (!club) return { ok: false, reason: `club not found: ${clubId}` };
  if (campaign.managedClubId && clubId !== campaign.managedClubId) {
    return { ok: false, reason: "can only edit the managed club tactics" };
  }
  club.defaultStrategyId = strategyId;
  const resolved = resolveClubTactics(strategyId, axes);
  const map = { ...(campaign.tacticsAxesByClubId ?? {}) };
  map[clubId] = { ...resolved };
  campaign.tacticsAxesByClubId = map;
  return { ok: true };
}

/** Persist a named matchday bench for a club (manager mode). */
export function setFootballClubBench(
  campaign: FootballCampaign,
  clubId: string,
  athleteIds: readonly string[],
): { ok: true } | { ok: false; reason: string } {
  const club = campaign.universe.participants.find((participant) => participant.id === clubId);
  if (!club) return { ok: false, reason: `club not found: ${clubId}` };
  if (campaign.managedClubId && clubId !== campaign.managedClubId) {
    return { ok: false, reason: "can only edit the managed club bench" };
  }
  const starting =
    campaign.lineupByClubId?.[clubId] ?? preferredSlotsFromAutoXi(club, campaign.universe.athletes);
  const startingIds = new Set(starting.map((slot) => slot.athleteId).filter((id) => Boolean(id)));
  const validated = validateFootballBench(
    club,
    campaign.universe.athletes,
    athleteIds,
    startingIds,
  );
  if (!validated.ok) return validated;
  const map = { ...(campaign.benchByClubId ?? {}) };
  map[clubId] = validated.athleteIds;
  campaign.benchByClubId = map;
  return { ok: true };
}

/**
 * Advance calendar days until the managed club's next fixture day is played, then pause.
 */
export function advanceToManagedMatchday(campaign: FootballCampaign): FootballCampaign {
  if (!campaign.managedClubId) {
    throw new Error("advanceToManagedMatchday requires managedClubId");
  }
  if (campaign.phase === "ended") return campaign;

  const clubId = campaign.managedClubId;
  let guard = 0;
  while (campaign.phase === "playing" && guard < 500) {
    guard += 1;
    const day = campaign.currentDate;
    const managedToday = campaign.fixtures.some(
      (fixture) =>
        fixture.scheduledOn === day &&
        !fixture.result &&
        fixture.participantIds.some((id) => id === clubId),
    );
    advanceFootballDay(campaign);
    if (managedToday) break;

    const remaining = campaign.fixtures.some(
      (fixture) => !fixture.result && fixture.participantIds.some((id) => id === clubId),
    );
    if (!remaining) break;
  }
  return campaign;
}

/**
 * Advances one calendar day: daily recovery, optional winter window,
 * fixtures scheduled for `currentDate`, then bump the clock.
 */
export function advanceFootballDay(campaign: FootballCampaign): FootballCampaign {
  if (campaign.phase === "ended") return campaign;

  applyDailyRecovery(campaign);

  const seasonRng = createRng(campaign.rngState);

  if (!campaign.winterDone && campaign.currentDate === campaign.winterDate) {
    const winterEvents = runFootballTransferWindow(campaign.universe, seasonRng, {
      maxTransfers: 6,
    });
    campaign.marketEvents.push(...winterEvents);
    recordMarketTransferEvents(
      campaign.financeLedger,
      campaign.universe.participants,
      winterEvents,
      campaign.currentDate,
    );
    campaign.winterDone = true;
  }

  const todays = campaign.fixtures.filter(
    (fixture) => fixture.scheduledOn === campaign.currentDate && !fixture.result,
  );
  for (const fixture of todays) {
    simulateFixture(campaign, fixture);
  }

  maybeAdvanceKnockouts(campaign);
  maybeAdvanceLeaguePhases(campaign);

  campaign.rngState = seasonRng.state();
  syncNextRoundFromResults(campaign);

  if (allCompetitionsComplete(campaign)) {
    return finishFootballSeason(campaign);
  }

  campaign.currentDate = addDaysIso(campaign.currentDate, 1);
  return campaign;
}

/** Advance up to `count` calendar days (or until the season ends). */
export function advanceFootballDays(campaign: FootballCampaign, count: number): FootballCampaign {
  const n = Math.max(0, Math.floor(count));
  for (let i = 0; i < n; i += 1) {
    if (campaign.phase === "ended") break;
    advanceFootballDay(campaign);
  }
  return campaign;
}

/**
 * Compatibility shortcut: play the next chronological match day in one step
 * (all unfinished fixtures on the earliest scheduledOn >= currentDate).
 */
export function advanceFootballMatchday(campaign: FootballCampaign): FootballCampaign {
  if (campaign.phase === "ended") return campaign;

  const unfinishedDates = campaign.fixtures
    .filter(
      (fixture) =>
        !fixture.result && fixture.scheduledOn && fixture.scheduledOn >= campaign.currentDate,
    )
    .map((fixture) => fixture.scheduledOn!)
    .sort();
  const nextDate = unfinishedDates[0];

  if (!nextDate) {
    maybeAdvanceKnockouts(campaign);
    maybeAdvanceLeaguePhases(campaign);
    if (allCompetitionsComplete(campaign)) return finishFootballSeason(campaign);
    // No future matchdays but there are unfinished fixtures (past dates).
    // Advance one day to process them or continue simulation.
    return advanceFootballDay(campaign);
  }

  // Jump clock to that day and play it via the day path (recovery + winter).
  while (campaign.currentDate < nextDate && campaign.phase === "playing") {
    // Fast-forward empty days with recovery only (no fixtures).
    applyDailyRecovery(campaign);
    const seasonRng = createRng(campaign.rngState);
    if (!campaign.winterDone && campaign.currentDate === campaign.winterDate) {
      const winterEvents = runFootballTransferWindow(campaign.universe, seasonRng, {
        maxTransfers: 6,
      });
      campaign.marketEvents.push(...winterEvents);
      recordMarketTransferEvents(
        campaign.financeLedger,
        campaign.universe.participants,
        winterEvents,
        campaign.currentDate,
      );
      campaign.winterDone = true;
    }
    campaign.rngState = seasonRng.state();
    campaign.currentDate = addDaysIso(campaign.currentDate, 1);
  }

  return advanceFootballDay(campaign);
}

/** Advance up to `count` matchdays (or until the season ends). */
export function advanceFootballMatchdays(
  campaign: FootballCampaign,
  count: number,
): FootballCampaign {
  const n = Math.max(0, Math.floor(count));
  for (let i = 0; i < n; i += 1) {
    if (campaign.phase === "ended") break;
    advanceFootballMatchday(campaign);
  }
  return campaign;
}

/** Play the remaining schedule through end-of-season (matchday path for determinism). */
export function playFootballCampaignToEnd(campaign: FootballCampaign): FootballCampaign {
  let guard = 0;
  while (campaign.phase !== "ended" && guard < 5_000) {
    advanceFootballMatchday(campaign);
    guard += 1;
  }
  if (campaign.phase !== "ended") {
    finishFootballSeason(campaign);
  }
  return campaign;
}

/** Play remaining days through end-of-season (calendar path used by desktop). */
export function playFootballCampaignToEndByDay(campaign: FootballCampaign): FootballCampaign {
  let guard = 0;
  const last = lastScheduledDate(campaign.fixtures);
  const maxDays = last
    ? Math.max(400, campaign.totalRounds * 14 + 60)
    : campaign.totalRounds * 14 + 60;
  while (campaign.phase !== "ended" && guard < maxDays) {
    advanceFootballDay(campaign);
    guard += 1;
  }
  if (campaign.phase !== "ended") {
    finishFootballSeason(campaign);
  }
  return campaign;
}

function applyPyramidPromotionRelegation(leagues: Competition[], campaign: FootballCampaign): void {
  const sorted = [...leagues].sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99));
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const upper = sorted[index]!;
    const lower = sorted[index + 1]!;
    if ((lower.tier ?? 0) !== (upper.tier ?? 0) + 1) continue;

    const slots = upper.relegationSlots ?? lower.promotionSlots ?? 0;
    if (slots <= 0) continue;

    const upperKey = primaryPhaseStandingsIdFor(upper, campaign.standingsByCompetitionId);
    const lowerKey = primaryPhaseStandingsIdFor(lower, campaign.standingsByCompetitionId);
    const upperTable = sortedStandingsFor(
      campaign.standingsByCompetitionId[upperKey] ??
        campaign.standingsByCompetitionId[upper.id] ??
        createEmptyStandings(upper.participantIds),
      campaign.fixtures,
      upperKey,
    );
    const lowerTable = sortedStandingsFor(
      campaign.standingsByCompetitionId[lowerKey] ??
        campaign.standingsByCompetitionId[lower.id] ??
        createEmptyStandings(lower.participantIds),
      campaign.fixtures,
      lowerKey,
    );

    const relegated = upperTable.slice(-slots).map((row) => row.participantId);
    const promoted = lowerTable.slice(0, slots).map((row) => row.participantId);
    if (relegated.length === 0 || promoted.length === 0) continue;

    const upperSet = new Set(upper.participantIds.map(String));
    const lowerSet = new Set(lower.participantIds.map(String));
    for (const id of relegated) {
      upperSet.delete(id);
      lowerSet.add(id);
    }
    for (const id of promoted) {
      lowerSet.delete(id);
      upperSet.add(id);
    }
    upper.participantIds = [...upperSet] as ParticipantId[];
    lower.participantIds = [...lowerSet] as ParticipantId[];
  }
}

/** Apply promotion/relegation independently inside each competition pyramid (`pyramidId`). */
export function applyPromotionRelegation(
  universe: FootballUniverse,
  campaign: FootballCampaign,
): void {
  const leagues = universe.competitions.filter((c) => c.format.kind === "roundRobin");
  const leaguesByPyramid = new Map<string, Competition[]>();
  for (const league of leagues) {
    const key = league.pyramidId ?? "__default__";
    const group = leaguesByPyramid.get(key) ?? [];
    group.push(league);
    leaguesByPyramid.set(key, group);
  }

  for (const pyramidLeagues of leaguesByPyramid.values()) {
    applyPyramidPromotionRelegation(pyramidLeagues, campaign);
  }

  const linkedCompIds = new Set((campaign.linkBindings ?? []).map((b) => b.competitionId));
  const leagueClubsByPyramid = new Map<string, Set<string>>();
  for (const [key, pyramidLeagues] of leaguesByPyramid) {
    const ids = new Set<string>();
    for (const league of pyramidLeagues) {
      for (const id of league.participantIds) ids.add(id);
    }
    leagueClubsByPyramid.set(key, ids);
  }

  for (const competition of universe.competitions) {
    if (competition.format.kind !== "knockout") continue;
    if (linkedCompIds.has(competition.id)) continue;

    if (competition.pyramidId !== undefined) {
      const samePyramidClubs = leagueClubsByPyramid.get(competition.pyramidId);
      if (samePyramidClubs && samePyramidClubs.size > 0) {
        competition.participantIds = universe.participants
          .map((p) => p.id)
          .filter((id) => samePyramidClubs.has(id));
      }
      continue;
    }

    const allLeagueClubs = new Set<string>();
    for (const set of leagueClubsByPyramid.values()) {
      for (const id of set) allLeagueClubs.add(id);
    }
    competition.participantIds = universe.participants
      .map((p) => p.id)
      .filter((id) => allLeagueClubs.size === 0 || allLeagueClubs.has(id));
  }
}

function findCompletedCupWinner(
  compId: string,
  fixtures: readonly Fixture[],
): ParticipantId | undefined {
  const played = fixtures
    .filter(
      (f) =>
        isFixtureOfCompetition(f.competitionId, compId) &&
        f.result?.winner &&
        f.result.winner !== "draw",
    )
    .sort((a, b) => {
      if (b.round !== a.round) return b.round - a.round;
      return (b.scheduledOn ?? "").localeCompare(a.scheduledOn ?? "");
    });
  const finalWinner = played[0]?.result?.winner;
  return finalWinner && finalWinner !== "draw" ? finalWinner : undefined;
}

function locateSourceCompetition(
  universe: FootballUniverse,
  binding: LinkBinding,
): Competition | undefined {
  if (binding.source.competitionId) {
    const targetId = binding.source.competitionId;
    const direct = universe.competitions.find(
      (c) => c.id === targetId || c.id.endsWith(`:${targetId}`),
    );
    if (direct) return direct;
  }

  const scopedMatches = universe.competitions.filter((c) => {
    if (binding.targetType && c.pyramidId === `${binding.targetType}:${binding.targetScope}`) {
      return true;
    }
    if (c.pyramidId?.endsWith(`:${binding.targetScope}`)) return true;
    return (
      c.regionId === binding.targetScope ||
      c.countryId === binding.targetScope ||
      c.territoryId === binding.targetScope
    );
  });
  if (scopedMatches.length === 0) return undefined;

  if (binding.source.kind === "cupWinner") {
    const cup = scopedMatches.find((c) => c.format.kind === "knockout");
    if (cup) return cup;
  }
  const leagues = scopedMatches
    .filter((c) => c.format.kind === "roundRobin")
    .sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99));
  return leagues[0] ?? scopedMatches[0];
}

function extractBindingCandidatesForNextSeason(
  universe: FootballUniverse,
  campaign: FootballCampaign,
  binding: LinkBinding,
): ParticipantId[] {
  const sourceComp = locateSourceCompetition(universe, binding);
  if (!sourceComp) return [];

  if (binding.source.kind === "cupWinner") {
    const winner = findCompletedCupWinner(sourceComp.id, campaign.fixtures);
    if (winner) return [winner];
  }

  if (sourceComp.format.kind === "knockout") {
    const winner = findCompletedCupWinner(sourceComp.id, campaign.fixtures);
    return winner ? [winner] : [...sourceComp.participantIds];
  }

  const standingsKey = primaryPhaseStandingsIdFor(sourceComp, campaign.standingsByCompetitionId);
  const rawTable =
    campaign.standingsByCompetitionId[standingsKey] ??
    campaign.standingsByCompetitionId[sourceComp.id] ??
    createEmptyStandings(sourceComp.participantIds);
  const sorted = sortedStandingsFor(rawTable, campaign.fixtures, standingsKey);

  if (binding.source.kind === "champion") {
    const first = sorted[0]?.participantId;
    return first ? [first] : [];
  }

  const offset = binding.source.kind === "ranking" ? (binding.source.offset ?? 0) : 0;
  return sorted.slice(offset).map((row) => row.participantId);
}

/**
 * Updates inter-module competition participants from completed Season N standings/winners
 * using the `LinkBinding[]` topological order preserved on the campaign.
 */
function refreshLinkedCompetitionsForNextSeason(
  universe: FootballUniverse,
  campaign: FootballCampaign,
): void {
  const bindings = campaign.linkBindings;
  if (!bindings || bindings.length === 0) return;

  const byTargetComp = new Map<string, LinkBinding[]>();
  for (const binding of bindings) {
    const list = byTargetComp.get(binding.competitionId) ?? [];
    list.push(binding);
    byTargetComp.set(binding.competitionId, list);
  }

  for (const [compId, compBindings] of byTargetComp) {
    const targetComp = universe.competitions.find((c) => c.id === compId);
    if (!targetComp) continue;

    const prevLinkedIds = new Set(compBindings.flatMap((b) => b.resolvedTeamIds));
    const baseParticipants = targetComp.participantIds.filter((id) => !prevLinkedIds.has(id));
    const nextIds: ParticipantId[] = [...baseParticipants];
    const taken = new Set<string>(baseParticipants);

    for (const binding of compBindings) {
      if (binding.resolution === "fallback") {
        const kept: ParticipantId[] = [];
        for (const id of binding.resolvedTeamIds) {
          if (taken.has(id)) continue;
          taken.add(id);
          kept.push(id as ParticipantId);
        }
        nextIds.push(...kept);
        continue;
      }

      const candidates = extractBindingCandidatesForNextSeason(universe, campaign, binding);
      const picked: ParticipantId[] = [];
      for (const id of candidates) {
        if (picked.length >= binding.slots) break;
        if (taken.has(id)) continue;
        taken.add(id);
        picked.push(id);
      }
      if (picked.length < binding.slots) {
        for (const prevId of binding.resolvedTeamIds) {
          if (picked.length >= binding.slots) break;
          if (taken.has(prevId)) continue;
          taken.add(prevId);
          picked.push(prevId as ParticipantId);
        }
      }

      binding.resolvedTeamIds = picked.map(String);
      nextIds.push(...picked);
    }

    targetComp.participantIds = nextIds;
  }
}

/**
 * Starts the next season after `phase === "ended"`: promo/relegation, inter-module links,
 * new fixtures, summer window, calendar reset. Keeps managed club, lineups, finances, and squads.
 */
export function startNextFootballSeason(campaign: FootballCampaign): FootballCampaign {
  if (campaign.phase !== "ended") {
    throw new Error('startNextFootballSeason requires phase === "ended"');
  }

  applyPromotionRelegation(campaign.universe, campaign);
  applyRegionalFeederBridges(campaign);
  refreshLinkedCompetitionsForNextSeason(campaign.universe, campaign);

  const seasonSeed = (campaign.seasonSeed + 1_000_003) >>> 0;
  const seasonRng = createRng(seasonSeed);
  const summerEvents = runFootballTransferWindow(campaign.universe, seasonRng, {
    maxTransfers: 10,
  });

  const schedule = buildSeasonSchedule(
    campaign.universe.competitions,
    campaign.universe.seasonYear,
  );

  campaign.fixtures = schedule.fixtures;
  campaign.standingsByCompetitionId = buildStandingsMap(
    campaign.universe.competitions,
    schedule.fixtures,
  );
  campaign.marketEvents = [...campaign.marketEvents, ...summerEvents];
  if (!campaign.financeLedger) campaign.financeLedger = [];
  recordMarketTransferEvents(
    campaign.financeLedger,
    campaign.universe.participants,
    summerEvents,
    schedule.seasonStartDate,
  );
  campaign.financeLedger.push(
    ...seedOpeningFinanceLedger(campaign.universe.participants, schedule.seasonStartDate),
  );
  campaign.seasonSeed = seasonSeed;
  campaign.rounds = schedule.leagueRounds;
  campaign.nextRound = schedule.leagueRounds[0] ?? 1;
  campaign.totalRounds = schedule.leagueRounds.length;
  campaign.winterRound = schedule.winterRound;
  campaign.winterDone = false;
  campaign.phase = schedule.fixtures.length === 0 ? "ended" : "playing";
  campaign.rngState = seasonRng.state();
  campaign.currentDate = schedule.seasonStartDate;
  campaign.seasonStartDate = schedule.seasonStartDate;
  campaign.winterDate = schedule.winterDate;
  campaign.knockoutByeIdsByCompetition = schedule.knockoutByeIdsByCompetition;
  return campaign;
}

/** Simulates one league season on an existing universe and ages the squad afterward. */
export function simulateFootballSeason(universe: FootballUniverse, seed: number): SeasonResult {
  const campaign = createFootballCampaignFromUniverse(universe, seed, {
    seed,
    teams: universe.participants.length,
  });
  playFootballCampaignToEnd(campaign);
  // Carry promo/relegation into the shared universe for multi-season CLI runs.
  if (campaign.phase === "ended") {
    applyPromotionRelegation(universe, campaign);
    // Sync competition participant lists onto the caller's universe object.
    universe.competitions = campaign.universe.competitions;
    universe.seasonYear = campaign.universe.seasonYear;
    universe.participants = campaign.universe.participants;
    universe.athletes = campaign.universe.athletes;
  }
  return campaignToSeasonResult(campaign);
}

export function runFootballSeason(options: RunSeasonOptions): SeasonResult {
  const campaign = createFootballCampaign(options);
  playFootballCampaignToEnd(campaign);
  return campaignToSeasonResult(campaign);
}

export interface MultiSeasonReport {
  seasons: number;
  finalStandings: StandingRow[];
  /** Full last-season snapshot (for saves / inspection). */
  lastSeason: SeasonResult;
  averageCurrentAbilitySeries: number[];
  championIds: string[];
  elapsedMs: number;
  nameById: Record<string, string>;
  marketEventCount: number;
}

/** Runs consecutive seasons on one universe (aging + promo/relegation carry over). */
export function runFootballSeasons(options: {
  seed: number;
  teams?: number;
  seasons: number;
  seasonYear?: number;
}): MultiSeasonReport {
  const started = Date.now();
  const teams = options.teams ?? 20;
  const seasonYear = options.seasonYear ?? 2027;
  const rng = createRng(options.seed);
  const universe = generateFootballUniverse(rng, { teamCount: teams, seasonYear });

  const averageCurrentAbilitySeries: number[] = [];
  const championIds: string[] = [];
  let marketEventCount = 0;
  let last: SeasonResult | undefined;

  const campaign = createFootballCampaignFromUniverse(universe, (options.seed + 17) >>> 0, {
    seed: options.seed,
    teams,
  });

  for (let i = 0; i < options.seasons; i += 1) {
    if (i > 0) {
      startNextFootballSeason(campaign);
    }
    playFootballCampaignToEnd(campaign);
    last = campaignToSeasonResult(campaign);
    averageCurrentAbilitySeries.push(last.averageCurrentAbility);
    marketEventCount += last.marketEvents.length;
    const champion = last.standings[0]?.participantId;
    if (champion) championIds.push(champion);
  }

  if (!last) {
    throw new Error("seasons must be >= 1");
  }

  const nameById: Record<string, string> = {};
  for (const participant of campaign.universe.participants) {
    nameById[participant.id] = participant.name;
  }

  return {
    seasons: options.seasons,
    finalStandings: last.standings,
    lastSeason: last,
    averageCurrentAbilitySeries,
    championIds,
    elapsedMs: Date.now() - started,
    nameById,
    marketEventCount,
  };
}

export function formatStandingsTable(
  standings: readonly StandingRow[],
  nameById: Readonly<Record<string, string>>,
): string {
  return formatKernelStandingsTable(standings, nameById, {
    scoreForLabel: "GF",
    scoreAgainstLabel: "GA",
    scoreDiffLabel: "GD",
  });
}

export function footballCampaignSnapshot(campaign: FootballCampaign): SeasonResult {
  return campaignToSeasonResult(campaign);
}
