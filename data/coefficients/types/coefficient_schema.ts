// Stadion Engine — Continental Coefficients & Access List Schema
// Strict TypeScript: zero `any`, always use `import type` when importing these types.

export type ContinentId = "EU" | "SA" | "NA" | "AS" | "AF" | "OC";

export type MmDd = `${number}${number}-${number}${number}`;

export type CoefficientFormulaType =
  "divided_average_sum" | "weighted_divided_average_sum" | "weighted_cumulative_stage_points";

export type MatchScoringTier = {
  readonly win: number;
  readonly draw: number;
  readonly loss: number;
};

export interface CompetitionCoefficientConfig {
  readonly id: string;
  readonly label: string;
  readonly tier: 1 | 2 | 3;
  readonly subRegion?: "north" | "central" | "caribbean";
  readonly countryWeightMilli: number;
  readonly phaseFormat: string;
  readonly roundsInPhase: number;
  readonly scoreMode?: "match_plus_bonus" | "highest_stage_reached";
  readonly leaguePhasePositionBonusMilli?: readonly number[];
  readonly stageBonusMilli?: Readonly<Record<string, number>>;
  readonly highestStagePointsMilli?: Readonly<Record<string, number>>;
  readonly knockoutRoundBonusMilli?: Readonly<Record<string, number>>;
  readonly clubOnlyGuaranteedFloorMilli: number;
  readonly clubOnlyQualifyingEliminationMilli: Readonly<Record<string, number>>;
}

export interface TitleHolderRule {
  readonly sourceCompetitionId: string;
  readonly targetCompetitionId: string;
  readonly targetEntryRound: string;
  readonly rebalancePool: string;
}

export interface TransferRule {
  readonly fromCompetitionId: string;
  readonly fromOutcome: string;
  readonly toCompetitionId: string;
  readonly toEntryRound: string;
  readonly countsTwiceInCountryDivisor: boolean;
}

export interface ContinentCoefficientRules {
  readonly continentId: ContinentId;
  readonly name: string;
  readonly expectedCountries: number;
  readonly continentalRolloverDate: MmDd;
  readonly defaultCycleType: "cross_year" | "calendar_year";
  readonly geographicZones?: readonly string[];
  readonly accessListMode?: "per_zone_ranking" | "subregional_hybrid";
  readonly countryRanking: {
    readonly formulaType: CoefficientFormulaType;
    readonly windowYears: number;
    readonly lagYears: number;
    readonly seasonWeightsMilli: readonly number[];
    readonly useDivisor: boolean;
    readonly withdrawnClubCountsInDivisor: boolean;
    readonly tieBreakers: readonly string[];
  };
  readonly clubSportRanking: {
    readonly enabled: boolean;
    readonly windowYears: number;
    readonly lagYears: number;
    readonly seasonWeightsMilli: readonly number[];
    readonly countryFloorPercent: number;
    readonly scoreKnockoutPlayoffMatches: boolean;
    readonly useForSeedingAndRebalance: boolean;
    readonly tieBreakers: readonly string[];
  };
  readonly clubPrizeRanking: {
    readonly enabled: boolean;
    readonly windowYears: number;
    readonly lagYears: number;
    readonly affectsQualificationOrSeeding: boolean;
    readonly purpose: string;
  };
  readonly matchPointsMilli: {
    readonly qualifying: MatchScoringTier;
    readonly mainAndKnockout: MatchScoringTier;
    readonly singleLegExceptionQualifying: MatchScoringTier;
    readonly singleLegExceptionMain: MatchScoringTier;
    readonly penaltiesAwardPoints: boolean;
    readonly note?: string;
  };
  readonly competitions: readonly CompetitionCoefficientConfig[];
  readonly extraSpots: {
    readonly seasonPerformanceSpots: {
      readonly count: number;
      readonly lookbackLagYears: number;
      readonly targetCompetitionId: string;
      readonly targetEntryRound: string;
      readonly eligibleRule: string;
      readonly titleHoldersCanOccupySpot: boolean;
    };
    readonly titleHolders: readonly TitleHolderRule[];
    readonly transferRules?: readonly TransferRule[];
    readonly maxClubsPerCountryInTier1: number | null;
  };
  readonly notes: string;
}

export interface CoefficientRulesFile {
  readonly schemaVersion: 2;
  readonly unit: "milli_points_u32";
  readonly unitScale: 1000;
  readonly roundingMode: "floor_truncate";
  readonly continents: Readonly<Record<ContinentId, ContinentCoefficientRules>>;
}

export interface CountrySeasonCoeffRecord {
  readonly countryCode: string;
  readonly continentId: ContinentId;
  readonly zone?: "west" | "east";
  readonly seasonYear: number;
  readonly rawPointsMilli: number;
  readonly divisorClubs: number;
  readonly seasonCoeffMilli: number;
}

export interface ResolvedAccessSlots {
  readonly countryCode: string;
  readonly seasonYear: number;
  readonly rankUsed: number;
  readonly t1Total: number;
  readonly t1Direct: number;
  readonly t2Total: number;
  readonly t3Total: number;
  readonly extraSeasonPerformanceSpot: boolean;
  readonly titleHolderSlots: readonly string[];
}
