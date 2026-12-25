// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Season windows and first-division formats for the default nation packs.
 * Windows follow the typical calendars in the world league report.
 * Competition names stay generic so they do not reuse real league names.
 */
import type {
  CalendarType,
  CompetitionPhaseConfig,
  DataPackCompetition,
} from "@stadion-engine/data";
import type { ContinentCode } from "../types.js";
import { TIE_BREAKERS } from "../constants.js";

export type LeagueFormatKind =
  | "round_robin"
  | "split"
  | "split_three"
  | "apertura_clausura"
  | "apertura_playoffs"
  | "zones_playoffs"
  | "quadrangular"
  | "uruguay"
  | "playoffs"
  | "conferences"
  | "groups_knockout"
  | "quadrangular_stage"
  | "regional_final";

export interface SeasonProfile {
  calendarType: CalendarType;
  startMonth: number;
  endMonth: number;
  format: LeagueFormatKind;
}

const EUROPEAN: Omit<SeasonProfile, "format"> = {
  calendarType: "european",
  startMonth: 8,
  endMonth: 5,
};
const EUROPEAN_JULY: Omit<SeasonProfile, "format"> = {
  calendarType: "european",
  startMonth: 7,
  endMonth: 5,
};
const CALENDAR_YEAR: Omit<SeasonProfile, "format"> = {
  calendarType: "calendar_year",
  startMonth: 2,
  endMonth: 11,
};

