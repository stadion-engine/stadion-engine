// SPDX-License-Identifier: AGPL-3.0-or-later
/** Browser-safe Data Pack APIs (no Node fs). */
export { bytesToDataUrl, isImageAssetPath, isSvgAssetPath, mimeForAssetPath } from "./assets.js";
export {
  CalendarContractError,
  parseCalendarStack,
  parseContinentalCalendars,
  parseNationalFallbacks,
  parseNationalOverrides,
  parseWorldCalendar,
  type CalendarStack,
} from "./calendar.js";
export type {
  ContinentCalendarConfig,
  ContinentId,
  ContinentalReservedWindow,
  DateWindow,
  MmDd,
  NationalFallbackProfile,
  NationalOverrideConfig,
  SeasonCycleType,
  WorldCalendarConfig,
  WorldReservedWindow,
} from "./calendar-schema.js";
export { parseCsv, toCsv } from "./csv.js";
export { formatValidationIssues } from "./format.js";
export { loadDataPackFromContents, loadDataPackFromFileMap } from "./load-contents.js";
export { dataPackToFileContents } from "./serialize.js";
export {
  DATA_PACK_SCHEMA_VERSION,
  DATA_PACK_TYPES,
  IMPLEMENTED_DATA_PACK_SPORTS,
  type DataPackAthleteRow,
  type DataPackCompetition,
  type DataPackCountry,
  type DataPackCrestAsset,
  type DataPackExports,
  type DataPackFeederBridge,
  type DataPackGraphicsColors,
  type DataPackGraphicsEntry,
  type DataPackGroupDefinition,
  type DataPackKitOverride,
  type DataPackManifest,
  type DataPackRegion,
  type DataPackRulePrecedence,
  type DataPackScope,
  type DataPackSlotLink,
  type DataPackSlotLinkSource,
  type DataPackSportId,
  type DataPackTeamRow,
  type DataPackTerritory,
  type DataPackType,
  type DataPack,
  type ValidateDataPackResult,
  type ValidationIssue,
  type CompetitionFormat,
  type CompetitionPhaseConfig,
  type CompetitionPhaseType,
  type PhaseMatchFormat,
  type CalendarType,
  type PromotionRelegationRule,
  type ContinentalQualification,
  type CalendarConfig,
  type GroupStageConfig,
  type KnockoutRoundConfig,
  type CupDrawConfig,
} from "./schema.js";
export {
  parseAthleteRows,
  parseCompetitions,
  parseCountries,
  parseGraphics,
  parseRegions,
  parseTeamRows,
  parseTerritories,
  validateDataPack,
  validateManifest,
} from "./validate.js";
