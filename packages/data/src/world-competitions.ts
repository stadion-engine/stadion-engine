// SPDX-License-Identifier: AGPL-3.0-or-later
/** Readers for the world competition files in data/world/. */
import type {
  ClubWorldCupAllocationEntry,
  ClubWorldCupPreset,
  FixedGroupEntry,
  FixedGroupsTournamentConfig,
  GroupAssignmentMode,
  IntercontinentalPairing,
  MmDd,
  NationsWorldCupAllocationCycle,
  WorldContinentId,
} from "./world-competitions-schema.js";

export class WorldCompetitionsContractError extends Error {
  constructor(path: string, problem: string) {
    super(`${path}: ${problem}`);
    this.name = "WorldCompetitionsContractError";
  }
}

type Json = Readonly<Record<string, unknown>>;

const CONTINENTS = [
  "EU",
  "SA",
  "NA",
  "AS",
  "AF",
  "OC",
] as const satisfies readonly WorldContinentId[];
const GROUP_MODES = [
  "fixed",
  "draw",
  "fixed_with_fallback_draw",
] as const satisfies readonly GroupAssignmentMode[];
const MM_DD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export interface ClubWorldCupFile {
  readonly competitionId: "world_club_world_cup";
  readonly calendarWindowId: string;
  readonly activePreset: string;
  readonly format32: ClubWorldCupPreset;
  readonly format48: ClubWorldCupPreset;
  readonly allocations: Readonly<Record<string, ClubWorldCupAllocationEntry>>;
}

export interface IntercontinentalClubCupFile {
  readonly competitionId: "world_intercontinental_club_cup";
  readonly entrants: 6;
  readonly totalMatches: 5;
  readonly evenYear: IntercontinentalPairing;
  readonly oddYear: IntercontinentalPairing;
  readonly activeMode: string;
}

export interface NationsWorldCupFile {
  readonly competitionId: "world_nations_world_cup";
  readonly fieldSize: 48;
  readonly totalMatches: 104;
  readonly allocationCycles: Readonly<Record<string, NationsWorldCupAllocationCycle>>;
}

export interface WorldCompetitionsPack {
  readonly clubWorldCup: ClubWorldCupFile;
  readonly intercontinentalClubCup: IntercontinentalClubCupFile;
  readonly nationsWorldCup: NationsWorldCupFile;
  readonly fixedGroups: FixedGroupsTournamentConfig;
}

function object(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new WorldCompetitionsContractError(path, "expected an object");
  }
  return value as Json;
}

function list(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new WorldCompetitionsContractError(path, "expected a list");
  }
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new WorldCompetitionsContractError(path, "expected text");
  }
  return value;
}

function count(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new WorldCompetitionsContractError(path, "expected a whole number");
  }
  return value;
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new WorldCompetitionsContractError(path, "expected true or false");
  }
  return value;
}

function oneOf<T extends string | number>(value: unknown, allowed: readonly T[], path: string): T {
  const found = allowed.find((item) => item === value);
  if (found === undefined) {
    throw new WorldCompetitionsContractError(path, `expected one of ${allowed.join(", ")}`);
  }
  return found;
}

function mmDd(value: unknown, path: string): MmDd {
  const date = text(value, path);
  if (!MM_DD.test(date)) {
    throw new WorldCompetitionsContractError(path, `expected MM-DD, found ${date}`);
  }
  return date as MmDd;
}

function continentSlots(value: unknown, path: string): Readonly<Record<WorldContinentId, number>> {
  const row = object(value, path);
  const slots = {} as Record<WorldContinentId, number>;
  for (const continent of CONTINENTS) {
    slots[continent] = count(row[continent], `${path}.${continent}`);
  }
  return slots;
}

