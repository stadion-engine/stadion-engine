// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Athlete, Participant } from "@stadion-engine/kernel";
import { type FootballAttributes, type FootballPosition } from "./attributes.js";
import { FOOTBALL_FORMATIONS } from "./formations.js";
import { isAvailable } from "./progression.js";
import type { FootballLineupPlayer } from "./sheet.js";

/** Default 4-3-3 slot order used by auto XI and the manager editor. */
export const FOOTBALL_STARTING_SHAPE: FootballPosition[] = [...FOOTBALL_FORMATIONS["4-3-3"].shape];

/** Named matchday substitutes (not including the starting XI). */
export const FOOTBALL_BENCH_SIZE = 7;

/** Campaign-persisted preferred XI slot. */
export interface FootballLineupSlot {
  athleteId: string;
  position: FootballPosition;
}

export type ValidateFootballLineupResult =
  { ok: true; slots: FootballLineupSlot[] } | { ok: false; reason: string };

export type ValidateFootballBenchResult =
  { ok: true; athleteIds: string[] } | { ok: false; reason: string };

function abilityScore(athlete: Athlete<FootballAttributes>): number {
  return athlete.currentAbility * athlete.form - athlete.fatigue * 0.25;
}

function toLineupPlayer(
  athlete: Athlete<FootballAttributes>,
  position: FootballPosition,
): FootballLineupPlayer {
  return {
    athleteId: athlete.id,
    position,
    attributes: athlete.attributes,
    form: athlete.form,
    fatigue: athlete.fatigue,
    ...(athlete.consistency === undefined ? {} : { consistency: athlete.consistency }),
    ...(athlete.bigGame === undefined ? {} : { bigGame: athlete.bigGame }),
  };
}

/**
 * Validates a preferred XI: exactly 11 slots. Filled slots must be unique,
 * available squad members. Empty `athleteId` marks a vacant tactics slot
 * (filled automatically at match kickoff).
 */
export function validateFootballLineup(
  participant: Participant,
  athletes: Record<string, Athlete<FootballAttributes>>,
  slots: readonly FootballLineupSlot[],
): ValidateFootballLineupResult {
  if (slots.length !== 11) {
    return { ok: false, reason: "lineup must have exactly 11 slots" };
  }

  const squad = new Set(participant.squad.map(String));
  const seen = new Set<string>();
  const normalized: FootballLineupSlot[] = [];

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]!;
    const id = String(slot.athleteId ?? "");
    const position = slot.position || FOOTBALL_STARTING_SHAPE[i] || "mf";
    if (!id) {
      normalized.push({ athleteId: "", position });
      continue;
    }
    if (!squad.has(id)) {
      return { ok: false, reason: `athlete ${id} is not in the squad` };
    }
    if (seen.has(id)) {
      return { ok: false, reason: `duplicate athlete ${id} in lineup` };
    }
    const athlete = athletes[id];
    if (!athlete || !isAvailable(athlete)) {
      return { ok: false, reason: `athlete ${id} is unavailable` };
    }
    seen.add(id);
    normalized.push({ athleteId: id, position });
  }

  return { ok: true, slots: normalized };
}

/** Build match sheet players from validated slots. */
export function lineupPlayersFromSlots(
  athletes: Record<string, Athlete<FootballAttributes>>,
  slots: readonly FootballLineupSlot[],
): FootballLineupPlayer[] {
  const out: FootballLineupPlayer[] = [];
  for (const slot of slots) {
    const athlete = athletes[slot.athleteId];
    if (!athlete) continue;
    out.push(toLineupPlayer(athlete, slot.position));
  }
  return out;
}

/**
 * Prefer campaign slots when valid; vacant preferred slots are auto-filled
 * from the remaining available squad. Falls back to a full auto XI otherwise.
 */
export function resolveStartingEleven(
  participant: Participant,
  athletes: Record<string, Athlete<FootballAttributes>>,
  preferred?: readonly FootballLineupSlot[] | null,
): FootballLineupPlayer[] {
  if (preferred && preferred.length > 0) {
    const validated = validateFootballLineup(participant, athletes, preferred);
    if (validated.ok) {
      const used = new Set(
        validated.slots.map((slot) => slot.athleteId).filter((id) => Boolean(id)),
      );
      const available = participant.squad
        .map((id) => athletes[String(id)])
        .filter((athlete): athlete is Athlete<FootballAttributes> =>
          Boolean(athlete && isAvailable(athlete) && !used.has(athlete.id)),
        )
        .sort((a, b) => abilityScore(b) - abilityScore(a));

      const filled: FootballLineupSlot[] = validated.slots.map((slot) => {
        if (slot.athleteId) return slot;
        const byPosition = available.find(
          (athlete) => !used.has(athlete.id) && athlete.positions.includes(slot.position),
        );
        const filler = byPosition ?? available.find((athlete) => !used.has(athlete.id));
        if (!filler) return slot;
        used.add(filler.id);
        return { athleteId: filler.id, position: slot.position };
      });

      if (filled.every((slot) => Boolean(slot.athleteId))) {
        return lineupPlayersFromSlots(athletes, filled);
      }
    }
  }
  return selectStartingEleven(participant, athletes);
}