const PROFILES: Record<string, SeasonProfile> = {
  // South America: mostly calendar year.
  BRA: { calendarType: "calendar_year", startMonth: 1, endMonth: 11, format: "round_robin" },
  ARG: { ...CALENDAR_YEAR, startMonth: 1, endMonth: 12, format: "zones_playoffs" },
  URU: { ...CALENDAR_YEAR, endMonth: 12, format: "uruguay" },
  COL: { ...CALENDAR_YEAR, startMonth: 1, endMonth: 12, format: "quadrangular" },
  CHI: { ...CALENDAR_YEAR, endMonth: 12, format: "round_robin" },
  PAR: { ...CALENDAR_YEAR, startMonth: 1, endMonth: 12, format: "apertura_clausura" },
  ECU: { ...CALENDAR_YEAR, endMonth: 12, format: "split" },
  PER: { ...CALENDAR_YEAR, startMonth: 1, endMonth: 12, format: "apertura_playoffs" },
  BOL: { ...CALENDAR_YEAR, endMonth: 12, format: "apertura_clausura" },
  VEN: { ...CALENDAR_YEAR, startMonth: 1, endMonth: 12, format: "quadrangular" },

  // Europe.
  ENG: { ...EUROPEAN, format: "round_robin" },
  ESP: { ...EUROPEAN, format: "round_robin" },
  GER: { ...EUROPEAN, format: "round_robin" },
  ITA: { ...EUROPEAN, format: "round_robin" },
  FRA: { ...EUROPEAN, format: "round_robin" },
  POR: { ...EUROPEAN, format: "round_robin" },
  NED: { ...EUROPEAN, format: "round_robin" },
  TUR: { ...EUROPEAN, format: "round_robin" },
  BEL: { ...EUROPEAN_JULY, format: "round_robin" },
  SCO: { ...EUROPEAN, format: "split" },
  DEN: { ...EUROPEAN_JULY, format: "split" },
  AUT: { ...EUROPEAN_JULY, format: "split" },
  SUI: { ...EUROPEAN_JULY, format: "split" },
  GRE: { ...EUROPEAN, format: "split_three" },
  POL: { ...EUROPEAN_JULY, format: "round_robin" },
  RUS: { ...EUROPEAN_JULY, format: "round_robin" },
  UKR: { ...EUROPEAN_JULY, format: "round_robin" },
  SWE: { calendarType: "calendar_year", startMonth: 4, endMonth: 11, format: "round_robin" },
  NOR: { calendarType: "calendar_year", startMonth: 4, endMonth: 11, format: "round_robin" },
  FIN: { calendarType: "calendar_year", startMonth: 4, endMonth: 11, format: "split" },
  ISL: { calendarType: "calendar_year", startMonth: 4, endMonth: 10, format: "split" },
  IRL: { calendarType: "calendar_year", startMonth: 2, endMonth: 11, format: "round_robin" },

  // North, Central America and Caribbean.
  MEX: {
    calendarType: "apertura_clausura",
    startMonth: 7,
    endMonth: 5,
    format: "apertura_playoffs",
  },
  USA: { calendarType: "calendar_year", startMonth: 2, endMonth: 12, format: "conferences" },
  CAN: { calendarType: "calendar_year", startMonth: 4, endMonth: 11, format: "playoffs" },
  CRC: {
    calendarType: "apertura_clausura",
    startMonth: 7,
    endMonth: 5,
    format: "apertura_playoffs",
  },
  HON: {
    calendarType: "apertura_clausura",
    startMonth: 7,
    endMonth: 5,
    format: "apertura_playoffs",
  },
  GUA: {
    calendarType: "apertura_clausura",
    startMonth: 7,
    endMonth: 5,
    format: "apertura_playoffs",
  },
  SLV: {
    calendarType: "apertura_clausura",
    startMonth: 7,
    endMonth: 5,
    format: "apertura_playoffs",
  },
  PAN: {
    calendarType: "apertura_clausura",
    startMonth: 7,
    endMonth: 5,
    format: "apertura_playoffs",
  },
  NCA: {
    calendarType: "apertura_clausura",
    startMonth: 7,
    endMonth: 5,
    format: "apertura_playoffs",
  },
  JAM: { calendarType: "european", startMonth: 9, endMonth: 5, format: "playoffs" },

  // Asia and Oceania.
  JPN: { ...EUROPEAN, format: "round_robin" },
  KOR: { calendarType: "calendar_year", startMonth: 3, endMonth: 12, format: "split" },
  CHN: { calendarType: "calendar_year", startMonth: 3, endMonth: 11, format: "round_robin" },
  KSA: { ...EUROPEAN, format: "round_robin" },
  QAT: { ...EUROPEAN, format: "round_robin" },
  UAE: { ...EUROPEAN, format: "round_robin" },
  IRN: { ...EUROPEAN, format: "round_robin" },
  THA: { ...EUROPEAN_JULY, format: "round_robin" },
  IDN: { ...EUROPEAN_JULY, format: "round_robin" },
  VIE: { ...EUROPEAN_JULY, format: "round_robin" },
  MAS: { ...EUROPEAN_JULY, format: "round_robin" },
  AUS: { calendarType: "split_season", startMonth: 10, endMonth: 5, format: "playoffs" },
  IND: { calendarType: "split_season", startMonth: 9, endMonth: 4, format: "playoffs" },
  NZL: { calendarType: "calendar_year", startMonth: 3, endMonth: 12, format: "regional_final" },

  // Africa.
  EGY: { calendarType: "european", startMonth: 8, endMonth: 6, format: "round_robin" },
  MAR: { calendarType: "european", startMonth: 8, endMonth: 6, format: "round_robin" },
  TUN: { calendarType: "european", startMonth: 8, endMonth: 6, format: "round_robin" },
  ALG: { calendarType: "european", startMonth: 8, endMonth: 6, format: "round_robin" },
  RSA: { ...EUROPEAN, format: "round_robin" },
  NGA: { calendarType: "european", startMonth: 8, endMonth: 6, format: "round_robin" },
  GHA: { calendarType: "european", startMonth: 8, endMonth: 6, format: "round_robin" },
  TAN: { calendarType: "european", startMonth: 8, endMonth: 6, format: "round_robin" },
  ANG: { ...EUROPEAN, format: "round_robin" },
  MOZ: { calendarType: "calendar_year", startMonth: 4, endMonth: 11, format: "round_robin" },
};

const EASTERN_EUROPE = new Set([
  "ALB",
  "ARM",
  "AZE",
  "BIH",
  "BLR",
  "BUL",
  "CRO",
  "CZE",
  "GEO",
  "HUN",
  "KAZ",
  "KOS",
  "LTU",
  "LVA",
  "MDA",
  "MKD",
  "MNE",
  "ROU",
  "SRB",
  "SVK",
  "SVN",
  "EST",
]);

const CENTRAL_AMERICA = new Set(["BLZ", "DOM", "HAI", "CUB"]);

