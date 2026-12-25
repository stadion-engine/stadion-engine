// SPDX-License-Identifier: AGPL-3.0-or-later
/** Readers for the calendar files, in the order World -> Continental -> National. */
import type {
  ContinentCalendarConfig,
  ContinentId,
  ContinentalReservedWindow,
  DateWindow,
  DayOfWeekShort,
  LeagueFormatType,
  MmDd,
  NationalFallbackProfile,
  NationalOverrideConfig,
  RelegationMethod,
  SeasonCycleType,
  SplitPointRule,
  WorldCalendarConfig,
  WorldReservedWindow,
} from "./calendar-schema.js";

export class CalendarContractError extends Error {
  constructor(path: string, problem: string) {
    super(`${path}: ${problem}`);
    this.name = "CalendarContractError";
  }
}

type Json = Readonly<Record<string, unknown>>;

const CONTINENTS = ["EU", "SA", "AS", "AF", "NA", "OC"] as const satisfies readonly ContinentId[];
const CYCLES = [
  "cross_year",
  "calendar_year",
  "apertura_clausura_cross",
  "apertura_clausura_civil",
  "southern_hemisphere",
] as const satisfies readonly SeasonCycleType[];
const FORMATS = [
  "league_round_robin",
  "league_split",
  "apertura_clausura",
  "league_with_playoffs",
  "group_knockout",
  "league_phase_knockout",
  "pure_knockout",
  "league_cup_hybrid",
  "state_championship",
  "super_cup",
] as const satisfies readonly LeagueFormatType[];
const RELEGATION = [
  "season_points",
  "multi_year_average",
] as const satisfies readonly RelegationMethod[];
const SPLIT_POINTS = [
  "none",
  "keep_full",
  "halve_points",
] as const satisfies readonly SplitPointRule[];
const WEEKDAYS = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
] as const satisfies readonly DayOfWeekShort[];
const MM_DD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function object(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CalendarContractError(path, "expected an object");
  }
  return value as Json;
}

function list(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new CalendarContractError(path, "expected a list");
  }
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new CalendarContractError(path, "expected text");
  }
  return value;
}

function count(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new CalendarContractError(path, "expected a whole number");
  }
  return value;
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    throw new CalendarContractError(path, "expected true or false");
  }
  return value;
}

function oneOf<T extends string | number>(value: unknown, allowed: readonly T[], path: string): T {
  const found = allowed.find((item) => item === value);
  if (found === undefined) {
    throw new CalendarContractError(path, `expected one of ${allowed.join(", ")}`);
  }
  return found;
}

function mmDd(value: unknown, path: string): MmDd {
  const date = text(value, path);
  if (!MM_DD.test(date)) {
    throw new CalendarContractError(path, `expected MM-DD, found ${date}`);
  }
  return date as MmDd;
}

function dateWindow(value: unknown, path: string): DateWindow {
  const row = object(value, path);
  return {
    start: mmDd(row["start"], `${path}.start`),
    end: mmDd(row["end"], `${path}.end`),
    ...(row["note"] === undefined ? {} : { note: text(row["note"], `${path}.note`) }),
  };
}

function worldWindow(value: unknown, path: string): WorldReservedWindow {
  const row = object(value, path);
  const optionalCount = (key: string): number | undefined =>
    row[key] === undefined ? undefined : count(row[key], `${path}.${key}`);
  const optionalFlag = (key: string): boolean | undefined =>
    row[key] === undefined ? undefined : flag(row[key], `${path}.${key}`);
  const release = optionalCount("releaseBufferDays");
  const recovery = optionalCount("recoveryBufferDays");
  const domestic = optionalFlag("blockDomesticTopDivisions");
  const crossRollover = optionalFlag("crossRolloverTournament");
  return {
    ...dateWindow(value, path),
    id: text(row["id"], `${path}.id`),
    name: text(row["name"], `${path}.name`),
    priority: oneOf(row["priority"], [0, 1, 2] as const, `${path}.priority`),
    scope: text(row["scope"], `${path}.scope`),
    blockContinentalClubs: flag(row["blockContinentalClubs"], `${path}.blockContinentalClubs`),
    ...(release === undefined ? {} : { releaseBufferDays: release }),
    ...(recovery === undefined ? {} : { recoveryBufferDays: recovery }),
    ...(domestic === undefined ? {} : { blockDomesticTopDivisions: domestic }),
    ...(crossRollover === undefined ? {} : { crossRolloverTournament: crossRollover }),
    ...(row["yearMod4"] === undefined
      ? {}
      : { yearMod4: oneOf(row["yearMod4"], [0, 1, 2, 3] as const, `${path}.yearMod4`) }),
  };
}

