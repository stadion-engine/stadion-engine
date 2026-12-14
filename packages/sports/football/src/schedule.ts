// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  competitionId as toCompetitionId,
  fixtureId as toFixtureId,
  generateKnockoutBracket,
  generateRoundRobinFixtures,
  groupFixturesByRound,
  listKnockoutByes,
  participantId as toParticipantId,
  type Competition,
  type CompetitionId,
  type CompetitionPhaseConfig,
  type CompetitionPhaseType,
  type CalendarConfig,
  type Fixture,
  type KnockoutRoundConfig,
  type ParticipantId,
} from "@stadion-engine/kernel";
import { addDaysIso } from "./dates.js";
import { shuffle } from "./utils.js";

export interface BuiltSeasonSchedule {
  fixtures: Fixture[];
  /** Opening-round bye ids keyed by knockout competition id. */
  knockoutByeIdsByCompetition: Record<string, ParticipantId[]>;
  seasonStartDate: string;
  winterDate: string;
  /** Sorted unique round indexes across league competitions (for legacy matchday UI). */
  leagueRounds: number[];
  winterRound: number;
}

function competitionLegs(competition: Competition): 1 | 2 {
  if (competition.format.kind === "roundRobin" || competition.format.kind === "knockout") {
    return competition.format.legs;
  }
  return 1;
}

function isLeague(competition: Competition): boolean {
  return competition.format.kind === "roundRobin";
}

function isCup(competition: Competition): boolean {
  return competition.format.kind === "knockout";
}

/** True when a competition is a pure knockout cup (no league/group stages). */
export function isPureKnockoutCalendarCompetition(competition: Competition): boolean {
  if (competition.format.kind !== "knockout") return false;
  if (!competition.calendar || competition.calendar.phases.length === 0) return false;
  return competition.calendar.phases.every(
    (phase) => phase.format === "knockout" || phase.format === "single_match",
  );
}

/**
 * Generates direct head-to-head knockout ties for an even-sized participant pool
 * without power-of-two bracket padding. Used for cup stages with staggered entries
 * (e.g. 80 clubs -> 40 ties in Phase 1; 40 clubs -> 20 ties in Phase 2).
 */
export function generateDirectKnockoutRoundFixtures(options: {
  competitionId: CompetitionId;
  participantIds: readonly ParticipantId[];
  legs: 1 | 2;
  round: number;
  nextSerial?: number;
}): Fixture[] {
  const { competitionId, participantIds, legs, round } = options;
  if (participantIds.length < 2) return [];

  // If odd (rare), the first club gets a bye; everyone else plays a direct tie.
  const startIdx = participantIds.length % 2 === 1 ? 1 : 0;
  let serial = options.nextSerial ?? 0;
  const fixtures: Fixture[] = [];

  for (let i = startIdx; i + 1 < participantIds.length; i += 2) {
    const home = participantIds[i]!;
    const away = participantIds[i + 1]!;
    serial += 1;
    fixtures.push({
      id: toFixtureId(`${competitionId}-r${round}-f${serial}`),
      competitionId,
      round,
      participantIds: [home, away],
    });
    if (legs === 2) {
      serial += 1;
      fixtures.push({
        id: toFixtureId(`${competitionId}-r${round}-f${serial}`),
        competitionId,
        round,
        participantIds: [away, home],
      });
    }
  }
  return fixtures;
}

export interface FlatKnockoutStep {
  phase: CompetitionPhaseConfig;
  phaseCompetitionId: CompetitionId;
  roundConfig: KnockoutRoundConfig;
  roundNumber: number;
}

/**
 * Flattens every knockout round across a pure-knockout cup's calendar phases
 * into sequential round numbers (`1..K`).
 */
export function flattenCupKnockoutSteps(competition: Competition): FlatKnockoutStep[] {
  if (!competition.calendar) return [];
  const sortedPhases = [...competition.calendar.phases].sort((a, b) => a.order - b.order);
  const steps: FlatKnockoutStep[] = [];
  let roundNumber = 1;
  for (const phase of sortedPhases) {
    const phaseCompId = phaseCompetitionIdFor(competition.id, phase);
    if (phase.knockoutRounds && phase.knockoutRounds.length > 0) {
      for (const rc of phase.knockoutRounds) {
        steps.push({
          phase,
          phaseCompetitionId: phaseCompId,
          roundConfig: rc,
          roundNumber,
        });
        roundNumber += 1;
      }
    } else if (phase.format === "single_match" || phase.type === "single_match_final") {
      steps.push({
        phase,
        phaseCompetitionId: phaseCompId,
        roundConfig: { round: "final", teams: 2, twoLegged: false },
        roundNumber,
      });
      roundNumber += 1;
    }
  }
  return steps;
}

/**
 * Computes staggered bye entrants per round for a pure-knockout cup.
 * Highest-seeded clubs (beginning of `competition.participantIds`, e.g. top-tier clubs)
 * enter in later phases when `step.roundConfig.teams` requires more clubs than the
 * winners advancing from the previous step; lowest-seeded clubs enter in round 1.
 */
