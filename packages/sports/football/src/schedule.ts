// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  generateKnockoutBracket,
  generateRoundRobinFixtures,
  groupFixturesByRound,
  listKnockoutByes,
  type Competition,
  type Fixture,
  type ParticipantId,
} from "@stadion-engine/kernel";
import { addDaysIso } from "./dates.js";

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
 * Builds league fixtures (full RR) + opening cup rounds, then assigns dates:
 * leagues on weekly Saturday slots from `{year}-08-10`, cups on midweek slots,
 * never double-booking a club on the same day.
 */
export function buildSeasonSchedule(
  competitions: readonly Competition[],
  seasonYear: number,
): BuiltSeasonSchedule {
  const seasonStartDate = `${seasonYear}-08-10`;
  const fixtures: Fixture[] = [];
  const knockoutByeIdsByCompetition: Record<string, ParticipantId[]> = {};

  const leagues = competitions.filter(isLeague);
  const cups = competitions.filter(isCup);

  for (const league of leagues) {
    fixtures.push(
      ...generateRoundRobinFixtures({
        competitionId: league.id,
        participantIds: league.participantIds,
        legs: competitionLegs(league),
      }),
    );
  }

  for (const cup of cups) {
    const byes = listKnockoutByes(cup.participantIds);
    if (byes.length > 0) knockoutByeIdsByCompetition[cup.id] = byes;
    fixtures.push(
      ...generateKnockoutBracket({
        competitionId: cup.id,
        participantIds: cup.participantIds,
        legs: competitionLegs(cup),
      }),
    );
  }

  // --- League dating: one shared round index timeline ---
  const leagueFixtures = fixtures.filter((fixture) =>
    leagues.some((league) => league.id === fixture.competitionId),
  );
  const byRound = groupFixturesByRound(leagueFixtures);
  const leagueRounds = [...byRound.keys()].sort((a, b) => a - b);

  for (let index = 0; index < leagueRounds.length; index += 1) {
    const round = leagueRounds[index]!;
    const saturday = addDaysIso(seasonStartDate, index * 7);
    for (const fixture of byRound.get(round) ?? []) {
      const date = findFreeMatchDate(fixture, saturday, fixtures);
      fixture.scheduledOn = date;
    }
  }

  // --- Cup dating: midweek after each league round slot, then as needed ---
  const cupFixtures = fixtures.filter((fixture) =>
    cups.some((cup) => cup.id === fixture.competitionId),
  );
  const cupByRound = groupFixturesByRound(cupFixtures);
  const cupRounds = [...cupByRound.keys()].sort((a, b) => a - b);

  for (let index = 0; index < cupRounds.length; index += 1) {
    const round = cupRounds[index]!;
    // Prefer Wednesday after the index-th league Saturday (or after kickoff).
    const preferred = addDaysIso(seasonStartDate, index * 7 + 3);
    for (const fixture of cupByRound.get(round) ?? []) {
      const date = findFreeMatchDate(fixture, preferred, fixtures);
      fixture.scheduledOn = date;
    }
  }

  const winterRound = leagueRounds[Math.floor(leagueRounds.length / 2)] ?? 0;
  const winterIndex = Math.max(0, leagueRounds.indexOf(winterRound));
  const winterDate = addDaysIso(seasonStartDate, winterIndex * 7);

  return {
    fixtures,
    knockoutByeIdsByCompetition,
    seasonStartDate,
    winterDate,
    leagueRounds,
    winterRound,
  };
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