/** Layer 0. */
export function parseWorldCalendar(value: unknown): WorldCalendarConfig {
  const root = object(value, "world");
  const base = object(root["calendarBase"], "world.calendarBase");
  const tick = object(base["globalCalendarYearTick"], "world.calendarBase.globalCalendarYearTick");
  const rollover = object(
    base["worldFootballSeasonRollover"],
    "world.calendarBase.worldFootballSeasonRollover",
  );
  const reserved = object(root["reservedDates"], "world.reservedDates");
  const limits = object(root["nationalRolloverConstraints"], "world.nationalRolloverConstraints");
  const windows = (key: string): readonly WorldReservedWindow[] =>
    list(reserved[key], `world.reservedDates.${key}`).map((item, index) =>
      worldWindow(item, `world.reservedDates.${key}[${index}]`),
    );
  const limit = (key: string): number =>
    count(limits[key], `world.nationalRolloverConstraints.${key}`);
  return {
    schemaVersion: oneOf(root["schemaVersion"], [2] as const, "world.schemaVersion"),
    layer: oneOf(root["layer"], ["world"] as const, "world.layer"),
    calendarBase: {
      system: oneOf(base["system"], ["gregorian"] as const, "world.calendarBase.system"),
      isoWeekStart: oneOf(
        base["isoWeekStart"],
        ["monday"] as const,
        "world.calendarBase.isoWeekStart",
      ),
      globalCalendarYearTick: {
        date: mmDd(tick["date"], "world.calendarBase.globalCalendarYearTick.date"),
        purpose: text(tick["purpose"], "world.calendarBase.globalCalendarYearTick.purpose"),
      },
      worldFootballSeasonRollover: {
        date: mmDd(rollover["date"], "world.calendarBase.worldFootballSeasonRollover.date"),
        purpose: text(
          rollover["purpose"],
          "world.calendarBase.worldFootballSeasonRollover.purpose",
        ),
        deferredRolloverForActiveWorldSquads: flag(
          rollover["deferredRolloverForActiveWorldSquads"],
          "world.calendarBase.worldFootballSeasonRollover.deferredRolloverForActiveWorldSquads",
        ),
      },
    },
    precedenceOrder: list(root["precedenceOrder"], "world.precedenceOrder").map((item, index) =>
      text(item, `world.precedenceOrder[${index}]`),
    ),
    reservedDates: {
      recurringAnnual: windows("recurringAnnual"),
      quadrennial: windows("quadrennial"),
    },
    nationalRolloverConstraints: {
      maxCountriesPerRolloverDay: limit("maxCountriesPerRolloverDay"),
      forbiddenNationalRolloverDates: list(
        limits["forbiddenNationalRolloverDates"],
        "world.nationalRolloverConstraints.forbiddenNationalRolloverDates",
      ).map((item, index) =>
        mmDd(item, `world.nationalRolloverConstraints.forbiddenNationalRolloverDates[${index}]`),
      ),
      avoidWorldIntlWindowsForRollover: flag(
        limits["avoidWorldIntlWindowsForRollover"],
        "world.nationalRolloverConstraints.avoidWorldIntlWindowsForRollover",
      ),
      minPreSeasonDays: limit("minPreSeasonDays"),
      minOffSeasonDays: limit("minOffSeasonDays"),
      defaultTotalCountriesTarget: limit("defaultTotalCountriesTarget"),
    },
  };
}