export function computeStaggeredCupEntrants(competition: Competition): {
  openingEntrants: ParticipantId[];
  entrantsByRound: Map<number, ParticipantId[]>;
} {
  const steps = flattenCupKnockoutSteps(competition);
  const allClubs = [...competition.participantIds];
  const entrantsByRound = new Map<number, ParticipantId[]>();

  if (steps.length === 0) {
    return { openingEntrants: allClubs, entrantsByRound };
  }

  // If the phase explicitly specifies participantTeamIds, respect them directly.
  const firstStep = steps[0]!;
  const configuredFirstTeams =
    firstStep.phase.participantTeamIds && firstStep.phase.participantTeamIds.length > 0
      ? firstStep.phase.participantTeamIds.length
      : firstStep.roundConfig.teams > 0 && firstStep.roundConfig.teams <= allClubs.length
        ? firstStep.roundConfig.teams
        : allClubs.length;

  // Count how many new entrants each subsequent step needs (from top of participantIds).
  let prevAdvancers =
    firstStep.phase.knockoutRounds &&
    firstStep.phase.knockoutRounds.length === 1 &&
    firstStep.phase.teamsQualify > 0
      ? firstStep.phase.teamsQualify
      : Math.max(1, Math.floor(configuredFirstTeams / 2));

  const laterCounts: { roundNumber: number; count: number }[] = [];
  for (let i = 1; i < steps.length; i += 1) {
    const step = steps[i]!;
    const explicitIds =
      step.phase.participantTeamIds && step.phase.participantTeamIds.length > 0
        ? step.phase.participantTeamIds.map(toParticipantId)
        : null;
    if (explicitIds) {
      entrantsByRound.set(step.roundNumber, explicitIds);
      prevAdvancers =
        step.phase.knockoutRounds &&
        step.phase.knockoutRounds.length === 1 &&
        step.phase.teamsQualify > 0
          ? step.phase.teamsQualify
          : Math.max(1, Math.floor((prevAdvancers + explicitIds.length) / 2));
      continue;
    }
    const expectedTeams = step.roundConfig.teams > 0 ? step.roundConfig.teams : prevAdvancers;
    const neededNew = Math.max(0, expectedTeams - prevAdvancers);
    laterCounts.push({ roundNumber: step.roundNumber, count: neededNew });
    const actualPool = prevAdvancers + neededNew;
    prevAdvancers =
      step.phase.knockoutRounds &&
      step.phase.knockoutRounds.length === 1 &&
      step.phase.teamsQualify > 0
        ? step.phase.teamsQualify
        : Math.max(1, Math.floor(actualPool / 2));
  }

  // Assign top-seeded clubs (from index 0) to the LATEST round that has bye entrants first,
  // or sequentially across rounds with later entrants, then the remaining tail enters in round 1.
  let cursor = 0;
  // Later rounds get higher seeds (e.g. Round 3 entrants are index 0..11, Round 1 gets the rest).
  for (let i = laterCounts.length - 1; i >= 0; i -= 1) {
    const item = laterCounts[i]!;
    if (item.count <= 0) continue;
    const slice = allClubs.slice(cursor, cursor + item.count);
    cursor += slice.length;
    if (slice.length > 0) {
      entrantsByRound.set(item.roundNumber, slice);
    }
  }

  const openingEntrants =
    firstStep.phase.participantTeamIds && firstStep.phase.participantTeamIds.length > 0
      ? firstStep.phase.participantTeamIds.map(toParticipantId)
      : allClubs.slice(Math.max(cursor, allClubs.length - configuredFirstTeams));

  return { openingEntrants, entrantsByRound };
}
function hasCalendarPhases(competition: Competition): boolean {
  return Boolean(
    competition.calendar && competition.calendar.phases && competition.calendar.phases.length > 0,
  );
}

/** Phase types that use round-robin format. */
const ROUND_ROBIN_PHASE_TYPES: CompetitionPhaseType[] = [
  "regular_season",
  "championship_group",
  "relegation_group",
  "playoff_promotion",
  "playoff_relegation",
  "playoff_championship",
];

/** Result of generating fixtures for a single calendar phase. */
interface PhaseFixturesResult {
  fixtures: Fixture[];
  nextRound: number;
  qualifiedIds: ParticipantId[];
}

/** Builds the phase-scoped competition id (`baseId__PHASE__Phase Name`). */
export function phaseCompetitionIdFor(
  competitionId: CompetitionId,
  phase: Pick<CompetitionPhaseConfig, "name">,
): CompetitionId {
  return toCompetitionId(`${competitionId}__PHASE__${phase.name}`);
}

/** Extracts the base competition id before any `__PHASE__` suffix. */
export function baseCompetitionIdOf(competitionId: string): string {
  const idx = competitionId.indexOf("__PHASE__");
  return idx === -1 ? competitionId : competitionId.slice(0, idx);
}

/** True when a fixture/phase competition id belongs to the given base competition id. */
export function isFixtureOfCompetition(
  fixtureCompetitionId: string,
  baseCompetitionId: string,
): boolean {
  return (
    fixtureCompetitionId === baseCompetitionId ||
    fixtureCompetitionId.startsWith(`${baseCompetitionId}__PHASE__`)
  );
}

