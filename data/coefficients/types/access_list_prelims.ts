// Rank-by-rank access lists and preliminary flows.
// Strict TypeScript: zero `any`. Schema imports use `import type`.

import type {
  DetailedAccessSlot,
  ExtraContinentId,
  PreliminaryRoundNode,
  RankSlotRowAF,
  RankSlotRowAS,
  RankSlotRowEU,
  RankSlotRowNAFeeder,
  RankSlotRowNANorth,
  RankSlotRowOC,
  RankSlotRowSA,
  WindowScheduleAuditEntry,
} from "./access_list_prelims_schema.js";

export interface AccessListPerRankFile {
  readonly schemaVersion: number;
  readonly companionTo: string;
  readonly doesNotModifyExistingFiles: true;
  readonly totalCountries: 199;
  readonly continents: {
    readonly EU: { readonly rows: readonly RankSlotRowEU[] };
    readonly SA: { readonly rows: readonly RankSlotRowSA[] };
    readonly AS: {
      readonly zones: {
        readonly west: readonly RankSlotRowAS[];
        readonly east: readonly RankSlotRowAS[];
      };
    };
    readonly AF: { readonly rows: readonly RankSlotRowAF[] };
    readonly NA: {
      readonly subRegions: {
        readonly north: readonly RankSlotRowNANorth[];
        readonly central: readonly RankSlotRowNAFeeder[];
        readonly caribbean: readonly RankSlotRowNAFeeder[];
      };
    };
    readonly OC: { readonly rows: readonly RankSlotRowOC[] };
  };
}

export interface PreliminaryFlowsFile {
  readonly schemaVersion: number;
  readonly continents: {
    readonly EU: { readonly rounds: readonly PreliminaryRoundNode[] };
    readonly SA: { readonly rounds: readonly PreliminaryRoundNode[] };
    readonly AS: { readonly perZoneRounds: readonly PreliminaryRoundNode[] };
    readonly AF: { readonly rounds: readonly PreliminaryRoundNode[] };
    readonly NA: { readonly rounds: readonly PreliminaryRoundNode[] };
    readonly OC: { readonly rounds: readonly PreliminaryRoundNode[] };
  };
}

export interface PreliminaryWindowNotesFile {
  readonly schemaVersion: number;
  readonly windows: readonly WindowScheduleAuditEntry[];
}

export function countryRowCount(file: AccessListPerRankFile): number {
  const continents = file.continents;
  return (
    continents.EU.rows.length +
    continents.SA.rows.length +
    continents.AS.zones.west.length +
    continents.AS.zones.east.length +
    continents.AF.rows.length +
    continents.NA.subRegions.north.length +
    continents.NA.subRegions.central.length +
    continents.NA.subRegions.caribbean.length +
    continents.OC.rows.length
  );
}

export function slotsOfRank(
  row: RankSlotRowEU | RankSlotRowSA | RankSlotRowAF | RankSlotRowOC,
): readonly DetailedAccessSlot[] {
  if ("t3Slots" in row) {
    return [...row.t1Slots, ...row.t2Slots, ...row.t3Slots];
  }
  if ("t2Slots" in row) {
    return [...row.t1Slots, ...row.t2Slots];
  }
  return row.t1Slots;
}

export function roundConserves(round: PreliminaryRoundNode): boolean {
  const incoming =
    round.directEntrants +
    round.fromWinners.length +
    round.fromDrops.length +
    (round.fromSubRegionals ?? 0);
  if (round.winners + round.losers !== round.entrants) {
    return false;
  }
  if (round.format.includes("two_legged_ko") && round.entrants % 2 !== 0) {
    return false;
  }
  return incoming >= 0;
}

export function continentOfWindow(entry: WindowScheduleAuditEntry): ExtraContinentId {
  return entry.continent;
}
