// SPDX-License-Identifier: AGPL-3.0-or-later
export {
  ATTACK_SECTOR_WEIGHT,
  createDefaultFootballAttributes,
  DEFENSE_SECTOR_WEIGHT,
  FOOTBALL_ATTRIBUTE_KEYS,
  FOOTBALL_POSITIONS,
  type FootballAttributes,
  type FootballPosition,
} from "./attributes.js";
export {
  calibrateLevel1,
  calibrateLevel2,
  calibrateLevel2AttackingVsDefensive,
  createBalancedLineup,
  formatCalibrationReport,
  formatLevel2CalibrationReport,
  type CalibrateOptions,
  type CalibrationReport,
  type Level2CalibrationReport,
  type Level2EventAverages,
} from "./calibrate.js";
export {
  FOOTBALL_EVENT_KINDS,
  computeEventRateModifiers,
  type FootballEventKind,
  type FootballMatchEvent,
} from "./events.js";
export {
  generateAthlete,
  generateClub,
  generateFootballUniverse,
  type FootballUniverse,
} from "./generate.js";
export {
  calibrateAbilityFromReputation,
  calibrateScopeReputation,
  deriveScopeSeed,
  generateScopePack,
  type GenerateScopePackOptions,
  type ScopeReputationProfile,
} from "./generate-scope.js";
export { footballUniverseFromDataPack } from "./from-datapack.js";
export {
  applyFeederBridge,
  applyRegionalFeederBridges,
  type FeederBridgeCampaign,
} from "./feeder-bridge.js";
export {
  clampHiddenTrait,
  computeMatchOccasion,
  consistencyFormDriftScale,
  DEFAULT_HIDDEN_TRAIT,
  hiddenReadinessFactor,
} from "./hidden.js";
export {
  defaultBenchAthleteIds,
  FOOTBALL_BENCH_SIZE,
  FOOTBALL_STARTING_SHAPE,
  lineupPlayersFromSlots,
  preferredSlotsFromAutoXi,
  resolveStartingEleven,
  selectStartingEleven,
  validateFootballBench,
  validateFootballLineup,
  type FootballLineupSlot,
  type ValidateFootballBenchResult,
  type ValidateFootballLineupResult,
} from "./lineup.js";
export {
  appendFinanceEntry,
  financeEntriesForClub,
  recordMarketTransferEvents,
  recordMatchdayRevenue,
  recordTransferFees,
  recordWagePayment,
  seedOpeningFinanceLedger,
  type FinanceEntryKind,
  type FinanceLedgerEntry,
} from "./finance-ledger.js";
export {
  estimateFootballMarketValue,
  MARKET_VALUE_PER_CA,
  MARKET_VALUE_PER_UPSIDE,
  runFootballTransferWindow,
  type MarketEvent,
  type MarketEventKind,
} from "./market-ai.js";
export {
  adaptMarketTranslate,
  formatMarketEventDetail,
  formatMarketEvents,
  marketEventMessage,
  type MarketTranslate,
} from "./market-message.js";
export {
  buyFootballAthlete,
  isFootballTransferWindowOpen,
  MIN_SQUAD_FOR_SALE,
  manualFootballTransferFee,
  sellFootballAthlete,
  type ManualTransferCampaign,
  type ManualTransferResult,
} from "./market-manual.js";
export {
  createFootballLevel1Engine,
  createFootballLevel2Engine,
  simulateFootballMatch,
  type FootballMatchResult,
} from "./match-engine.js";
export { generateClubName, generatePersonName } from "./names.js";
export {
  DEFAULT_FOOTBALL_FORMATION_ID,
  FOOTBALL_FORMATIONS,
  FOOTBALL_FORMATION_IDS,
  getFootballFormation,
  inferFormationId,
  isFootballFormationId,
  remapLineupToFormation,
  type FootballFormation,
  type FootballFormationId,
} from "./formations.js";
export {
  placeLineupOnPitch,
  PITCH_LENGTH,
  PITCH_WIDTH,
  separatePitchPoints,
  shapeFormationSlotForTactics,
  shapeFormationSlotsForTactics,
  shapePlayersForBall,
  verticalAmplitudePivot,
  type PitchPlayer,
  type PitchPoint,
} from "./pitch.js";
export { samplePoisson } from "./poisson.js";
export {
  applyMatchFatigue,
  athleteAge,
  developAthlete,
  isAvailable,
  PEAK_AGE,
  recoverBetweenMatchdays,
  recoverDaily,
} from "./progression.js";
export { addDaysIso, assignRoundRobinDates, compareIsoDates, lastScheduledDate } from "./dates.js";
export {
  baseCompetitionIdOf,
  buildSeasonSchedule,
  DEFAULT_SCHEDULE_CONSTRAINTS,
  findFreeMatchDate,
  isFixtureOfCompetition,
  phaseCompetitionIdFor,
  scheduleNewFixtures,
  type BuiltSeasonSchedule,
  type ScheduleConstraints,
} from "./schedule.js";
export {
  advanceFootballDay,
  advanceFootballDays,
  advanceFootballMatchday,
  advanceFootballMatchdays,
  advanceToManagedMatchday,
  applyPromotionRelegation,
  createFootballCampaign,
  createFootballCampaignFromDataPack,
  createFootballCampaignFromResolvedPacks,
  createFootballCampaignFromUniverse,
  finishFootballSeason,
  footballCampaignSnapshot,
  formatStandingsTable,
  playFootballCampaignToEnd,
  playFootballCampaignToEndByDay,
  primaryLeague,
  primaryStandings,
  runFootballSeason,
  runFootballSeasons,
  setFootballClubBench,
  setFootballClubLineup,
  setFootballClubTactics,
  simulateFootballSeason,
  startNextFootballSeason,
  type CampaignInitProgressEvent,
  type CampaignInitProgressPhase,
  type CampaignPhase,
  type FootballCampaign,
  type MultiSeasonReport,
  type RunSeasonOptions,
  type SeasonResult,
} from "./season.js";
export { type FootballLineupPlayer, type FootballMatchSheet } from "./sheet.js";
export { createFootballSportPack } from "./sport-pack.js";
export {
  createFootballSaveGame,
  FOOTBALL_ENGINE_VERSION,
  footballCampaignFromSavePayload,
  footballSavePayloadFromCampaign,
  rehydrateFootballPayload,
  type CampaignWorldManifest,
  type FootballCampaignSaveFields,
  type FootballSaveCrest,
  type FootballSaveGraphicsOverride,
  type FootballSavePayload,
  type SaveGeneratedScopeSnapshot,
  type SavePackSnapshot,
} from "./save.js";
export {
  applyTacticsToStrength,
  averageLineupReadiness,
  computeExpectedGoals,
  computeTeamStrength,
  DEFAULT_LEVEL1_PARAMS,
  type ExpectedGoals,
  type Level1Params,
  type TeamStrength,
} from "./strength.js";
export {
  computeIdealTactics,
  preparationFactor,
  preparationFactorFromTactics,
  preparationScore,
  tacticsAxisDistance,
  type IdealTacticsContext,
} from "./preparation.js";
export {
  computeTacticalModifiers,
  DEFAULT_FOOTBALL_TACTICS,
  FOOTBALL_STRATEGY_PRESETS,
  normalizeTactics,
  resolveClubTactics,
  tacticsAxesSnapshot,
  tacticsFromStrategyId,
  type FootballStrategyId,
  type FootballTactics,
  type FootballTacticsAxesOverride,
  type TacticalStrengthModifiers,
} from "./tactics.js";
export {
  createFootballLevel3Engine,
  possessionPhase,
  type FootballTickMatchResult,
  type PitchFrame,
  type PossessionPhase,
} from "./tick-engine.js";