/** Generate fixtures for a round-robin phase (regular season, championship group, etc.). */
function generateRoundRobinPhaseFixtures(
  competitionId: CompetitionId,
  phase: CompetitionPhaseConfig,
  participantIds: ParticipantId[],
  legs: 1 | 2,
  baseRound: number,
): PhaseFixturesResult {
  const { matchesPerTeam } = phase;
  const effectiveLegs =
    matchesPerTeam && participantIds.length > 1
      ? matchesPerTeam / (participantIds.length - 1)
      : legs;
  const finalLegs = Math.round(effectiveLegs) as 1 | 2;

  // Use phase-specific competitionId so standings can be computed per phase
  // Use __PHASE__ as delimiter to allow parsing phase name from competitionId
  // Use exact phase name (with spaces) to match phaseDateRanges keys
  const phaseCompetitionId = phaseCompetitionIdFor(competitionId, phase);

  const fixtures = generateRoundRobinFixtures({
    competitionId: phaseCompetitionId,
    participantIds,
    legs: finalLegs,
  });

  // Adjust round numbers
  for (const fixture of fixtures) {
    fixture.round += baseRound - 1;
  }

  const rounds = finalLegs * (participantIds.length - 1);
  const nextRound = baseRound + rounds;

  // For scheduling, we don't know actual qualifiers yet - return all participants
  // The actual qualification will be determined at runtime based on standings
  const qualifiedIds = [...participantIds];

  return { fixtures, nextRound, qualifiedIds };
}

/** Generate fixtures for a group stage phase. */
function generateGroupStageFixtures(
  competitionId: CompetitionId,
  phase: CompetitionPhaseConfig,
  participantIds: ParticipantId[],
  legs: 1 | 2,
  baseRound: number,
): PhaseFixturesResult {
  const groupStage = phase.groupStage;
  if (!groupStage) {
    throw new Error(`Phase "${phase.name}" has format "groups" but no groupStage config`);
  }

  const { groupCount, teamsPerGroup, advancePerGroup } = groupStage;
  const totalTeams = groupCount * teamsPerGroup;

  if (participantIds.length !== totalTeams) {
    throw new Error(
      `Group stage requires ${totalTeams} teams (${groupCount} groups × ${teamsPerGroup}), but competition has ${participantIds.length}`,
    );
  }

  // Shuffle and distribute teams into groups
  const shuffled = shuffle([...participantIds]);
  const groups: ParticipantId[][] = [];
  for (let g = 0; g < groupCount; g++) {
    groups.push(shuffled.slice(g * teamsPerGroup, (g + 1) * teamsPerGroup));
  }

  const fixtures: Fixture[] = [];
  const groupLegs: 1 | 2 = groupStage.format === "single_round_robin" ? 1 : legs;
  const roundsPerGroup = groupLegs * (teamsPerGroup - 1);
  const round = baseRound;

  // All groups play in parallel - same round numbers for all groups
  // Use phase-specific competitionId for each group so standings can be computed per group
  // Use __PHASE__ as delimiter to allow parsing phase name from competitionId
  // Use exact phase name (with spaces) to match phaseDateRanges keys
  const phaseCompetitionId = phaseCompetitionIdFor(competitionId, phase);
  for (let g = 0; g < groupCount; g++) {
    const groupTeams = groups[g] ?? [];
    const groupCompetitionId = toCompetitionId(`${phaseCompetitionId}__GROUP__${g + 1}`);
    const roundRobinFixtures = generateRoundRobinFixtures({
      competitionId: groupCompetitionId,
      participantIds: groupTeams,
      legs: groupLegs,
    });

    // All groups share the same round numbers (parallel play)
    for (const fixture of roundRobinFixtures) {
      fixture.round = round + fixture.round - 1;
    }
    fixtures.push(...roundRobinFixtures);
  }

  // Next phase starts after this group stage's rounds
  const nextRound = baseRound + roundsPerGroup;

  // Qualified teams: advancePerGroup from each group
  // For scheduling, we simulate by taking first N teams from each group
  // Actual qualification will be determined at runtime based on standings
  const qualifiedIds: ParticipantId[] = [];
  for (let g = 0; g < groupCount; g++) {
    const groupTeams = groups[g] ?? [];
    qualifiedIds.push(...groupTeams.slice(0, advancePerGroup));
  }

  // Add best runners-up if configured
  const bestRunnersUp = groupStage.bestRunnersUp ?? 0;
  if (bestRunnersUp > 0) {
    const runnersUp: ParticipantId[] = [];
    for (let g = 0; g < groupCount; g++) {
      const runnerUp = groups[g]?.[advancePerGroup];
      if (runnerUp !== undefined) {
        runnersUp.push(runnerUp);
      }
    }
    qualifiedIds.push(...runnersUp.slice(0, bestRunnersUp));
  }

  return { fixtures, nextRound, qualifiedIds };
}