function parsePreset(value: unknown, path: string, fieldSize: 32 | 48): ClubWorldCupPreset {
  const row = object(value, path);
  const cap = object(row.countryCap, `${path}.countryCap`);
  const groups = oneOf(
    count(row.groups, `${path}.groups`),
    fieldSize === 32 ? [8] : [12],
    `${path}.groups`,
  );
  const matches = oneOf(
    count(row.totalMatches, `${path}.totalMatches`),
    fieldSize === 32 ? [63] : [103],
    `${path}.totalMatches`,
  );
  return {
    enabled: flag(row.enabled, `${path}.enabled`),
    fieldSize,
    groups: groups as 8 | 12,
    clubsPerGroup: 4,
    groupMatchesPerClub: 3,
    advancePerGroup: 2,
    bestThirdsAdvance: oneOf(
      count(row.bestThirdsAdvance, `${path}.bestThirdsAdvance`),
      fieldSize === 32 ? [0] : [8],
      `${path}.bestThirdsAdvance`,
    ) as 0 | 8,
    knockoutRounds: list(row.knockoutRounds, `${path}.knockoutRounds`).map((item, index) =>
      text(item, `${path}.knockoutRounds[${index}]`),
    ),
    singleLegKnockout: flag(row.singleLegKnockout, `${path}.singleLegKnockout`),
    thirdPlaceMatch: flag(row.thirdPlaceMatch, `${path}.thirdPlaceMatch`),
    totalMatches: matches as 63 | 103,
    maxMatchesForChampion: oneOf(
      count(row.maxMatchesForChampion, `${path}.maxMatchesForChampion`),
      fieldSize === 32 ? [7] : [8],
      `${path}.maxMatchesForChampion`,
    ) as 7 | 8,
    countryCap: {
      maxClubsPerCountry: count(cap.maxClubsPerCountry, `${path}.countryCap.maxClubsPerCountry`),
      exceptionForMultipleContinentalChampions: flag(
        cap.exceptionForMultipleContinentalChampions,
        `${path}.countryCap.exceptionForMultipleContinentalChampions`,
      ),
      ...(typeof cap.note === "string" ? { note: cap.note } : {}),
    },
  };
}

function parseAllocation(value: unknown, path: string): ClubWorldCupAllocationEntry {
  const row = object(value, path);
  return {
    slots: count(row.slots, `${path}.slots`),
    championsFromCycle: count(row.championsFromCycle, `${path}.championsFromCycle`),
    rankingSlotsBase: count(row.rankingSlotsBase, `${path}.rankingSlotsBase`),
    ...(typeof row.sourceCompetitionId === "string"
      ? { sourceCompetitionId: row.sourceCompetitionId }
      : {}),
    ...(typeof row.selectionRule === "string" ? { selectionRule: row.selectionRule } : {}),
    ...(typeof row.note === "string" ? { note: row.note } : {}),
  };
}

export function parseClubWorldCup(value: unknown): ClubWorldCupFile {
  const row = object(value, "clubWorldCup");
  if (text(row.competitionId, "clubWorldCup.competitionId") !== "world_club_world_cup") {
    throw new WorldCompetitionsContractError(
      "clubWorldCup.competitionId",
      "expected world_club_world_cup",
    );
  }
  const presets = object(row.presets, "clubWorldCup.presets");
  const format32 = parsePreset(presets.format_32, "clubWorldCup.presets.format_32", 32);
  const format48 = parsePreset(
    presets.format_48_optional,
    "clubWorldCup.presets.format_48_optional",
    48,
  );
  const allocationsRow = object(
    format32Allocations(presets),
    "clubWorldCup.presets.format_32.allocations",
  );
  const allocations: Record<string, ClubWorldCupAllocationEntry> = {};
  let slots = 0;
  for (const [key, entry] of Object.entries(allocationsRow)) {
    const parsed = parseAllocation(entry, `clubWorldCup.allocations.${key}`);
    allocations[key] = parsed;
    slots += parsed.slots;
  }
  if (slots !== 32) {
    throw new WorldCompetitionsContractError("clubWorldCup.allocations", `slot sum ${slots} != 32`);
  }
  const cadence = object(row.cadence, "clubWorldCup.cadence");
  const window = object(cadence.windowDates, "clubWorldCup.cadence.windowDates");
  mmDd(window.start, "clubWorldCup.cadence.windowDates.start");
  mmDd(window.end, "clubWorldCup.cadence.windowDates.end");
  return {
    competitionId: "world_club_world_cup",
    calendarWindowId: text(row.calendarWindowId, "clubWorldCup.calendarWindowId"),
    activePreset: text(row.activePreset, "clubWorldCup.activePreset"),
    format32,
    format48,
    allocations,
  };
}

function format32Allocations(presets: Json): unknown {
  const format32 = object(presets.format_32, "clubWorldCup.presets.format_32");
  return format32.allocations;
}