/**
 * Picks an 11 from the squad for Level-1 sheets.
 * Falls back across positions when injuries deplete a sector.
 */
export function selectStartingEleven(
  participant: Participant,
  athletes: Record<string, Athlete<FootballAttributes>>,
): FootballLineupPlayer[] {
  const available = participant.squad
    .map((id) => athletes[id])
    .filter((athlete): athlete is Athlete<FootballAttributes> =>
      Boolean(athlete && isAvailable(athlete)),
    )
    .sort((a, b) => abilityScore(b) - abilityScore(a));

  const selectedIds = new Set<string>();
  const lineup: FootballLineupPlayer[] = [];

  for (const position of FOOTBALL_STARTING_SHAPE) {
    const candidate =
      available.find(
        (athlete) => !selectedIds.has(athlete.id) && athlete.positions.includes(position),
      ) ?? available.find((athlete) => !selectedIds.has(athlete.id));

    if (!candidate) {
      break;
    }

    selectedIds.add(candidate.id);
    lineup.push(toLineupPlayer(candidate, position));
  }

  // Emergency fill if injuries leave fewer than 11 distinct players.
  while (lineup.length < 11) {
    const filler = available.find((athlete) => !selectedIds.has(athlete.id));
    if (!filler) {
      const any = available[0] ?? Object.values(athletes)[0];
      if (!any) break;
      lineup.push({
        athleteId: any.id,
        position: FOOTBALL_STARTING_SHAPE[lineup.length] ?? "mf",
        attributes: any.attributes,
        form: Math.max(0.7, any.form - 0.15),
      });
      break;
    }
    selectedIds.add(filler.id);
    lineup.push({
      athleteId: filler.id,
      position: FOOTBALL_STARTING_SHAPE[lineup.length] ?? "mf",
      attributes: filler.attributes,
      form: filler.form,
    });
  }

  return lineup;
}

/** Default preferred slots from auto XI (for seeding the manager editor). */
export function preferredSlotsFromAutoXi(
  participant: Participant,
  athletes: Record<string, Athlete<FootballAttributes>>,
): FootballLineupSlot[] {
  return selectStartingEleven(participant, athletes).map((player) => ({
    athleteId: player.athleteId,
    position: player.position,
  }));
}

/**
 * Validates a named bench: at most FOOTBALL_BENCH_SIZE unique squad members,
 * none overlapping the starting XI.
 */
export function validateFootballBench(
  participant: Participant,
  athletes: Record<string, Athlete<FootballAttributes>>,
  athleteIds: readonly string[],
  startingIds: ReadonlySet<string>,
): ValidateFootballBenchResult {
  if (athleteIds.length > FOOTBALL_BENCH_SIZE) {
    return { ok: false, reason: `bench must have at most ${FOOTBALL_BENCH_SIZE} players` };
  }
  const squad = new Set(participant.squad.map(String));
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of athleteIds) {
    const id = String(raw);
    if (!squad.has(id)) {
      return { ok: false, reason: `athlete ${id} is not in the squad` };
    }
    if (startingIds.has(id)) {
      return { ok: false, reason: `athlete ${id} is already in the starting XI` };
    }
    if (seen.has(id)) {
      return { ok: false, reason: `duplicate athlete ${id} on the bench` };
    }
    const athlete = athletes[id];
    if (!athlete || !isAvailable(athlete)) {
      return { ok: false, reason: `athlete ${id} is unavailable` };
    }
    seen.add(id);
    normalized.push(id);
  }
  return { ok: true, athleteIds: normalized };
}

/** Top remaining CA outside the XI — used when no bench is saved yet. */
export function defaultBenchAthleteIds(
  participant: Participant,
  athletes: Record<string, Athlete<FootballAttributes>>,
  startingIds: ReadonlySet<string>,
  size = FOOTBALL_BENCH_SIZE,
): string[] {
  return participant.squad
    .map((id) => athletes[String(id)])
    .filter((athlete): athlete is Athlete<FootballAttributes> =>
      Boolean(athlete && isAvailable(athlete) && !startingIds.has(athlete.id)),
    )
    .sort((a, b) => abilityScore(b) - abilityScore(a) || a.name.localeCompare(b.name))
    .slice(0, size)
    .map((athlete) => athlete.id);
}
