// Stadion Engine — Extra Schema: Rank-by-Rank Access Lists & Preliminary Round DAGs
// Strict TypeScript: zero `any`. Always import with `import type`.

export type ExtraContinentId = "EU" | "SA" | "NA" | "AS" | "AF" | "OC";

export type AsiaZoneId = "west" | "east";
export type NorthAmericaSubRegionId = "north" | "central" | "caribbean";

export type EntryRoundFormat =
  | "two_legged_ko"
  | "single_leg_ko"
  | "two_legged_ko_or_single"
  | "centralized_groups"
  | "4_groups_of_4_plus_ko"
  | "2_groups_of_5_plus_sf_final_3rd"
  | "4_groups_of_5_plus_qf_sf_playin"
  | "group_knockout";

export interface DetailedAccessSlot {
  readonly source: string;
  readonly path: string;
  readonly entryRound: string;
  readonly eliminatedDropsTo: string | null;
  readonly note?: string;
}

export interface RankSlotRowEU {
  readonly rank: number;
  readonly initialSeedCountryIllustrative: string | null;
  readonly totals: {
    readonly t1: number;
    readonly t2: number;
    readonly t3: number;
    readonly all: number;
  };
  readonly t1DirectLeaguePhase: number;
  readonly t1Slots: readonly DetailedAccessSlot[];
  readonly t2Slots: readonly DetailedAccessSlot[];
  readonly t3Slots: readonly DetailedAccessSlot[];
  readonly notes: string | null;
}

export interface RankSlotRowSA {
  readonly rank: number;
  readonly initialSeedCountryIllustrative: string | null;
  readonly totals: {
    readonly t1: number;
    readonly t2: number;
    readonly all: number;
  };
  readonly t1DirectGroupStage: number;
  readonly t1Slots: readonly DetailedAccessSlot[];
  readonly t2Slots: readonly DetailedAccessSlot[];
}

export interface RankSlotRowAS {
  readonly zone: AsiaZoneId;
  readonly rankInZone: number;
  readonly initialSeedCountryIllustrative: string | null;
  readonly totals: {
    readonly t1: number;
    readonly t2: number;
    readonly t3: number;
    readonly all: number;
  };
  readonly t1Slots: readonly DetailedAccessSlot[];
  readonly t2Slots: readonly DetailedAccessSlot[];
  readonly t3Slots: readonly DetailedAccessSlot[];
  readonly notes: string | null;
}

export interface RankSlotRowAF {
  readonly rank: number;
  readonly initialSeedCountryIllustrative: string | null;
  readonly totals: {
    readonly t1: number;
    readonly t2: number;
    readonly all: number;
  };
  readonly t1Slots: readonly DetailedAccessSlot[];
  readonly t2Slots: readonly DetailedAccessSlot[];
}

export interface RankSlotRowNANorth {
  readonly subRegion: "north";
  readonly rankInSubRegion: number;
  readonly initialSeedCountryIllustrative: string | null;
  readonly directT1: {
    readonly total: number;
    readonly r16Direct: number;
    readonly r1: number;
    readonly sources: readonly string[];
  };
  readonly subRegionalCupFeed: string;
  readonly notes: string;
}

export interface RankSlotRowNAFeeder {
  readonly subRegion: "central" | "caribbean";
  readonly rankInSubRegion: number;
  readonly initialSeedCountryIllustrative: string | null;
  readonly subRegionalCompetition: string;
  readonly subCupEntryRound: string;
  readonly subCupSlots: number;
  readonly directT1Slots: number;
  readonly notes?: string | null;
}

export interface RankSlotRowOC {
  readonly rank: number;
  readonly initialSeedCountryIllustrative: string | null;
  readonly totals: { readonly t1: number };
  readonly t1DirectGroupStage: number;
  readonly t1Slots: readonly DetailedAccessSlot[];
}

export interface PreliminaryRoundNode {
  readonly id: string;
  readonly competitionId: string;
  readonly path: string;
  readonly format: EntryRoundFormat;
  readonly directEntrants: number;
  readonly fromSubRegionals?: number;
  readonly fromWinners: readonly string[];
  readonly fromDrops: readonly string[];
  readonly entrants: number;
  readonly ties?: number;
  readonly matchdays?: number;
  readonly winners: number;
  readonly winnersTo: string;
  readonly losers: number;
  readonly losersTo: string;
  readonly calendarWindowId: string;
  readonly seedingSource: string;
  readonly note?: string;
}

export interface WindowScheduleAuditEntry {
  readonly windowId: string;
  readonly continent: ExtraContinentId;
  readonly currentDates: { readonly start: string; readonly end: string };
  readonly slotType: string;
  readonly totalDays: number;
  readonly wednesdaysAcross20Years?: { readonly min: number; readonly max: number };
  readonly roundsMapped: readonly string[];
  readonly totalLegsNeededIfAllTwoLegged?: number;
  readonly totalMatchdays?: number;
  readonly auditResult: string;
  readonly recommendedOptions?: readonly string[];
}
