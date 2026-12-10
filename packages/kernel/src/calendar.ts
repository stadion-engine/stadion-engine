// SPDX-License-Identifier: AGPL-3.0-or-later
import { fixtureId, type CompetitionId, type ParticipantId } from "./ids.js";
import type { Fixture, MatchOutcome } from "./types.js";

export interface RoundRobinOptions {
  competitionId: CompetitionId;
  participantIds: readonly ParticipantId[];
  /** 1 = single round-robin, 2 = home and away. */
  legs?: 1 | 2;
}

export interface KnockoutBracketOptions {
  competitionId: CompetitionId;
  participantIds: readonly ParticipantId[];
  /** 1 = single leg, 2 = home and away (aggregate). */
  legs?: 1 | 2;
  /** 1-based round index for the opening phase (default 1). */
  startingRound?: number;
}

/**
 * Builds a circle-method round-robin schedule.
 * Odd participant counts get a synthetic bye slot that is skipped in fixtures.
 */
export function generateRoundRobinFixtures(options: RoundRobinOptions): Fixture[] {
  const legs = options.legs ?? 2;
  const competitionId = options.competitionId;
  const input = [...options.participantIds];

  if (input.length < 2) {
    return [];
  }

  const slots: Array<ParticipantId | null> = input.length % 2 === 0 ? [...input] : [...input, null];
  const n = slots.length;
  const roundsPerLeg = n - 1;
  const half = n / 2;
  const fixtures: Fixture[] = [];
  let fixtureSerial = 0;

  for (let leg = 0; leg < legs; leg += 1) {
    const arrangement: Array<ParticipantId | null> = [...slots];

    for (let roundOffset = 0; roundOffset < roundsPerLeg; roundOffset += 1) {
      const round = leg * roundsPerLeg + roundOffset + 1;

      for (let i = 0; i < half; i += 1) {
        let home = arrangement[i] ?? null;
        let away = arrangement[n - 1 - i] ?? null;
        if (!home || !away) {
          continue;
        }

        if (leg === 1) {
          const swappedHome = away;
          const swappedAway = home;
          home = swappedHome;
          away = swappedAway;
        }

        fixtureSerial += 1;
        fixtures.push({
          id: fixtureId(`${competitionId}-r${round}-f${fixtureSerial}`),
          competitionId,
          round,
          participantIds: [home, away],
        });
      }

      // Rotate all but the first slot clockwise.
      const fixed = arrangement[0] ?? null;
      const rest = arrangement.slice(1);
      const last = rest.pop();
      if (last === undefined) {
        break;
      }
      arrangement.splice(0, arrangement.length, fixed, last, ...rest);
    }
  }

  return fixtures;
}

export function groupFixturesByRound(fixtures: readonly Fixture[]): Map<number, Fixture[]> {
  const byRound = new Map<number, Fixture[]>();
  for (const fixture of fixtures) {
    const bucket = byRound.get(fixture.round) ?? [];
    bucket.push(fixture);
    byRound.set(fixture.round, bucket);
  }
  return byRound;
}

function nextPowerOfTwo(value: number): number {
  let power = 1;
  while (power < value) power *= 2;
  return power;
}

/**
 * Builds the opening knockout round. Non-power-of-two fields get byes:
 * the highest-seeded clubs (first in `participantIds`) advance automatically and
 * are paired among themselves / with winners via later `advanceKnockoutAfterResults`.
 *
 * For MVP, byes are represented by omitting those clubs from round-1 fixtures;
 * call `listKnockoutByes` to collect automatic advancers for the next phase seed list.
 */
