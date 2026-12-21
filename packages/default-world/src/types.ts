// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  CalendarType,
  DataPackScope,
  DataPackSlotLink,
  DataPackType,
} from "@stadion-engine/data";

export type ContinentCode = "SA" | "EU" | "NA" | "AS" | "AF" | "OC";

export type CultureId =
  | "lusophone"
  | "hispanic_latam"
  | "english"
  | "spanish_es"
  | "italian"
  | "germanic"
  | "french"
  | "dutch"
  | "turkish"
  | "polish"
  | "czech"
  | "balkan"
  | "greek"
  | "nordic"
  | "east_slavic"
  | "romanian"
  | "japanese"
  | "korean"
  | "arabic"
  | "persian"
  | "chinese"
  | "indian"
  | "thai"
  | "west_african"
  | "southern_african";

export type FlagSpec =
  | { kind: "h3"; colors: readonly [string, string, string] }
  | { kind: "v3"; colors: readonly [string, string, string] }
  | { kind: "h2"; colors: readonly [string, string] }
  | { kind: "v2"; colors: readonly [string, string] }
  | { kind: "cross"; bg: string; fg: string; inner?: string }
  | { kind: "saltire"; bg: string; fg: string }
  | { kind: "canton"; stripeA: string; stripeB: string; canton: string; emblem: string }
  | { kind: "disc"; bg: string; fg: string; stripe?: string }
  | { kind: "diag"; colors: readonly [string, string, string] }
  | { kind: "chevron"; chevron: string; top: string; bottom: string }
  | { kind: "diamond"; bg: string; diamond: string; center: string };

export interface AtlasCountryDef {
  code: string;
  name: string;
  shortName?: string;
  fullName?: string;
  continent: ContinentCode;
  flag: FlagSpec;
}

export interface ClubSeedDef {
  slug: string;
  name: string;
  shortName: string;
  code: string;
  tier: 1 | 2 | 3 | 4 | 5 | 6;
  reputation: number;
  regionName?: string;
  /** Region whose flag is shown as this club's crest, when a flag file exists. */
  regionFlagId?: string;
}

export interface CompetitionNameSpec {
  id: string;
  name: string;
  shortName: string;
  code: string;
}

export interface CountryPackDef {
  code: string;
  name: string;
  shortName: string;
  fullName: string;
  continent: ContinentCode;
  culture: CultureId;
  calendarType: CalendarType;
  startMonth: number;
  endMonth: number;
  cupStartMonth: number;
  cupEndMonth: number;
  div1: CompetitionNameSpec;
  div2?: CompetitionNameSpec;
  div3?: CompetitionNameSpec;
  div4?: CompetitionNameSpec;
  div5?: CompetitionNameSpec;
  div6?: CompetitionNameSpec;
  cup: CompetitionNameSpec;
  promotionSlots?: number;
  continentalSlots: number;
  clubs: readonly ClubSeedDef[];
}

export interface ContinentalLinkDef {
  countryCode: string;
  slots: number;
}

export interface ContinentalPackDef {
  id: string;
  code: ContinentCode;
  name: string;
  shortName: string;
  competition: CompetitionNameSpec;
  calendarType: CalendarType;
  startMonth: number;
  endMonth: number;
  totalTeams: number;
  groupCount?: number;
  teamsPerGroup?: number;
  advancePerGroup?: number;
  legs: 1 | 2;
  /** Optional static country links; builders usually derive these from resolved countries. */
  countryLinks?: readonly ContinentalLinkDef[];
}

export interface DefaultWorldCatalogItem {
  id: string;
  path: string;
  name: string;
  shortName: string;
  type: DataPackType;
  scope: DataPackScope;
  playable: boolean;
  standalone: boolean;
  license: string;
  links: DataPackSlotLink[];
  fallbackScopes: string[];
  teams: number | null;
}