export function seasonProfileFor(code: string, continent: ContinentCode): SeasonProfile {
  const known = PROFILES[code];
  if (known) return known;
  if (continent === "SA") return { ...CALENDAR_YEAR, format: "round_robin" };
  if (continent === "NA") {
    if (CENTRAL_AMERICA.has(code)) {
      return {
        calendarType: "apertura_clausura",
        startMonth: 7,
        endMonth: 5,
        format: "apertura_playoffs",
      };
    }
    return { ...CALENDAR_YEAR, format: "round_robin" };
  }
  if (continent === "OC") return { ...CALENDAR_YEAR, startMonth: 3, format: "round_robin" };
  if (continent === "EU" && EASTERN_EUROPE.has(code)) {
    return { ...EUROPEAN_JULY, format: "round_robin" };
  }
  return { ...EUROPEAN, format: "round_robin" };
}

export function competitionFormatName(kind: LeagueFormatKind): DataPackCompetition["format"] {
  switch (kind) {
    case "split":
    case "split_three":
      return "league_split";
    case "apertura_clausura":
    case "apertura_playoffs":
    case "zones_playoffs":
    case "quadrangular":
    case "uruguay":
      return "apertura_clausura";
    case "playoffs":
    case "conferences":
      return "league_with_playoffs";
    case "groups_knockout":
    case "quadrangular_stage":
    case "regional_final":
      return "group_knockout";
    default:
      return "league_round_robin";
  }
}

function phase(
  name: string,
  order: number,
  format: CompetitionPhaseConfig["format"],
  teamsQualify: number,
  extra: Partial<CompetitionPhaseConfig> = {},
): CompetitionPhaseConfig {
  return {
    type:
      format === "knockout" ? "knockout" : format === "groups" ? "group_stage" : "regular_season",
    name,
    order,
    format,
    teamsQualify,
    pointsCarryOver: false,
    tieBreakers: [...TIE_BREAKERS],
    ...extra,
  };
}

function knockout(
  name: string,
  order: number,
  teams: number,
  twoLegged: boolean,
): CompetitionPhaseConfig {
  const rounds: NonNullable<CompetitionPhaseConfig["knockoutRounds"]> = [];
  let field = teams;
  const labels = ["round_of_32", "round_of_16", "quarter", "semi", "final"];
  let labelIndex = Math.max(0, labels.length - Math.ceil(Math.log2(Math.max(field, 2))));
  while (field >= 2) {
    const finalRound = field === 2;
    rounds.push({
      round: finalRound ? "final" : (labels[labelIndex] ?? `round_${field}`),
      teams: field,
      twoLegged: finalRound ? false : twoLegged,
    });
    field = Math.ceil(field / 2);
    labelIndex += 1;
  }
  return phase(name, order, "knockout", 1, {
    type: name.toLowerCase().includes("final") ? "single_match_final" : "playoff_championship",
    knockoutRounds: rounds,
  });
}

function groups(
  name: string,
  order: number,
  groupCount: number,
  teamsPerGroup: number,
  advancePerGroup: number,
  format: CompetitionPhaseConfig["format"] = "groups",
): CompetitionPhaseConfig {
  return phase(name, order, format, groupCount * advancePerGroup, {
    groupStage: {
      groupCount,
      teamsPerGroup,
      advancePerGroup,
      format: "round_robin",
    },
  });
}

/** Largest power of two that is at most `value`, and at least 2. */
function playoffField(value: number): number {
  let field = 2;
  while (field * 2 <= value) field *= 2;
  return field;
}