export function generateKnockoutBracket(options: KnockoutBracketOptions): Fixture[] {
  const legs = options.legs ?? 1;
  const startingRound = options.startingRound ?? 1;
  const competitionId = options.competitionId;
  const participants = [...options.participantIds];
  if (participants.length < 2) return [];

  const bracketSize = nextPowerOfTwo(participants.length);
  const byeCount = bracketSize - participants.length;
  // First `byeCount` clubs receive byes; the rest play in round 1.
  const playing = participants.slice(byeCount);
  const fixtures: Fixture[] = [];
  let fixtureSerial = 0;

  for (let i = 0; i < playing.length; i += 2) {
    const home = playing[i];
    const away = playing[i + 1];
    if (!home || !away) break;

    fixtureSerial += 1;
    fixtures.push({
      id: fixtureId(`${competitionId}-r${startingRound}-f${fixtureSerial}`),
      competitionId,
      round: startingRound,
      participantIds: [home, away],
    });

    if (legs === 2) {
      fixtureSerial += 1;
      fixtures.push({
        id: fixtureId(`${competitionId}-r${startingRound}-f${fixtureSerial}`),
        competitionId,
        round: startingRound,
        participantIds: [away, home],
      });
    }
  }

  return fixtures;
}

/** Clubs that receive an opening-round bye (first N when field size is not a power of two). */
export function listKnockoutByes(participantIds: readonly ParticipantId[]): ParticipantId[] {
  if (participantIds.length < 2) return [];
  const bracketSize = nextPowerOfTwo(participantIds.length);
  const byeCount = bracketSize - participantIds.length;
  return participantIds.slice(0, byeCount);
}

function scoreFor(outcome: MatchOutcome, participantId: ParticipantId): number {
  const score = outcome.scores[participantId];
  if (score === undefined) {
    throw new Error(`match outcome missing score for ${participantId}`);
  }
  return score;
}

/**
 * Deterministic tie-break for knockout aggregates when scores are level:
 * lexicographically smaller participant id advances (MVP; no penalties yet).
 */
export function resolveKnockoutWinner(
  homeId: ParticipantId,
  awayId: ParticipantId,
  homeGoals: number,
  awayGoals: number,
): ParticipantId {
  if (homeGoals > awayGoals) return homeId;
  if (awayGoals > homeGoals) return awayId;
  return homeId < awayId ? homeId : awayId;
}

export interface KnockoutTie {
  /** Stable key for pairing first/second legs. */
  key: string;
  homeId: ParticipantId;
  awayId: ParticipantId;
  fixtures: Fixture[];
}

/** Groups knockout fixtures of one round into ties (1 or 2 legs). */
export function groupKnockoutTies(roundFixtures: readonly Fixture[], legs: 1 | 2): KnockoutTie[] {
  if (legs === 1) {
    return roundFixtures.map((fixture) => {
      const homeId = fixture.participantIds[0]!;
      const awayId = fixture.participantIds[1]!;
      return {
        key: `${homeId}:${awayId}`,
        homeId,
        awayId,
        fixtures: [fixture],
      };
    });
  }

  const ties = new Map<string, KnockoutTie>();
  for (const fixture of roundFixtures) {
    const a = fixture.participantIds[0]!;
    const b = fixture.participantIds[1]!;
    const key = [a, b].sort().join(":");
    const existing = ties.get(key);
    if (existing) {
      existing.fixtures.push(fixture);
      continue;
    }
    ties.set(key, {
      key,
      homeId: a,
      awayId: b,
      fixtures: [fixture],
    });
  }
  return [...ties.values()];
}

export function isKnockoutTieComplete(tie: KnockoutTie, legs: 1 | 2): boolean {
  if (tie.fixtures.length < legs) return false;
  return tie.fixtures.every((fixture) => fixture.result !== undefined);
}

