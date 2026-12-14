// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  competitionId as toCompetitionId,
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

/** Check if competition has calendar phases to process. */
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
function phaseCompetitionIdFor(
  competitionId: CompetitionId,
  phase: CompetitionPhaseConfig,
): CompetitionId {
  return toCompetitionId(`${competitionId}__PHASE__${phase.name}`);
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
  const roundsPerGroup = legs === 2 ? teamsPerGroup - 1 : teamsPerGroup - 1;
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
      legs,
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

  // Calculate season start date from the primary league (top-tier round-robin) calendar
  // Fall back to earliest competition if no round-robin leagues
  const primaryLeague = competitions
    .filter((c) => c.format.kind === "roundRobin")
    .sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99))[0];
  const primaryCal = primaryLeague?.calendar;
  const fallbackCal = competitions.find((c) => c.calendar)?.calendar;
  const startMonth = primaryCal?.startMonth ?? fallbackCal?.startMonth ?? 8;
  const seasonStartDate = `${seasonYear}-${String(startMonth).padStart(2, "0")}-10`;

  for (const competition of competitions) {
    const compFixtures: Fixture[] = [];
    let baseRound = 1;

    if (hasCalendarPhases(competition) && competition.calendar) {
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

    // Collect league rounds for UI
    const compLeagueFixtures = compFixtures.filter((f) => f.competitionId === competition.id);
    const byRound = groupFixturesByRound(compLeagueFixtures);
    const compRounds = [...byRound.keys()].sort((a, b) => a - b);
    allLeagueRounds.push(...compRounds);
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
  for (const [phaseKey, phaseFixtures] of fixturesByPhase) {
    const range = phaseDateRanges.get(phaseKey);
    if (range) {
      assignDatesInRange(phaseFixtures, range.start, range.end, existingFixtures, [
        ...compFixtures,
      ]);
    } else {
      assignSimpleWeeklyDates(phaseFixtures, seasonStartDate, existingFixtures, [...compFixtures]);
    }
  }
}

/** Calculate date ranges for each phase based on calendar config. */
function calculatePhaseDateRanges(
  calendar: CalendarConfig,
  seasonYear: number,
  seasonStartDate: string,
): Map<string, { start: string; end: string }> {
  const ranges = new Map<string, { start: string; end: string }>();

  if (calendar.phases.length === 0) return ranges;

  // Parse start and end dates, but clamp to global seasonStartDate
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

  const availableWeeks = totalWeeks - winterBreakWeeks;

  // Distribute weeks among phases based on their matchesPerTeam or round count
  let totalPhaseWeight = 0;
  const phaseWeights = new Map<string, number>();

  for (const phase of calendar.phases) {
    let weight = 1;
    if (phase.matchesPerTeam) {
      weight = phase.matchesPerTeam;
    } else if (phase.knockoutRounds) {
      weight = phase.knockoutRounds.length * 2; // Rough estimate
    } else if (phase.groupStage) {
      weight =
        (phase.groupStage.teamsPerGroup - 1) * (phase.groupStage.format === "round_robin" ? 2 : 1);
    }
    phaseWeights.set(phase.name, weight);
    totalPhaseWeight += weight;
  }

  let currentDate = startDate;
  for (const phase of calendar.phases) {
    const weight = phaseWeights.get(phase.name) ?? 1;
    const phaseWeeks = Math.max(1, Math.round((weight / totalPhaseWeight) * availableWeeks));
    const phaseEndDate = addDaysIso(currentDate, phaseWeeks * 7 - 1);

    ranges.set(phase.name, { start: currentDate, end: phaseEndDate });
    currentDate = addDaysIso(phaseEndDate, 1);

    // Skip winter break
    if (calendar.winterBreak && phase.order === Math.floor(calendar.phases.length / 2)) {
      const wbStartMonth = calendar.winterBreak.startMonth;
      const wbStartYear = wbStartMonth < calendar.startMonth ? seasonYear + 1 : seasonYear;
      currentDate = `${wbStartYear}-${String(wbStartMonth).padStart(2, "0")}-01`;
    }
  }

  return ranges;
}

/** Assign dates within a specific date range. */
function assignDatesInRange(
  phaseFixtures: Fixture[],
  rangeStart: string,
  rangeEnd: string,
  existingFixtures: readonly Fixture[],
  allCompFixtures: Fixture[],
): void {
  const byRound = groupFixturesByRound(phaseFixtures);
  const rounds = [...byRound.keys()].sort((a, b) => a - b);

  const start = new Date(`${rangeStart}T12:00:00.000Z`);
  const end = new Date(`${rangeEnd}T12:00:00.000Z`);
  const totalDays = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));

  for (let i = 0; i < rounds.length; i++) {
    const round = rounds[i]!;
    // Distribute rounds evenly across the range
    const dayOffset = Math.round((i / Math.max(1, rounds.length - 1)) * totalDays);
    const preferredDate = addDaysIso(rangeStart, dayOffset);

    // Prefer Saturdays for league rounds, Wednesdays for knockout
    let preferred: string;
    const isKnockoutPhase = phaseFixtures.some(
      (f) => f.competitionId.includes("knockout") || f.competitionId.includes("group"),
    );

    if (!isKnockoutPhase) {
      // Adjust to Saturday
      const date = new Date(`${preferredDate}T12:00:00.000Z`);
      const day = date.getUTCDay(); // 0=Sun, 6=Sat
      const daysUntilSat = (6 - day + 7) % 7;
      preferred = addDaysIso(preferredDate, daysUntilSat);
    } else {
      // Adjust to Wednesday
      const date = new Date(`${preferredDate}T12:00:00.000Z`);
      const day = date.getUTCDay();
      const daysUntilWed = (3 - day + 7) % 7;
      preferred = addDaysIso(preferredDate, daysUntilWed);
    }

    for (const fixture of byRound.get(round) ?? []) {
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
 * at or after `notBefore`.
 */
export function scheduleNewFixtures(
  newFixtures: Fixture[],
  existing: readonly Fixture[],
  notBefore: string,
): void {
  // Prefer a Wednesday on/after notBefore.
  const notBeforeDate = new Date(`${notBefore}T12:00:00.000Z`);
  const day = notBeforeDate.getUTCDay(); // 0 Sun .. 3 Wed
  const daysUntilWed = (3 - day + 7) % 7;
  let preferred = addDaysIso(notBefore, daysUntilWed === 0 ? 0 : daysUntilWed);
  if (preferred < notBefore) preferred = notBefore;

  for (const fixture of newFixtures) {
    const date = findFreeMatchDate(fixture, preferred, [...existing, ...newFixtures]);
    fixture.scheduledOn = date;
  }
}