/** Generate fixtures for a knockout phase with multiple rounds. */
function generateKnockoutPhaseFixtures(
  competitionId: CompetitionId,
  phase: CompetitionPhaseConfig,
  participantIds: ParticipantId[],
  baseRound: number,
): PhaseFixturesResult {
  const knockoutRounds = phase.knockoutRounds;
  if (!knockoutRounds || knockoutRounds.length === 0) {
    throw new Error(`Phase "${phase.name}" has format "knockout" but no knockoutRounds config`);
  }

  // Use phase-specific competitionId
  // Use __PHASE__ as delimiter to allow parsing phase name from competitionId
  // Use exact phase name (with spaces) to match phaseDateRanges keys
  const phaseCompetitionId = phaseCompetitionIdFor(competitionId, phase);

  let currentParticipants = [...participantIds];
  const fixtures: Fixture[] = [];
  let round = baseRound;
  let qualifiedIds: ParticipantId[] = [];

  for (const [i, roundConfig] of knockoutRounds.entries()) {
    const { round: roundName, teams, twoLegged } = roundConfig;

    // For the first knockout round, use actual participant count (bracket handles byes)
    // For subsequent rounds, validate against configured team count
    if (i > 0 && currentParticipants.length !== teams) {
      throw new Error(
        `Knockout round "${roundName}" expects ${teams} teams, but ${currentParticipants.length} are available`,
      );
    }

    const roundFixtures = generateKnockoutBracket({
      competitionId: phaseCompetitionId,
      participantIds: currentParticipants,
      legs: twoLegged ? 2 : 1,
    });

    // All fixtures in this knockout round have the same round number
    for (const fixture of roundFixtures) {
      fixture.round = round;
    }
    fixtures.push(...roundFixtures);

    // Next knockout round gets next round number
    round += 1;

    // For scheduling: assume top half advance (will be determined by results at runtime)
    // Use configured teams for next round calculation, or half of current if not configured
    const nextTeams = teams > 0 ? teams / 2 : currentParticipants.length / 2;
    qualifiedIds = currentParticipants.slice(0, Math.max(1, nextTeams));
    currentParticipants = qualifiedIds;
  }

  return { fixtures, nextRound: round, qualifiedIds };
}

/** Generate fixtures for a single-match final phase. */
function generateSingleMatchFinalFixtures(
  competitionId: CompetitionId,
  phase: CompetitionPhaseConfig,
  participantIds: ParticipantId[],
  baseRound: number,
): PhaseFixturesResult {
  if (participantIds.length !== 2) {
    throw new Error(`Single match final requires exactly 2 teams, got ${participantIds.length}`);
  }

  // Use phase-specific competitionId
  // Use __PHASE__ as delimiter to allow parsing phase name from competitionId
  // Use exact phase name (with spaces) to match phaseDateRanges keys
  const phaseCompetitionId = phaseCompetitionIdFor(competitionId, phase);

  const fixtures = generateKnockoutBracket({
    competitionId: phaseCompetitionId,
    participantIds,
    legs: 1,
  });

  for (const fixture of fixtures) {
    fixture.round = baseRound;
  }

  return { fixtures, nextRound: baseRound + 1, qualifiedIds: participantIds.slice(0, 1) };
}

/** Clubs already scheduled on a given ISO date. */
function clubsOnDate(fixtures: readonly Fixture[], date: string): Set<string> {
  const busy = new Set<string>();
  for (const fixture of fixtures) {
    if (fixture.scheduledOn !== date) continue;
    for (const id of fixture.participantIds) busy.add(id);
  }
  return busy;
}

function fixtureConflicts(fixture: Fixture, date: string, fixtures: readonly Fixture[]): boolean {
  const busy = clubsOnDate(fixtures, date);
  return fixture.participantIds.some((id) => busy.has(id));
}

/**
 * Finds the next calendar day at or after `fromDate` where none of the fixture's
 * clubs already play, scanning forward up to `maxScan` days.
 */
export function findFreeMatchDate(
  fixture: Fixture,
  fromDate: string,
  scheduled: readonly Fixture[],
  maxScan = 60,
): string {
  let candidate = fromDate;
  for (let i = 0; i < maxScan; i += 1) {
    if (!fixtureConflicts(fixture, candidate, scheduled)) return candidate;
    candidate = addDaysIso(candidate, 1);
  }
  return fromDate;
}

/**
 * Builds a full season schedule from competition calendar phases.
 * Processes each competition's calendar phases in order, generating fixtures
 * for round-robin, group stage, and knockout phases. Assigns dates based on
 * the calendar configuration (startMonth, endMonth, winterBreak).
 */
