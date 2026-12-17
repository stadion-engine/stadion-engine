// SPDX-License-Identifier: AGPL-3.0-or-later
export { createRng, type Rng } from "./rng.js";
export {
  athleteId,
  competitionId,
  fixtureId,
  participantId,
  type AthleteId,
  type CompetitionId,
  type FixtureId,
  type ParticipantId,
} from "./ids.js";
export type {
  Athlete,
  Competition,
  CompetitionFormat,
  CompetitionPhaseConfig,
  CompetitionPhaseType,
  CalendarConfig,
  CalendarType,
  PhaseMatchFormat,
  GroupDefinition,
  GroupStageConfig,
  KnockoutRoundConfig,
  ContinentalQualification,
  Contract,
  Country,
  CrestAsset,
  Finances,
  Fixture,
  MatchOutcome,
  Participant,
  PromotionRelegationRule,
  Territory,
  TieBreakCriterion,
} from "./types.js";
export type {
  AthleteModel,
  CompetitionRules,
  MatchEngine,
  MatchInput,
  PointsRules,
  SportGenerators,
  SportPack,
} from "./sport-pack.js";
export {
  advanceKnockoutAfterResults,
  generateKnockoutBracket,
  generateRoundRobinFixtures,
  groupFixturesByRound,
  groupKnockoutTies,
  isKnockoutTieComplete,
  listKnockoutByes,
  resolveKnockoutWinner,
  winnerOfKnockoutTie,
  type AdvanceKnockoutOptions,
  type AdvanceKnockoutResult,
  type KnockoutBracketOptions,
  type KnockoutTie,
  type RoundRobinOptions,
} from "./calendar.js";
export {
  applyFixtureResult,
  createEmptyStandings,
  scoreDifference,
  sortStandings,
  type SortStandingsOptions,
  type StandingRow,
} from "./table.js";
export { formatStandingsTable, type FormatStandingsOptions } from "./format.js";
export { samplePoisson } from "./poisson.js";
export type { SaveGame, SaveGameRepository, SaveMeta, SavePackSnapshotMeta } from "./repository.js";
export {
  applyMatchdayRevenue,
  executeTransfer,
  paySquadWages,
  renewContract,
  type ContractRenewal,
  type MarketMutationResult,
  type TransferDeal,
  type TransferWindow,
} from "./market.js";
