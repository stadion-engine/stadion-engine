// SPDX-License-Identifier: AGPL-3.0-or-later
// Copy of docs/calendar/types/calendar_schema.ts, the contract of the calendar files in data/.
// Keep both files identical below this header.
// Stadion Engine — Top-Down Calendar Hierarchy Schema (Layer 0 -> Layer 1 -> Layer 2)
// Strict TypeScript: zero `any`, use `import type` when importing these definitions.

export type MmDd = `${number}${number}-${number}${number}`;

export type SeasonCycleType =
  | "cross_year"
  | "calendar_year"
  | "apertura_clausura_cross"
  | "apertura_clausura_civil"
  | "southern_hemisphere";

export type LeagueFormatType =
  | "league_round_robin"
  | "league_split"
  | "apertura_clausura"
  | "league_with_playoffs"
  | "group_knockout"
  | "league_phase_knockout"
  | "pure_knockout"
  | "league_cup_hybrid"
  | "state_championship"
  | "super_cup";

export type ContinentId = "EU" | "SA" | "AS" | "AF" | "NA" | "OC";

export type RelegationMethod = "season_points" | "multi_year_average";
export type SplitPointRule = "none" | "keep_full" | "halve_points";
export type DayOfWeekShort = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface DateWindow {
  readonly start: MmDd;
  readonly end: MmDd;
  readonly note?: string;
}

export interface WorldReservedWindow extends DateWindow {
  readonly id: string;
  readonly name: string;
  readonly priority: 0 | 1 | 2;
  readonly scope: string;
  readonly releaseBufferDays?: number;
  readonly recoveryBufferDays?: number;
  readonly blockDomesticTopDivisions?: boolean;
  readonly blockContinentalClubs: boolean;
  readonly yearMod4?: 0 | 1 | 2 | 3;
  readonly crossRolloverTournament?: boolean;
}

export interface WorldCalendarConfig {
  readonly schemaVersion: 2;
  readonly layer: "world";
  readonly calendarBase: {
    readonly system: "gregorian";
    readonly isoWeekStart: "monday";
    readonly globalCalendarYearTick: { readonly date: MmDd; readonly purpose: string };
    readonly worldFootballSeasonRollover: {
      readonly date: MmDd;
      readonly purpose: string;
      readonly deferredRolloverForActiveWorldSquads: boolean;
    };
  };
  readonly precedenceOrder: readonly string[];
  readonly reservedDates: {
    readonly recurringAnnual: readonly WorldReservedWindow[];
    readonly quadrennial: readonly WorldReservedWindow[];
  };
  readonly nationalRolloverConstraints: {
    readonly maxCountriesPerRolloverDay: number;
    readonly forbiddenNationalRolloverDates: readonly MmDd[];
    readonly avoidWorldIntlWindowsForRollover: boolean;
    readonly minPreSeasonDays: number;
    readonly minOffSeasonDays: number;
    readonly defaultTotalCountriesTarget: number;
  };
}

export interface ContinentalReservedWindow extends DateWindow {
  readonly id: string;
  readonly slotType: string;
  readonly description: string;
}

export interface ContinentCalendarConfig {
  readonly id: ContinentId;
  readonly name: string;
  readonly defaultCycleType: SeasonCycleType;
  readonly seasonLabelFormat: "Y" | "Y/Y+1";
  readonly continentalRolloverDate: MmDd;
  readonly continentalBaseWindow: DateWindow;
  readonly tiers: number;
  readonly geographicZones: readonly string[];
  readonly reservedMatchWindows: readonly ContinentalReservedWindow[];
  readonly winterBreakWindow: DateWindow | null;
  readonly allowDomesticOnContinentalMidweekForNonParticipants: boolean;
}

export interface NationalOverrideConfig {
  readonly countryCode: string;
  readonly name: string;
  readonly continent: ContinentId;
  readonly cycleType: SeasonCycleType;
  readonly primaryLeagueFormat: LeagueFormatType;
  readonly topTierClubs: number;
  readonly rolloverDate: MmDd;
  readonly seasonWindow: DateWindow;
  readonly blackoutWindows: readonly DateWindow[];
  readonly preferredMatchDays: readonly DayOfWeekShort[];
  readonly rules: {
    readonly relegationMethod: RelegationMethod;
    readonly splitPointRule: SplitPointRule;
    readonly dualChampion: boolean;
    readonly hasStateChampionships: boolean;
    readonly avoidWorldAndContinentalMasks: boolean;
    readonly allowDomesticOnContinentalMidweekForNonParticipants: boolean;
  };
  readonly notes: string;
}

export interface NationalFallbackProfile {
  readonly id: string;
  readonly continent: ContinentId;
  readonly expectedCountries: number;
  readonly examples: readonly string[];
  readonly cycleType: SeasonCycleType;
  readonly defaultFormat: LeagueFormatType;
  readonly rolloverRange: DateWindow;
  readonly seasonStartOffsetDays: { readonly min: number; readonly max: number };
  readonly seasonEndRange: DateWindow;
  readonly defaultBlackoutWindows: readonly DateWindow[];
  readonly rules: {
    readonly relegationMethod: RelegationMethod;
    readonly splitPointRule: SplitPointRule;
    readonly dualChampion: boolean;
  };
}