function continent(value: unknown, path: string): ContinentCalendarConfig {
  const row = object(value, path);
  const windows = list(row["reservedMatchWindows"], `${path}.reservedMatchWindows`).map(
    (item, index): ContinentalReservedWindow => {
      const at = `${path}.reservedMatchWindows[${index}]`;
      const window = object(item, at);
      return {
        ...dateWindow(item, at),
        id: text(window["id"], `${at}.id`),
        slotType: text(window["slotType"], `${at}.slotType`),
        description: text(window["description"], `${at}.description`),
      };
    },
  );
  return {
    id: oneOf(row["id"], CONTINENTS, `${path}.id`),
    name: text(row["name"], `${path}.name`),
    defaultCycleType: oneOf(row["defaultCycleType"], CYCLES, `${path}.defaultCycleType`),
    seasonLabelFormat: oneOf(
      row["seasonLabelFormat"],
      ["Y", "Y/Y+1"] as const,
      `${path}.seasonLabelFormat`,
    ),
    continentalRolloverDate: mmDd(
      row["continentalRolloverDate"],
      `${path}.continentalRolloverDate`,
    ),
    continentalBaseWindow: dateWindow(
      row["continentalBaseWindow"],
      `${path}.continentalBaseWindow`,
    ),
    tiers: count(row["tiers"], `${path}.tiers`),
    geographicZones: list(row["geographicZones"], `${path}.geographicZones`).map((item, index) =>
      text(item, `${path}.geographicZones[${index}]`),
    ),
    reservedMatchWindows: windows,
    winterBreakWindow:
      row["winterBreakWindow"] === null
        ? null
        : dateWindow(row["winterBreakWindow"], `${path}.winterBreakWindow`),
    allowDomesticOnContinentalMidweekForNonParticipants: flag(
      row["allowDomesticOnContinentalMidweekForNonParticipants"],
      `${path}.allowDomesticOnContinentalMidweekForNonParticipants`,
    ),
  };
}

/** Layer 1. */
export function parseContinentalCalendars(value: unknown): readonly ContinentCalendarConfig[] {
  const root = object(value, "continental");
  return list(root["continents"], "continental.continents").map((item, index) =>
    continent(item, `continental.continents[${index}]`),
  );
}

function nationalOverride(value: unknown, path: string): NationalOverrideConfig {
  const row = object(value, path);
  const rules = object(row["rules"], `${path}.rules`);
  const rule = (key: string): boolean => flag(rules[key], `${path}.rules.${key}`);
  return {
    countryCode: text(row["countryCode"], `${path}.countryCode`),
    name: text(row["name"], `${path}.name`),
    continent: oneOf(row["continent"], CONTINENTS, `${path}.continent`),
    cycleType: oneOf(row["cycleType"], CYCLES, `${path}.cycleType`),
    primaryLeagueFormat: oneOf(row["primaryLeagueFormat"], FORMATS, `${path}.primaryLeagueFormat`),
    topTierClubs: count(row["topTierClubs"], `${path}.topTierClubs`),
    rolloverDate: mmDd(row["rolloverDate"], `${path}.rolloverDate`),
    seasonWindow: dateWindow(row["seasonWindow"], `${path}.seasonWindow`),
    blackoutWindows: list(row["blackoutWindows"], `${path}.blackoutWindows`).map((item, index) =>
      dateWindow(item, `${path}.blackoutWindows[${index}]`),
    ),
    preferredMatchDays: list(row["preferredMatchDays"], `${path}.preferredMatchDays`).map(
      (item, index) => oneOf(item, WEEKDAYS, `${path}.preferredMatchDays[${index}]`),
    ),
    rules: {
      relegationMethod: oneOf(
        rules["relegationMethod"],
        RELEGATION,
        `${path}.rules.relegationMethod`,
      ),
      splitPointRule: oneOf(rules["splitPointRule"], SPLIT_POINTS, `${path}.rules.splitPointRule`),
      dualChampion: rule("dualChampion"),
      hasStateChampionships: rule("hasStateChampionships"),
      avoidWorldAndContinentalMasks: rule("avoidWorldAndContinentalMasks"),
      allowDomesticOnContinentalMidweekForNonParticipants: rule(
        "allowDomesticOnContinentalMidweekForNonParticipants",
      ),
    },
    notes: text(row["notes"], `${path}.notes`),
  };
}