export function buildSeasonSchedule(
  competitions: readonly Competition[],
  seasonYear: number,
): BuiltSeasonSchedule {
  const fixtures: Fixture[] = [];
  const knockoutByeIdsByCompetition: Record<string, ParticipantId[]> = {};
  const allLeagueRounds: number[] = [];

  // Calculate season start date as the earliest calendar startMonth across all competitions
  // (e.g. January for state leagues / supercups, February for national cup, April/August for leagues).
  const calendarStartMonths = competitions
    .map((c) => c.calendar?.startMonth)
    .filter((m): m is number => typeof m === "number" && m >= 1 && m <= 12);
  const startMonth = calendarStartMonths.length > 0 ? Math.min(...calendarStartMonths) : 8;
  const seasonStartDate = `${seasonYear}-${String(startMonth).padStart(2, "0")}-10`;

  for (const competition of competitions) {
    const compFixtures: Fixture[] = [];
    let baseRound = 1;

    if (isPureKnockoutCalendarCompetition(competition) && competition.calendar) {
      // Pure knockout cup with calendar phases (e.g. Copa do Brasil, Supercopa, sample_cup):
      // generate ONLY the opening knockout step upfront; later phases are paired and dated
      // dynamically after actual winners are decided (merging any staggered top-seed entrants).
      const steps = flattenCupKnockoutSteps(competition);
      const firstStep = steps[0];
      if (firstStep) {
        const { openingEntrants, entrantsByRound } = computeStaggeredCupEntrants(competition);
        const legs: 1 | 2 = firstStep.roundConfig.twoLegged ? 2 : 1;
        const openingFixtures = generateDirectKnockoutRoundFixtures({
          competitionId: firstStep.phaseCompetitionId,
          participantIds: openingEntrants,
          legs,
          round: 1,
        });
        compFixtures.push(...openingFixtures);

        // Persist later-round bye entrants keyed by their target phaseCompetitionId
        // (and opening odd-bye if openingEntrants had odd length).
        if (openingEntrants.length % 2 === 1 && openingEntrants[0]) {
          knockoutByeIdsByCompetition[firstStep.phaseCompetitionId] = [openingEntrants[0]];
        }
        for (const [roundNum, entrants] of entrantsByRound) {
          const targetStep = steps.find((s) => s.roundNumber === roundNum);
          if (targetStep && entrants.length > 0) {
            knockoutByeIdsByCompetition[targetStep.phaseCompetitionId] = entrants;
          }
        }
      }
    } else if (hasCalendarPhases(competition) && competition.calendar) {
      // Process calendar phases in order
      const sortedPhases = [...competition.calendar.phases].sort((a, b) => a.order - b.order);
      let phaseParticipants: ParticipantId[] = [...competition.participantIds];

      for (const phase of sortedPhases) {
        // Filter participants if phase specifies participantTeamIds
        if (phase.participantTeamIds && phase.participantTeamIds.length > 0) {
          phaseParticipants = phase.participantTeamIds.map(toParticipantId);
        }

        const legs =
          competition.format.kind === "roundRobin" || competition.format.kind === "knockout"
            ? competition.format.legs
            : 1;

        let phaseResult: PhaseFixturesResult;

        switch (phase.format) {
          case "round_robin": {
            if (phase.format === "round_robin" && ROUND_ROBIN_PHASE_TYPES.includes(phase.type)) {
              phaseResult = generateRoundRobinPhaseFixtures(
                competition.id,
                phase,
                phaseParticipants,
                legs,
                baseRound,
              );
            } else {
              // Fallback for any round_robin format phase
              phaseResult = generateRoundRobinPhaseFixtures(
                competition.id,
                phase,
                phaseParticipants,
                legs,
                baseRound,
              );
            }
            break;
          }
          case "groups": {
            phaseResult = generateGroupStageFixtures(
              competition.id,
              phase,
              phaseParticipants,
              legs,
              baseRound,
            );
            break;
          }
          case "knockout": {
            if (phase.type === "single_match_final") {
              phaseResult = generateSingleMatchFinalFixtures(
                competition.id,
                phase,
                phaseParticipants,
                baseRound,
              );
            } else {
              phaseResult = generateKnockoutPhaseFixtures(
                competition.id,
                phase,
                phaseParticipants,
                baseRound,
              );
            }
            break;
          }
          case "single_match": {
            phaseResult = generateSingleMatchFinalFixtures(
              competition.id,
              phase,
              phaseParticipants,
              baseRound,
            );
            break;
          }
          default: {
            // Fallback to simple round-robin
            phaseResult = generateRoundRobinPhaseFixtures(
              competition.id,
              phase,
              phaseParticipants,
              legs,
              baseRound,
            );
          }
        }

        // Add phase fixtures to competition fixtures
        compFixtures.push(...phaseResult.fixtures);
        baseRound = phaseResult.nextRound;

        // Update participants for next phase
        // Use configured teamsQualify to simulate qualified teams for scheduling
        // Actual qualification is determined at runtime based on standings
        let nextPhaseParticipants = phaseResult.qualifiedIds;
        if (phase.teamsQualify > 0 && phase.teamsQualify < phaseParticipants.length) {
          // Take first N teams as "qualified" for scheduling purposes
          nextPhaseParticipants = phaseResult.qualifiedIds.slice(0, phase.teamsQualify);
        }

        // Also check if we can infer team count from next phase's matchesPerTeam (for round-robin playoffs)
        // This handles cases like Serie C where playoff phase doesn't have participantTeamIds
        const nextPhaseIndex = sortedPhases.indexOf(phase) + 1;
        if (nextPhaseIndex < sortedPhases.length) {
          const nextPhase = sortedPhases[nextPhaseIndex];
          // For round-robin playoff phases, infer team count from matchesPerTeam
          if (
            nextPhase &&
            nextPhase.format === "round_robin" &&
            nextPhase.matchesPerTeam &&
            nextPhase.matchesPerTeam > 0
          ) {
            const nextLegs =
              nextPhase.format === "round_robin"
                ? competition.format.kind === "roundRobin"
                  ? competition.format.legs
                  : 1
                : 1;
            const inferredTeams = Math.round(nextPhase.matchesPerTeam / nextLegs) + 1;
            if (inferredTeams > 0 && inferredTeams < nextPhaseParticipants.length) {
              nextPhaseParticipants = nextPhaseParticipants.slice(0, inferredTeams);
            }
          }
        }

        phaseParticipants = nextPhaseParticipants;

        // Track knockout byes for first knockout phase
        if (
          phase.format === "knockout" &&
          phase.knockoutRounds &&
          phase.knockoutRounds.length > 0
        ) {
          const byes = listKnockoutByes(phaseParticipants);
          if (byes.length > 0) {
            knockoutByeIdsByCompetition[competition.id] = byes;
          }
        }
      }
    } else {
      // Legacy fallback: simple round-robin league or knockout cup
      if (isLeague(competition)) {
        const legs = competitionLegs(competition);
        const rrFixtures = generateRoundRobinFixtures({
          competitionId: competition.id,
          participantIds: competition.participantIds,
          legs,
        });
        compFixtures.push(...rrFixtures);
      } else if (isCup(competition)) {
        const legs = competitionLegs(competition);
        const byes = listKnockoutByes(competition.participantIds);
        if (byes.length > 0) knockoutByeIdsByCompetition[competition.id] = byes;
        const koFixtures = generateKnockoutBracket({
          competitionId: competition.id,
          participantIds: competition.participantIds,
          legs,
        });
        compFixtures.push(...koFixtures);
      }
    }

    // Assign dates to this competition's fixtures
    assignDatesToCompetitionFixtures(
      compFixtures,
      competition,
      seasonStartDate,
      seasonYear,
      fixtures, // existing fixtures for conflict checking
    );

    fixtures.push(...compFixtures);

    // Collect league rounds for UI (includes phase/group fixtures of round-robin leagues)
    if (isLeague(competition)) {
      const byRound = groupFixturesByRound(compFixtures);
      const compRounds = [...byRound.keys()].sort((a, b) => a - b);
      allLeagueRounds.push(...compRounds);
    }
  }

  // Calculate winter break date using first competition with winter break, or first with calendar
  const winterBreakCal =
    competitions.find((c) => c.calendar?.winterBreak)?.calendar ??
    competitions.find((c) => c.calendar)?.calendar;
  const winterDate = calculateWinterDate(fixtures, seasonStartDate, winterBreakCal);

  // Unique sorted league rounds across all competitions
  const leagueRounds = [...new Set(allLeagueRounds)].sort((a, b) => a - b);
  const winterRound = leagueRounds[Math.floor(leagueRounds.length / 2)] ?? 0;

  return {
    fixtures,
    knockoutByeIdsByCompetition,
    seasonStartDate,
    winterDate,
    leagueRounds,
    winterRound,
  };
}

