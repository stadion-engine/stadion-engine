// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Runtime progression of multi-phase league competitions (regular season → playoffs,
 * group stage → knockout, ...). Only the opening phase is scheduled when the season is
 * built; each later phase (and each later knockout round inside a phase) is generated
 * here once everything before it has been played, from the real qualifiers.
 */
import {
  createEmptyStandings,
  groupKnockoutTies,
  isKnockoutTieComplete,
  sortStandings,
  winnerOfKnockoutTie,
  type Competition,
  type CompetitionPhaseConfig,
  type Fixture,
  type ParticipantId,
  type StandingRow,
} from "@stadion-engine/kernel";
import { addDaysIso } from "./dates.js";
import {
  assignDatesInRange,
  calculatePhaseDateRanges,
  expectedPhaseEntrantCount,
  generateDirectKnockoutRoundFixtures,
  generateLeaguePhaseFixtures,
  isKnockoutPhase,
  isPhasedLeagueCompetition,
  knockoutRoundsOfPhase,
  phaseCompetitionIdFor,
  scheduleNewFixtures,
  sortedCalendarPhases,
} from "./schedule.js";
import { createFootballSportPack } from "./sport-pack.js";

export interface LeaguePhaseState {
  competition: Competition;
  /** All campaign fixtures (any competition). */
  fixtures: readonly Fixture[];
  standingsByCompetitionId: Readonly<Record<string, StandingRow[]>>;
  knockoutByeIdsByCompetition?: Readonly<Record<string, ParticipantId[]>>;
}

export type LeaguePhasePlan =
  /** Current phase/round still has unplayed fixtures. */
  | { kind: "inProgress" }
  /** Every phase is finished (or no further phase can be formed). */
  | { kind: "complete" }
  /** Next phase or knockout round is ready to be generated (fixtures are undated). */
  | {
      kind: "generate";
      phase: CompetitionPhaseConfig;
      /** True when this opens a new phase (vs. the next round of a knockout phase). */
      opensPhase: boolean;
      fixtures: Fixture[];
      byeIds: ParticipantId[];
      /** New (empty) points tables for round-robin / group phases. */
      standings: Record<string, StandingRow[]>;
    };

/** True when a fixture competition id belongs to the phase (incl. `__GROUP__N`). */
function belongsToPhase(fixtureCompetitionId: string, phaseCompetitionId: string): boolean {
  return (
    fixtureCompetitionId === phaseCompetitionId ||
    fixtureCompetitionId.startsWith(`${phaseCompetitionId}__GROUP__`)
  );
}

function sortTable(
  rows: readonly StandingRow[],
  fixtures: readonly Fixture[],
  tableId: string,
): StandingRow[] {
  const pack = createFootballSportPack();
  return sortStandings({
    standings: [...rows],
    tieBreakers: pack.competitionRules.tieBreakers,
    points: pack.competitionRules.points,
    fixtures: fixtures.filter((f) => f.competitionId === tableId),
  });
}

function compareRows(a: StandingRow, b: StandingRow): number {
  return (
    b.points - a.points ||
    b.scoreFor - b.scoreAgainst - (a.scoreFor - a.scoreAgainst) ||
    b.scoreFor - a.scoreFor ||
    a.participantId.localeCompare(b.participantId)
  );
}

/** Qualifiers (best first) of a finished round-robin phase. */
function roundRobinQualifiers(
  phaseCompetitionId: string,
  state: LeaguePhaseState,
  phaseFixtures: readonly Fixture[],
): ParticipantId[] {
  const rows = state.standingsByCompetitionId[phaseCompetitionId];
  if (rows && rows.length > 0) {
    return sortTable(rows, phaseFixtures, phaseCompetitionId).map((row) => row.participantId);
  }
  // No table (should not happen): keep fixture order.
  return [...new Set(phaseFixtures.flatMap((f) => f.participantIds))];
}

/**
 * Qualifiers (best first) of a finished group stage: the top `advancePerGroup` of every
 * group (all group winners, then all runners-up, ...), then the best of the next place
 * across groups when `bestRunnersUp` is configured.
 */
