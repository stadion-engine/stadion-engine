// SPDX-License-Identifier: AGPL-3.0-or-later
// Copy of data/world/types/world_competitions_schema.ts, the contract of the world files in data/.
// Keep both files identical below this header.
// Stadion Engine — World Competitions & Fixed-Group Preservation Schema
// Strict TypeScript: zero `any`. Always use `import type`.

export type WorldContinentId = "EU" | "SA" | "NA" | "AS" | "AF" | "OC";

export type MmDd = `${number}${number}-${number}${number}`;

export type GroupAssignmentMode = "fixed" | "draw" | "fixed_with_fallback_draw";

export interface ClubWorldCupAllocationEntry {
  readonly slots: number;
  readonly championsFromCycle: number;
  readonly rankingSlotsBase: number;
  readonly sourceCompetitionId?: string;
  readonly selectionRule?: string;
  readonly note?: string;
}

export interface ClubWorldCupPreset {
  readonly enabled: boolean;
  readonly fieldSize: 32 | 48;
  readonly groups: 8 | 12;
  readonly clubsPerGroup: 4;
  readonly groupMatchesPerClub: 3;
  readonly advancePerGroup: 2;
  readonly bestThirdsAdvance: 0 | 8;
  readonly knockoutRounds: readonly string[];
  readonly singleLegKnockout: boolean;
  readonly thirdPlaceMatch: boolean;
  readonly totalMatches: 63 | 103;
  readonly maxMatchesForChampion: 7 | 8;
  readonly countryCap: {
    readonly maxClubsPerCountry: number;
    readonly exceptionForMultipleContinentalChampions: boolean;
    readonly note?: string;
  };
}

export interface IntercontinentalPairing {
  readonly stage1Playoff: {
    readonly hostContinent: "AS" | "AF";
    readonly awayContinent: "OC";
  };
  readonly stage2aRegionalCup: {
    readonly byeContinent: "AS" | "AF";
    readonly challenger: "winner_stage_1";
    readonly hostContinent: "AS" | "AF";
  };
}

export interface NationsWorldCupAllocationCycle {
  readonly playoffFormatId: "playoff_6" | "playoff_8";
  readonly directSlots: Readonly<Record<WorldContinentId, number>>;
  readonly playoffSlots: Readonly<Record<WorldContinentId, number>>;
  readonly directTotal: number;
  readonly playoffEntrantsTotal: 6 | 8;
  readonly playoffQualifiers: 2;
  readonly finalTotal: 48;
}

export interface FixedGroupEntry {
  readonly groupId: string;
  readonly slotOrder: number;
  readonly teamIds: readonly string[];
}

export interface FixedGroupsTournamentConfig {
  readonly competitionId: string;
  readonly editionYear: number;
  readonly groupAssignmentMode: GroupAssignmentMode;
  readonly strictFixedGroups: boolean;
  readonly reshuffleOnLoad: boolean;
  readonly expectedGroups: number;
  readonly expectedTeamsPerGroup: number;
  readonly fixedGroups: readonly FixedGroupEntry[];
}