/** Assign dates to fixtures based on competition calendar and phase order. */
function assignDatesToCompetitionFixtures(
  compFixtures: Fixture[],
  competition: Competition,
  seasonStartDate: string,
  seasonYear: number,
  existingFixtures: readonly Fixture[],
): void {
  const calendar = competition.calendar;
  if (!calendar) {
    // Fallback: simple weekly scheduling
    assignSimpleWeeklyDates(compFixtures, seasonStartDate, existingFixtures);
    return;
  }

  // Calculate phase date ranges
  const phaseDateRanges = calculatePhaseDateRanges(calendar, seasonYear, seasonStartDate);

  // Group fixtures by phase (using competitionId with __PHASE__ delimiter)
  const fixturesByPhase = new Map<string, Fixture[]>();
  for (const fixture of compFixtures) {
    // Extract phase name from competitionId (format: "baseId__PHASE__Phase Name[__GROUP__N]")
    // Split by delimiter to get phase name
    const phaseMatch = fixture.competitionId.split("__PHASE__");
    if (phaseMatch.length === 2) {
      // phaseMatch[1] is "Phase Name[__GROUP__N]" - remove __GROUP__ suffix if present
      const phaseName = (phaseMatch[1] ?? "").replace(/__GROUP__\d+$/, "");
      const bucket = fixturesByPhase.get(phaseName) ?? [];
      bucket.push(fixture);
      fixturesByPhase.set(phaseName, bucket);
    } else {
      // Fallback: use competition.id
      const bucket = fixturesByPhase.get(competition.id) ?? [];
      bucket.push(fixture);
      fixturesByPhase.set(competition.id, bucket);
    }
  }

  // Assign dates for each phase
  const phaseByName = new Map(calendar.phases.map((p) => [p.name, p]));
  for (const [phaseKey, phaseFixtures] of fixturesByPhase) {
    const range = phaseDateRanges.get(phaseKey);
    const phaseCfg = phaseByName.get(phaseKey);
    const isMidweekKnockout =
      competition.format.kind === "knockout" ||
      phaseCfg?.format === "knockout" ||
      phaseCfg?.format === "single_match";
    if (range) {
      assignDatesInRange(
        phaseFixtures,
        range.start,
        range.end,
        existingFixtures,
        [...compFixtures],
        isMidweekKnockout,
      );
    } else {
      assignSimpleWeeklyDates(phaseFixtures, seasonStartDate, existingFixtures, [...compFixtures]);
    }
  }
}