function groupStageQualifiers(
  phase: CompetitionPhaseConfig,
  state: LeaguePhaseState,
  phaseFixtures: readonly Fixture[],
): ParticipantId[] {
  const groupIds = [...new Set(phaseFixtures.map((f) => f.competitionId))].sort(
    (a, b) => Number(a.split("__GROUP__")[1] ?? 0) - Number(b.split("__GROUP__")[1] ?? 0),
  );
  const tables = groupIds.map((id) =>
    sortTable(state.standingsByCompetitionId[id] ?? [], phaseFixtures, id),
  );
  const advance = phase.groupStage?.advancePerGroup ?? 1;
  const qualifiers: ParticipantId[] = [];
  for (let place = 0; place < advance; place += 1) {
    const atPlace = tables
      .map((table) => table[place])
      .filter((row): row is StandingRow => row !== undefined)
      .sort(compareRows);
    qualifiers.push(...atPlace.map((row) => row.participantId));
  }
  const bestRunnersUp = phase.groupStage?.bestRunnersUp ?? 0;
  if (bestRunnersUp > 0) {
    const extra = tables
      .map((table) => table[advance])
      .filter((row): row is StandingRow => row !== undefined)
      .sort(compareRows)
      .slice(0, bestRunnersUp);
    qualifiers.push(...extra.map((row) => row.participantId));
  }
  return qualifiers;
}

/**
 * Decides what comes next for a multi-phase league: wait for the current phase/round,
 * generate the next knockout round / next phase from real results, or report completion.
 * Pure: does not mutate `state`.
 */
export function planLeaguePhaseAdvance(state: LeaguePhaseState): LeaguePhasePlan {
  const { competition } = state;
  const phases = sortedCalendarPhases(competition);
  if (phases.length === 0) return { kind: "complete" };

  const phaseIds = phases.map((phase) => phaseCompetitionIdFor(competition.id, phase));
  const fixturesByPhase = phaseIds.map((id) =>
    state.fixtures.filter((f) => belongsToPhase(f.competitionId, id)),
  );

  let current = -1;
  for (let i = phases.length - 1; i >= 0; i -= 1) {
    if ((fixturesByPhase[i] ?? []).length > 0) {
      current = i;
      break;
    }
  }
  if (current === -1) return { kind: "complete" };

  const phase = phases[current]!;
  const phaseId = phaseIds[current]!;
  const phaseFixtures = fixturesByPhase[current]!;
  if (phaseFixtures.some((f) => !f.result)) return { kind: "inProgress" };

  const competitionFixtures = fixturesByPhase.flat();
  const nextRoundNumber = Math.max(0, ...competitionFixtures.map((f) => f.round)) + 1;

  let qualifiers: ParticipantId[];
  if (isKnockoutPhase(phase)) {
    const roundConfigs = knockoutRoundsOfPhase(phase);
    const playedRounds = [...new Set(phaseFixtures.map((f) => f.round))].sort((a, b) => a - b);
    const lastRound = playedRounds[playedRounds.length - 1]!;
    const lastConfig = roundConfigs[Math.min(playedRounds.length, roundConfigs.length) - 1]!;
    const lastLegs: 1 | 2 = lastConfig.twoLegged ? 2 : 1;
    const ties = groupKnockoutTies(
      phaseFixtures.filter((f) => f.round === lastRound),
      lastLegs,
    );
    if (!ties.every((tie) => isKnockoutTieComplete(tie, lastLegs))) {
      return { kind: "inProgress" };
    }
    const winners = ties
      .map((tie) => winnerOfKnockoutTie(tie))
      .filter((id): id is ParticipantId => id !== undefined);
    const byes =
      playedRounds.length === 1 ? (state.knockoutByeIdsByCompetition?.[phaseId] ?? []) : [];
    const advancers = [...byes, ...winners];

    if (playedRounds.length < roundConfigs.length && advancers.length >= 2) {
      const nextConfig = roundConfigs[playedRounds.length]!;
      const fixtures = generateDirectKnockoutRoundFixtures({
        competitionId: phaseId as Fixture["competitionId"],
        participantIds: advancers,
        legs: nextConfig.twoLegged ? 2 : 1,
        round: nextRoundNumber,
        nextSerial: phaseFixtures.length,
      });
      if (fixtures.length > 0) {
        return {
          kind: "generate",
          phase,
          opensPhase: false,
          fixtures,
          byeIds: [],
          standings: {},
        };
      }
    }
    qualifiers = advancers;
  } else if (phase.format === "groups") {
    qualifiers = groupStageQualifiers(phase, state, phaseFixtures);
  } else {
    qualifiers = roundRobinQualifiers(phaseId, state, phaseFixtures);
  }

  const nextPhase = phases[current + 1];
  if (!nextPhase) return { kind: "complete" };

  const entrants =
    nextPhase.participantTeamIds && nextPhase.participantTeamIds.length > 0
      ? (nextPhase.participantTeamIds as ParticipantId[])
      : qualifiers.slice(
          0,
          expectedPhaseEntrantCount(competition, phase, nextPhase, qualifiers.length),
        );
  if (entrants.length < 2) return { kind: "complete" };

  const generated = generateLeaguePhaseFixtures(
    competition,
    nextPhase,
    entrants,
    nextRoundNumber,
    true,
  );
  if (generated.fixtures.length === 0) return { kind: "complete" };

  const standings: Record<string, StandingRow[]> = {};
  if (!isKnockoutPhase(nextPhase)) {
    for (const fixture of generated.fixtures) {
      if (standings[fixture.competitionId]) continue;
      const playing = new Set(
        generated.fixtures
          .filter((f) => f.competitionId === fixture.competitionId)
          .flatMap((f) => f.participantIds),
      );
      standings[fixture.competitionId] = createEmptyStandings(
        entrants.filter((id) => playing.has(id)),
      );
    }
  }

  return {
    kind: "generate",
    phase: nextPhase,
    opensPhase: true,
    fixtures: generated.fixtures,
    byeIds: generated.byeIds,
    standings,
  };
}