export function phasesForFormat(
  kind: LeagueFormatKind,
  teamCount: number,
  legs: number,
): CompetitionPhaseConfig[] {
  const teams = Math.max(teamCount, 2);
  const half = Math.max(2, Math.floor(teams / 2));
  const playoff = playoffField(Math.min(teams, Math.max(4, Math.floor(teams / 2))));
  void legs;

  switch (kind) {
    case "split":
      return [
        phase("Fase Regular", 1, "round_robin", teams),
        groups("Fase Dividida", 2, 2, half, half, "split_groups"),
      ];
    case "split_three": {
      const size = Math.max(2, Math.floor(teams / 3));
      return [
        phase("Fase Regular", 1, "round_robin", teams),
        groups("Fase Dividida", 2, 3, size, size, "split_groups"),
      ];
    }
    case "apertura_clausura":
      return [
        phase("Primeiro Turno", 1, "round_robin", teams),
        phase("Segundo Turno", 2, "all_clubs", teams),
        knockout("Final", 3, 2, false),
      ];
    case "apertura_playoffs": {
      const field = playoffField(Math.min(8, teams));
      return [
        phase("Primeiro Turno", 1, "round_robin", field),
        knockout("Mata-mata do Primeiro Turno", 2, field, true),
        phase("Segundo Turno", 3, "all_clubs", field),
        knockout("Mata-mata do Segundo Turno", 4, field, true),
        knockout("Final", 5, 2, false),
      ];
    }
    case "zones_playoffs": {
      const zoneSize = Math.max(2, Math.ceil(teams / 2));
      const field = playoffField(Math.min(8, teams));
      return [
        groups("Primeiro Turno", 1, 2, zoneSize, Math.max(1, Math.floor(field / 2))),
        knockout("Mata-mata do Primeiro Turno", 2, field, true),
        groups("Segundo Turno", 3, 2, zoneSize, Math.max(1, Math.floor(field / 2)), "all_groups"),
        knockout("Mata-mata do Segundo Turno", 4, field, true),
        knockout("Final", 5, 2, false),
      ];
    }
    case "quadrangular": {
      return [
        phase("Primeiro Turno", 1, "round_robin", 8),
        groups("Quadrangular do Primeiro Turno", 2, 2, 4, 1),
        knockout("Final do Primeiro Turno", 3, 2, true),
        phase("Segundo Turno", 4, "all_clubs", 8),
        groups("Quadrangular do Segundo Turno", 5, 2, 4, 1),
        knockout("Final do Segundo Turno", 6, 2, true),
        knockout("Final", 7, 2, false),
      ];
    }
    case "uruguay":
      return [
        phase("Primeiro Turno", 1, "round_robin", teams),
        groups("Turno Intermediário", 2, 2, half, half, "all_groups"),
        phase("Segundo Turno", 3, "all_clubs", teams),
        { ...knockout("Final", 4, 4, false), teamsQualify: 4 },
      ];
    case "playoffs":
      return [
        phase("Fase Regular", 1, "round_robin", playoff),
        knockout("Mata-mata", 2, playoff, false),
      ];
    case "conferences": {
      const size = Math.max(2, Math.ceil(teams / 2));
      const field = playoffField(Math.min(8, teams));
      return [
        groups("Conferências", 1, 2, size, Math.max(1, Math.floor(field / 2))),
        knockout("Mata-mata", 2, field, false),
      ];
    }
    case "groups_knockout": {
      const groupCount = teams >= 16 ? 4 : 2;
      const perGroup = Math.max(2, Math.ceil(teams / groupCount));
      const advance = 2;
      return [
        groups("Fase de Grupos", 1, groupCount, perGroup, advance),
        knockout("Mata-mata", 2, groupCount * advance, true),
      ];
    }
    case "quadrangular_stage":
      return [
        phase("Fase Regular", 1, "round_robin", 8),
        groups("Quadrangular", 2, 2, 4, 2),
        knockout("Mata-mata", 3, 4, true),
      ];
    case "regional_final": {
      const groupCount = 2;
      const perGroup = Math.max(2, Math.ceil(teams / groupCount));
      return [
        groups("Fase Regional", 1, groupCount, perGroup, 2),
        knockout("Fase Nacional", 2, 4, false),
      ];
    }
    default:
      return [phase("Fase Regular", 1, "round_robin", teams)];
  }
}

const DIVISION_LABELS = [
  "Divisão 1",
  "Divisão 2",
  "Divisão 3",
  "Divisão 4",
  "Divisão 5",
  "Divisão 6",
];

export function genericDivisionName(country: string, tier: number): string {
  return `${DIVISION_LABELS[tier - 1] ?? `Divisão ${tier}`} · ${country}`;
}

export function genericCupName(country: string): string {
  return `Copa Nacional · ${country}`;
}

export function genericSuperCupName(country: string): string {
  return `Supercopa Nacional · ${country}`;
}