/** Calculate date ranges for each phase based on calendar config. */
export function calculatePhaseDateRanges(
  calendar: CalendarConfig,
  seasonYear: number,
  seasonStartDate: string,
): Map<string, { start: string; end: string }> {
  const ranges = new Map<string, { start: string; end: string }>();

  if (calendar.phases.length === 0) return ranges;

  // Parse start and end dates, respecting each competition's own calendar startMonth
  // while never preceding the global seasonStartDate.
  const calendarStartDate = `${seasonYear}-${String(calendar.startMonth).padStart(2, "0")}-10`;
  const startDate = calendarStartDate > seasonStartDate ? calendarStartDate : seasonStartDate;
  const endYear = calendar.endMonth < calendar.startMonth ? seasonYear + 1 : seasonYear;
  const endDate = `${endYear}-${String(calendar.endMonth).padStart(2, "0")}-28`;

  // Calculate total weeks
  const start = new Date(`${startDate}T12:00:00.000Z`);
  const end = new Date(`${endDate}T12:00:00.000Z`);
  const totalDays = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  const totalWeeks = Math.max(1, Math.floor(totalDays / 7));

  // Account for winter break
  let winterBreakWeeks = 0;
  if (calendar.winterBreak) {
    const wbStartMonth = calendar.winterBreak.startMonth;
    const wbEndMonth = calendar.winterBreak.endMonth;
    const wbStartYear = wbStartMonth < calendar.startMonth ? seasonYear + 1 : seasonYear;
    const wbEndYear = wbEndMonth < calendar.startMonth ? seasonYear + 1 : seasonYear;
    const wbStart = new Date(
      `${wbStartYear}-${String(wbStartMonth).padStart(2, "0")}-01T12:00:00.000Z`,
    );
    const wbEnd = new Date(`${wbEndYear}-${String(wbEndMonth).padStart(2, "0")}-28T12:00:00.000Z`);
    winterBreakWeeks = Math.max(
      0,
      Math.floor((wbEnd.getTime() - wbStart.getTime()) / (1000 * 60 * 60 * 24 * 7)),
    );
  }

  const availableWeeks = Math.max(calendar.phases.length, totalWeeks - winterBreakWeeks);

  // Distribute weeks among phases based on their matchesPerTeam or leg count
  const sortedPhases = [...calendar.phases].sort((a, b) => a.order - b.order);
  let totalPhaseWeight = 0;
  const phaseWeights = new Map<string, number>();

  for (const phase of sortedPhases) {
    let weight = 1;
    if (phase.matchesPerTeam) {
      weight = phase.matchesPerTeam;
    } else if (phase.knockoutRounds && phase.knockoutRounds.length > 0) {
      // Weight proportional to actual matchweeks needed (2 weeks for two-legged ties, 1 for single-leg)
      weight = phase.knockoutRounds.reduce((sum, r) => sum + (r.twoLegged ? 2 : 1), 0);
    } else if (phase.groupStage) {
      weight =
        (phase.groupStage.teamsPerGroup - 1) * (phase.groupStage.format === "round_robin" ? 2 : 1);
    }
    phaseWeights.set(phase.name, weight);
    totalPhaseWeight += weight;
  }

  let currentDate = startDate;
  for (const phase of sortedPhases) {
    const weight = phaseWeights.get(phase.name) ?? 1;
    const phaseWeeks = Math.max(1, Math.round((weight / totalPhaseWeight) * availableWeeks));
    const phaseEndDate = addDaysIso(currentDate, phaseWeeks * 7 - 1);

    ranges.set(phase.name, { start: currentDate, end: phaseEndDate });
    currentDate = addDaysIso(phaseEndDate, 1);

    // Skip winter break
    if (calendar.winterBreak && phase.order === Math.floor(sortedPhases.length / 2)) {
      const wbStartMonth = calendar.winterBreak.startMonth;
      const wbStartYear = wbStartMonth < calendar.startMonth ? seasonYear + 1 : seasonYear;
      currentDate = `${wbStartYear}-${String(wbStartMonth).padStart(2, "0")}-01`;
    }
  }

  return ranges;
}

/** Splits a knockout round's fixtures into 1st-leg and 2nd-leg lists (empty 2nd leg if single-legged). */
function splitKnockoutRoundLegs(roundFixtures: readonly Fixture[]): {
  firstLeg: Fixture[];
  secondLeg: Fixture[];
} {
  const seenPair = new Set<string>();
  const firstLeg: Fixture[] = [];
  const secondLeg: Fixture[] = [];
  for (const fixture of roundFixtures) {
    const a = fixture.participantIds[0] ?? "";
    const b = fixture.participantIds[1] ?? "";
    const pairKey = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (!seenPair.has(pairKey)) {
      seenPair.add(pairKey);
      firstLeg.push(fixture);
    } else {
      secondLeg.push(fixture);
    }
  }
  return { firstLeg, secondLeg };
}

function alignToWeekday(iso: string, targetUtcDay: number): string {
  const date = new Date(`${iso}T12:00:00.000Z`);
  const day = date.getUTCDay();
  const delta = (targetUtcDay - day + 7) % 7;
  return addDaysIso(iso, delta);
}