function parsePairing(value: unknown, path: string): IntercontinentalPairing {
  const row = object(value, path);
  const stage1 = object(row.stage1Playoff, `${path}.stage1Playoff`);
  const stage2a = object(row.stage2aRegionalCup, `${path}.stage2aRegionalCup`);
  return {
    stage1Playoff: {
      hostContinent: oneOf(
        text(stage1.hostContinent, `${path}.stage1Playoff.hostContinent`),
        ["AS", "AF"],
        `${path}.stage1Playoff.hostContinent`,
      ),
      awayContinent: oneOf(
        text(stage1.awayContinent, `${path}.stage1Playoff.awayContinent`),
        ["OC"],
        `${path}.stage1Playoff.awayContinent`,
      ),
    },
    stage2aRegionalCup: {
      byeContinent: oneOf(
        text(stage2a.byeContinent, `${path}.stage2aRegionalCup.byeContinent`),
        ["AS", "AF"],
        `${path}.stage2aRegionalCup.byeContinent`,
      ),
      challenger: oneOf(
        text(stage2a.challenger, `${path}.stage2aRegionalCup.challenger`),
        ["winner_stage_1"],
        `${path}.stage2aRegionalCup.challenger`,
      ),
      hostContinent: oneOf(
        text(stage2a.hostContinent, `${path}.stage2aRegionalCup.hostContinent`),
        ["AS", "AF"],
        `${path}.stage2aRegionalCup.hostContinent`,
      ),
    },
  };
}

export function parseIntercontinentalClubCup(value: unknown): IntercontinentalClubCupFile {
  const row = object(value, "intercontinentalClubCup");
  if (
    text(row.competitionId, "intercontinentalClubCup.competitionId") !==
    "world_intercontinental_club_cup"
  ) {
    throw new WorldCompetitionsContractError(
      "intercontinentalClubCup.competitionId",
      "expected world_intercontinental_club_cup",
    );
  }
  const cadence = object(row.cadence, "intercontinentalClubCup.cadence");
  const entrants = oneOf(
    count(cadence.entrants, "intercontinentalClubCup.cadence.entrants"),
    [6],
    "intercontinentalClubCup.cadence.entrants",
  );
  const totalMatches = oneOf(
    count(cadence.totalMatches, "intercontinentalClubCup.cadence.totalMatches"),
    [5],
    "intercontinentalClubCup.cadence.totalMatches",
  );
  const alternation = object(row.evenOddAlternation, "intercontinentalClubCup.evenOddAlternation");
  const modes = object(row.calendarModes, "intercontinentalClubCup.calendarModes");
  return {
    competitionId: "world_intercontinental_club_cup",
    entrants: entrants as 6,
    totalMatches: totalMatches as 5,
    evenYear: parsePairing(
      alternation.evenYear,
      "intercontinentalClubCup.evenOddAlternation.evenYear",
    ),
    oddYear: parsePairing(
      alternation.oddYear,
      "intercontinentalClubCup.evenOddAlternation.oddYear",
    ),
    activeMode: text(modes.activeMode, "intercontinentalClubCup.calendarModes.activeMode"),
  };
}

function parseCycle(value: unknown, path: string): NationsWorldCupAllocationCycle {
  const row = object(value, path);
  const playoffEntrantsTotal = oneOf(
    count(row.playoffEntrantsTotal, `${path}.playoffEntrantsTotal`),
    [6, 8],
    `${path}.playoffEntrantsTotal`,
  );
  return {
    playoffFormatId: oneOf(
      text(row.playoffFormatId, `${path}.playoffFormatId`),
      ["playoff_6", "playoff_8"],
      `${path}.playoffFormatId`,
    ),
    directSlots: continentSlots(row.directSlots, `${path}.directSlots`),
    playoffSlots: continentSlots(row.playoffSlots, `${path}.playoffSlots`),
    directTotal: count(row.directTotal, `${path}.directTotal`),
    playoffEntrantsTotal: playoffEntrantsTotal as 6 | 8,
    playoffQualifiers: 2,
    finalTotal: 48,
  };
}

