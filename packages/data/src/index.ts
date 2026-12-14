// SPDX-License-Identifier: AGPL-3.0-or-later
/** Browser-safe Data Pack APIs (no Node fs). */
export { bytesToDataUrl, isImageAssetPath, isSvgAssetPath, mimeForAssetPath } from "./assets.js";
export { parseCsv, toCsv } from "./csv.js";
export { formatValidationIssues } from "./format.js";
export { loadDataPackFromContents, loadDataPackFromFileMap } from "./load-contents.js";
export {
  DATA_PACK_SCHEMA_VERSION,
  IMPLEMENTED_DATA_PACK_SPORTS,
  type DataPackAthleteRow,
  type DataPackCompetition,
  type DataPackCrestAsset,
  type DataPackGraphicsColors,
  type DataPackGraphicsEntry,
  type DataPackKitOverride,
  type DataPackManifest,
  type DataPackSportId,
  type DataPackTeamRow,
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
} from "./schema.js";
export {
  parseAthleteRows,
  parseCompetitions,
  parseGraphics,
  parseTeamRows,
  validateDataPack,
  validateManifest,
} from "./validate.js";