/** Assign dates within a specific date range. */
function assignDatesInRange(
  phaseFixtures: Fixture[],
  rangeStart: string,
  rangeEnd: string,
  existingFixtures: readonly Fixture[],
  allCompFixtures: Fixture[],
  isMidweekKnockout = false,
): void {
  const byRound = groupFixturesByRound(phaseFixtures);
  const rounds = [...byRound.keys()].sort((a, b) => a - b);

  // Build matchday slots: in knockout phases, two-legged rounds get 2 distinct matchdays
  // (1st leg and 2nd leg at least 7 days apart) instead of colliding onto the next Thursday.
  const slots: Fixture[][] = [];
  for (const round of rounds) {
    const roundFixtures = byRound.get(round) ?? [];
    if (isMidweekKnockout) {
      const { firstLeg, secondLeg } = splitKnockoutRoundLegs(roundFixtures);
      if (firstLeg.length > 0) slots.push(firstLeg);
      if (secondLeg.length > 0) slots.push(secondLeg);
    } else {
      slots.push(roundFixtures);
    }
  }

  const start = new Date(`${rangeStart}T12:00:00.000Z`);
  const end = new Date(`${rangeEnd}T12:00:00.000Z`);
  const totalDays = Math.max(
    0,
    Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const targetDay = isMidweekKnockout ? 3 : 6; // Wednesday=3, Saturday=6

  let prevPreferred: string | null = null;
  for (let i = 0; i < slots.length; i++) {
    const slotFixtures = slots[i]!;
    const dayOffset =
      slots.length <= 1 ? 0 : Math.round((i / Math.max(1, slots.length - 1)) * totalDays);
    let preferred = alignToWeekday(addDaysIso(rangeStart, dayOffset), targetDay);
    if (prevPreferred && preferred <= prevPreferred) {
      preferred = alignToWeekday(addDaysIso(prevPreferred, 7), targetDay);
    }
    prevPreferred = preferred;

    for (const fixture of slotFixtures) {
      const scheduled = [...existingFixtures, ...allCompFixtures];
      const date = findFreeMatchDate(fixture, preferred, scheduled);
      fixture.scheduledOn = date;
    }
  }
}

/** Fallback: simple weekly date assignment. */
function assignSimpleWeeklyDates(
  compFixtures: Fixture[],
  seasonStartDate: string,
  existingFixtures: readonly Fixture[],
  allCompFixtures: Fixture[] = [],
): void {
  const byRound = groupFixturesByRound(compFixtures);
  const rounds = [...byRound.keys()].sort((a, b) => a - b);

  for (let i = 0; i < rounds.length; i++) {
    const round = rounds[i]!;
    const preferred = addDaysIso(seasonStartDate, i * 7);
    for (const fixture of byRound.get(round) ?? []) {
      const scheduled = [...existingFixtures, ...allCompFixtures];
      const date = findFreeMatchDate(fixture, preferred, scheduled);
      fixture.scheduledOn = date;
    }
  }
}

/** Calculate winter break date from fixtures or calendar. */
function calculateWinterDate(
  fixtures: Fixture[],
  seasonStartDate: string,
  calendar?: CalendarConfig,
): string {
  if (calendar?.winterBreak) {
    const year = new Date(seasonStartDate).getFullYear();
    const wbYear =
      calendar.winterBreak.startMonth < new Date(seasonStartDate).getMonth() + 1 ? year + 1 : year;
    return `${wbYear}-${String(calendar.winterBreak.startMonth).padStart(2, "0")}-15`;
  }

  // Fallback: middle of season
  const leagueFixtures = fixtures.filter(
    (f) =>
      f.competitionId &&
      !f.competitionId.includes("knockout") &&
      !f.competitionId.includes("group"),
  );
  const byRound = groupFixturesByRound(leagueFixtures);
  const rounds = [...byRound.keys()].sort((a, b) => a - b);
  const winterRound = rounds[Math.floor(rounds.length / 2)] ?? 0;
  const winterIndex = Math.max(0, rounds.indexOf(winterRound));
  return addDaysIso(seasonStartDate, winterIndex * 7);
}

/**
 * Schedules newly created knockout fixtures on the earliest free midweek
 * at or after `notBefore`. Two-legged rounds place the 1st leg on the first
 * Wednesday >= `notBefore` and the 2nd leg at least 7 days later (or aligned
 * to `[notBefore..rangeEnd]` when `rangeEnd` is provided).
 */
export function scheduleNewFixtures(
  newFixtures: Fixture[],
  existing: readonly Fixture[],
  notBefore: string,
  rangeEnd?: string,
): void {
  const { firstLeg, secondLeg } = splitKnockoutRoundLegs(newFixtures);
  const leg1Preferred = alignToWeekday(notBefore, 3); // Wednesday

  for (const fixture of firstLeg) {
    const date = findFreeMatchDate(fixture, leg1Preferred, [...existing, ...newFixtures]);
    fixture.scheduledOn = date;
  }

  if (secondLeg.length > 0) {
    let leg2Base = addDaysIso(leg1Preferred, 7);
    if (rangeEnd && rangeEnd > leg2Base) {
      const startMs = new Date(`${leg1Preferred}T12:00:00.000Z`).getTime();
      const endMs = new Date(`${rangeEnd}T12:00:00.000Z`).getTime();
      const spanDays = Math.floor((endMs - startMs) / (1000 * 60 * 60 * 24));
      if (spanDays >= 14) {
        leg2Base = addDaysIso(leg1Preferred, 14);
      }
    }
    const leg2Preferred = alignToWeekday(leg2Base, 3);
    for (const fixture of secondLeg) {
      const date = findFreeMatchDate(fixture, leg2Preferred, [...existing, ...newFixtures]);
      fixture.scheduledOn = date;
    }
  }
}