export function parseNationsWorldCup(value: unknown): NationsWorldCupFile {
  const row = object(value, "nationsWorldCup");
  if (text(row.competitionId, "nationsWorldCup.competitionId") !== "world_nations_world_cup") {
    throw new WorldCompetitionsContractError(
      "nationsWorldCup.competitionId",
      "expected world_nations_world_cup",
    );
  }
  const format = object(row.format, "nationsWorldCup.format");
  const cycles = object(row.allocationCycles, "nationsWorldCup.allocationCycles");
  const allocationCycles: Record<string, NationsWorldCupAllocationCycle> = {};
  for (const [name, cycle] of Object.entries(cycles)) {
    allocationCycles[name] = parseCycle(cycle, `nationsWorldCup.allocationCycles.${name}`);
  }
  return {
    competitionId: "world_nations_world_cup",
    fieldSize: oneOf(
      count(format.fieldSize, "nationsWorldCup.format.fieldSize"),
      [48],
      "nationsWorldCup.format.fieldSize",
    ) as 48,
    totalMatches: oneOf(
      count(format.totalMatches, "nationsWorldCup.format.totalMatches"),
      [104],
      "nationsWorldCup.format.totalMatches",
    ) as 104,
    allocationCycles,
  };
}

function parseFixedGroup(value: unknown, path: string): FixedGroupEntry {
  const row = object(value, path);
  return {
    groupId: text(row.groupId, `${path}.groupId`),
    slotOrder: count(row.slotOrder, `${path}.slotOrder`),
    teamIds: list(row.teamIds, `${path}.teamIds`).map((item, index) =>
      text(item, `${path}.teamIds[${index}]`),
    ),
  };
}

export function parseFixedGroups(value: unknown): FixedGroupsTournamentConfig {
  const row = object(value, "fixedGroups");
  const example = object(row.exampleTournament, "fixedGroups.exampleTournament");
  const groups = list(example.fixedGroups, "fixedGroups.exampleTournament.fixedGroups").map(
    (item, index) => parseFixedGroup(item, `fixedGroups.exampleTournament.fixedGroups[${index}]`),
  );
  const expectedGroups = count(
    example.expectedGroups,
    "fixedGroups.exampleTournament.expectedGroups",
  );
  const expectedTeamsPerGroup = count(
    example.expectedTeamsPerGroup,
    "fixedGroups.exampleTournament.expectedTeamsPerGroup",
  );
  if (groups.length !== expectedGroups) {
    throw new WorldCompetitionsContractError(
      "fixedGroups.exampleTournament.fixedGroups",
      "group count mismatch",
    );
  }
  const seen = new Set<string>();
  for (const [index, group] of groups.entries()) {
    if (group.slotOrder !== index) {
      throw new WorldCompetitionsContractError(
        `fixedGroups.exampleTournament.fixedGroups[${index}].slotOrder`,
        "slotOrder must preserve declared order",
      );
    }
    if (group.teamIds.length !== expectedTeamsPerGroup) {
      throw new WorldCompetitionsContractError(
        `fixedGroups.exampleTournament.fixedGroups[${index}].teamIds`,
        "group team count mismatch",
      );
    }
    for (const teamId of group.teamIds) {
      if (seen.has(teamId)) {
        throw new WorldCompetitionsContractError(
          `fixedGroups.exampleTournament.fixedGroups[${index}].teamIds`,
          `duplicate teamId ${teamId}`,
        );
      }
      seen.add(teamId);
    }
  }
  return {
    competitionId: text(example.competitionId, "fixedGroups.exampleTournament.competitionId"),
    editionYear: count(example.editionYear, "fixedGroups.exampleTournament.editionYear"),
    groupAssignmentMode: oneOf(
      text(row.groupAssignmentMode, "fixedGroups.groupAssignmentMode"),
      GROUP_MODES,
      "fixedGroups.groupAssignmentMode",
    ),
    strictFixedGroups: flag(row.strictFixedGroups, "fixedGroups.strictFixedGroups"),
    reshuffleOnLoad: flag(row.reshuffleOnLoad, "fixedGroups.reshuffleOnLoad"),
    expectedGroups,
    expectedTeamsPerGroup,
    fixedGroups: groups,
  };
}

export function parseWorldCompetitions(files: {
  readonly clubWorldCup: unknown;
  readonly intercontinentalClubCup: unknown;
  readonly nationsWorldCup: unknown;
  readonly fixedGroups: unknown;
}): WorldCompetitionsPack {
  return {
    clubWorldCup: parseClubWorldCup(files.clubWorldCup),
    intercontinentalClubCup: parseIntercontinentalClubCup(files.intercontinentalClubCup),
    nationsWorldCup: parseNationsWorldCup(files.nationsWorldCup),
    fixedGroups: parseFixedGroups(files.fixedGroups),
  };
}