/** Layer 2, countries with a fixed calendar. */
export function parseNationalOverrides(value: unknown): readonly NationalOverrideConfig[] {
  const root = object(value, "overrides");
  return list(root["countries"], "overrides.countries").map((item, index) =>
    nationalOverride(item, `overrides.countries[${index}]`),
  );
}

function fallbackProfile(value: unknown, path: string): NationalFallbackProfile {
  const row = object(value, path);
  const rules = object(row["rules"], `${path}.rules`);
  const offsets = object(row["seasonStartOffsetDays"], `${path}.seasonStartOffsetDays`);
  return {
    id: text(row["id"], `${path}.id`),
    continent: oneOf(row["continent"], CONTINENTS, `${path}.continent`),
    expectedCountries: count(row["expectedCountries"], `${path}.expectedCountries`),
    examples: list(row["examples"], `${path}.examples`).map((item, index) =>
      text(item, `${path}.examples[${index}]`),
    ),
    cycleType: oneOf(row["cycleType"], CYCLES, `${path}.cycleType`),
    defaultFormat: oneOf(row["defaultFormat"], FORMATS, `${path}.defaultFormat`),
    rolloverRange: dateWindow(row["rolloverRange"], `${path}.rolloverRange`),
    seasonStartOffsetDays: {
      min: count(offsets["min"], `${path}.seasonStartOffsetDays.min`),
      max: count(offsets["max"], `${path}.seasonStartOffsetDays.max`),
    },
    seasonEndRange: dateWindow(row["seasonEndRange"], `${path}.seasonEndRange`),
    defaultBlackoutWindows: list(
      row["defaultBlackoutWindows"],
      `${path}.defaultBlackoutWindows`,
    ).map((item, index) => dateWindow(item, `${path}.defaultBlackoutWindows[${index}]`)),
    rules: {
      relegationMethod: oneOf(
        rules["relegationMethod"],
        RELEGATION,
        `${path}.rules.relegationMethod`,
      ),
      splitPointRule: oneOf(rules["splitPointRule"], SPLIT_POINTS, `${path}.rules.splitPointRule`),
      dualChampion: flag(rules["dualChampion"], `${path}.rules.dualChampion`),
    },
  };
}

/** Layer 2, profiles for the countries without a fixed calendar. */
export function parseNationalFallbacks(value: unknown): readonly NationalFallbackProfile[] {
  const root = object(value, "fallbacks");
  return list(root["profiles"], "fallbacks.profiles").map((item, index) =>
    fallbackProfile(item, `fallbacks.profiles[${index}]`),
  );
}

export interface CalendarStack {
  readonly world: WorldCalendarConfig;
  readonly continents: readonly ContinentCalendarConfig[];
  readonly overrides: readonly NationalOverrideConfig[];
  readonly fallbacks: readonly NationalFallbackProfile[];
}

/** Read the four files. World is read first, then continental, then national. */
export function parseCalendarStack(files: {
  readonly world: unknown;
  readonly continental: unknown;
  readonly overrides: unknown;
  readonly fallbacks: unknown;
}): CalendarStack {
  const world = parseWorldCalendar(files.world);
  const continents = parseContinentalCalendars(files.continental);
  const reserved = new Set<MmDd>([
    world.calendarBase.globalCalendarYearTick.date,
    world.calendarBase.worldFootballSeasonRollover.date,
  ]);
  for (const item of continents) {
    if (reserved.has(item.continentalRolloverDate)) {
      throw new CalendarContractError(
        `continental.${item.id}.continentalRolloverDate`,
        `${item.continentalRolloverDate} is already a world or continental rollover date`,
      );
    }
    reserved.add(item.continentalRolloverDate);
  }
  const overrides = parseNationalOverrides(files.overrides);
  const codes = new Set<string>();
  for (const country of overrides) {
    if (codes.has(country.countryCode)) {
      throw new CalendarContractError(`overrides.${country.countryCode}`, "listed twice");
    }
    codes.add(country.countryCode);
    if (reserved.has(country.rolloverDate)) {
      throw new CalendarContractError(
        `overrides.${country.countryCode}.rolloverDate`,
        `${country.rolloverDate} is a world or continental rollover date`,
      );
    }
  }
  return { world, continents, overrides, fallbacks: parseNationalFallbacks(files.fallbacks) };
}