export function winnerOfKnockoutTie(tie: KnockoutTie): ParticipantId | undefined {
  if (!tie.fixtures.every((fixture) => fixture.result)) return undefined;

  let goalsA = 0;
  let goalsB = 0;
  const a = tie.homeId;
  const b = tie.awayId;
  for (const fixture of tie.fixtures) {
    const outcome = fixture.result!;
    const home = fixture.participantIds[0]!;
    const away = fixture.participantIds[1]!;
    const homeScore = scoreFor(outcome, home);
    const awayScore = scoreFor(outcome, away);
    if (home === a) goalsA += homeScore;
    else if (home === b) goalsB += homeScore;
    if (away === a) goalsA += awayScore;
    else if (away === b) goalsB += awayScore;
  }
  return resolveKnockoutWinner(a, b, goalsA, goalsB);
}

export interface AdvanceKnockoutOptions {
  competitionId: CompetitionId;
  /** All fixtures already in the competition (any round). */
  fixtures: Fixture[];
  legs: 1 | 2;
  /**
   * Automatic advancers into the round that just finished playing
   * (opening-round byes). Only used when building round 2 from round 1.
   */
  byeParticipantIds?: readonly ParticipantId[];
  /** Optional starting serial for new fixture ids. */
  nextSerial?: number;
}

export interface AdvanceKnockoutResult {
  /** Newly created fixtures for the next round (empty if cup finished or round incomplete). */
  nextFixtures: Fixture[];
  /** Winners that advanced (including byes when applicable). */
  advancers: ParticipantId[];
  /** True when a champion has been decided (single remaining winner, no next fixtures). */
  complete: boolean;
}

/**
 * When every tie of the latest round is complete, emits the next-round fixtures.
 * Pairing: advancers sorted by id, then adjacent pairs (deterministic).
 */
export function advanceKnockoutAfterResults(
  options: AdvanceKnockoutOptions,
): AdvanceKnockoutResult {
  const competitionFixtures = options.fixtures.filter(
    (fixture) => fixture.competitionId === options.competitionId,
  );
  if (competitionFixtures.length === 0) {
    return { nextFixtures: [], advancers: [], complete: false };
  }

  const maxRound = Math.max(...competitionFixtures.map((fixture) => fixture.round));
  const roundFixtures = competitionFixtures.filter((fixture) => fixture.round === maxRound);
  const ties = groupKnockoutTies(roundFixtures, options.legs);

  if (ties.length === 0 || !ties.every((tie) => isKnockoutTieComplete(tie, options.legs))) {
    return { nextFixtures: [], advancers: [], complete: false };
  }

  const winners = ties
    .map((tie) => winnerOfKnockoutTie(tie))
    .filter((id): id is ParticipantId => id !== undefined);

  const includeByes = maxRound === 1 ? [...(options.byeParticipantIds ?? [])] : [];
  const advancers = [...winners, ...includeByes].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (advancers.length <= 1) {
    return { nextFixtures: [], advancers, complete: advancers.length === 1 };
  }

  // Avoid recreating the next round if it already exists.
  const nextRound = maxRound + 1;
  if (competitionFixtures.some((fixture) => fixture.round === nextRound)) {
    return { nextFixtures: [], advancers, complete: false };
  }

  let serial = options.nextSerial ?? competitionFixtures.length + 1;
  const nextFixtures: Fixture[] = [];
  for (let i = 0; i + 1 < advancers.length; i += 2) {
    const home = advancers[i]!;
    const away = advancers[i + 1]!;
    nextFixtures.push({
      id: fixtureId(`${options.competitionId}-r${nextRound}-f${serial}`),
      competitionId: options.competitionId,
      round: nextRound,
      participantIds: [home, away],
    });
    serial += 1;
    if (options.legs === 2) {
      nextFixtures.push({
        id: fixtureId(`${options.competitionId}-r${nextRound}-f${serial}`),
        competitionId: options.competitionId,
        round: nextRound,
        participantIds: [away, home],
      });
      serial += 1;
    }
  }

  // Odd advancer count after byes+winners: last club gets a bye into the following round
  // by leaving them unpaired — they must be re-injected when that next round completes.
  // For MVP bracket sizes that are powers of two after byes, this should not happen.
  return { nextFixtures, advancers, complete: false };
}