/**
 * Dates freshly generated phase fixtures: never before `currentDate + 1` (so the new phase
 * always starts after the previous one finished) nor before the phase's calendar window.
 */
export function scheduleGeneratedLeagueFixtures(options: {
  competition: Competition;
  phase: CompetitionPhaseConfig;
  fixtures: Fixture[];
  existing: readonly Fixture[];
  currentDate: string;
  seasonStartDate: string;
  seasonYear: number;
}): void {
  const { competition, phase, fixtures, existing, currentDate } = options;
  const range = competition.calendar
    ? calculatePhaseDateRanges(
        competition.calendar,
        options.seasonYear,
        options.seasonStartDate,
      ).get(phase.name)
    : undefined;
  const earliest = addDaysIso(currentDate, 1);
  const notBefore = range && range.start > earliest ? range.start : earliest;

  if (isKnockoutPhase(phase)) {
    scheduleNewFixtures(
      fixtures,
      existing,
      notBefore,
      range && range.end > notBefore ? range.end : undefined,
    );
    return;
  }

  const rounds = new Set(fixtures.map((f) => f.round)).size;
  const minimumEnd = addDaysIso(notBefore, Math.max(0, rounds - 1) * 7 + 6);
  const rangeEnd = range && range.end > minimumEnd ? range.end : minimumEnd;
  assignDatesInRange(fixtures, notBefore, rangeEnd, existing, fixtures, false);
}

/**
 * Drops not-yet-started fixtures of later phases / knockout rounds that were pre-generated
 * (with placeholder clubs) before the phase or round preceding them was finished — the
 * schedule built by older versions. They are regenerated from real results at runtime.
 * Returns the fixtures and standings to keep.
 */
export function pruneUnstartedLeaguePhases(
  competitions: readonly Competition[],
  fixtures: readonly Fixture[],
  standingsByCompetitionId: Readonly<Record<string, StandingRow[]>>,
): {
  fixtures: Fixture[];
  standingsByCompetitionId: Record<string, StandingRow[]>;
  pruned: number;
} {
  const drop = new Set<Fixture>();
  const droppedTables = new Set<string>();

  for (const competition of competitions) {
    // Pure cups already progress round by round (see advanceCalendarCupStep).
    if (!isPhasedLeagueCompetition(competition)) continue;
    const phases = sortedCalendarPhases(competition);

    // Ordered "steps": every non-knockout phase is one step; knockout phases contribute
    // one step per generated round.
    const steps: Fixture[][] = [];
    for (const phase of phases) {
      const phaseId = phaseCompetitionIdFor(competition.id, phase);
      const phaseFixtures = fixtures.filter((f) => belongsToPhase(f.competitionId, phaseId));
      if (phaseFixtures.length === 0) continue;
      if (isKnockoutPhase(phase)) {
        const rounds = [...new Set(phaseFixtures.map((f) => f.round))].sort((a, b) => a - b);
        for (const round of rounds) steps.push(phaseFixtures.filter((f) => f.round === round));
      } else {
        steps.push(phaseFixtures);
      }
    }

    const firstUnfinished = steps.findIndex((step) => step.some((f) => !f.result));
    if (firstUnfinished === -1) continue;
    for (let i = firstUnfinished + 1; i < steps.length; i += 1) {
      const step = steps[i]!;
      if (step.some((f) => f.result)) continue; // already started: keep as is
      for (const f of step) {
        drop.add(f);
        droppedTables.add(f.competitionId);
      }
    }
  }

  if (drop.size === 0) {
    return {
      fixtures: [...fixtures],
      standingsByCompetitionId: { ...standingsByCompetitionId },
      pruned: 0,
    };
  }

  const kept = fixtures.filter((f) => !drop.has(f));
  const stillUsed = new Set<string>(kept.map((f) => f.competitionId));
  const standings: Record<string, StandingRow[]> = {};
  for (const [id, rows] of Object.entries(standingsByCompetitionId)) {
    if (droppedTables.has(id) && !stillUsed.has(id)) continue;
    standings[id] = rows;
  }
  return { fixtures: kept, standingsByCompetitionId: standings, pruned: drop.size };
}
