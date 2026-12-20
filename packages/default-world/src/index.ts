// SPDX-License-Identifier: AGPL-3.0-or-later

export {
  ATLAS_PACK_ID,
  BUILTIN_PATH_PREFIX,
  WORLD_PACK_ID,
  builtinPathFor,
  continentalPackId,
  countryPackId,
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  isBuiltinDefaultWorldPath,
  localPackId,
  packIdFromBuiltinPath,
  regionPackId,
} from "./constants.js";

export { buildAtlasPack } from "./build/atlas.js";
export {
  catalogItemById,
  catalogItemByPath,
  defaultWorldSelectionPaths,
  listDefaultWorldCatalog,
} from "./build/catalog.js";
export { buildContinentalPack } from "./build/continental.js";
export { buildCountryPack, listRegionScopesForCountry } from "./build/country.js";
export { buildLocalPack } from "./build/local.js";
export {
  materializeDefaultWorldPack,
  materializeDefaultWorldPacks,
  materializeDefaultWorldPaths,
  materializeFullDefaultWorld,
  type MaterializeProgress,
} from "./build/materialize.js";
export { buildRegionPack, listLocalScopesForRegion } from "./build/region.js";
export { buildWorldPack } from "./build/world.js";

export { ATLAS_COUNTRIES, CONTINENT_DEFS } from "./atlas-data.js";
export { CONTINENTAL_PACK_DEFS, CONTINENTAL_BY_CODE } from "./continental-data.js";
export {
  admin1ForCountry,
  admin1LimitForCountry,
  braUfCodeForRegionName,
  BRA_UF_CODES,
} from "./geo/admin1.js";
export { braNationalCitiesByPopulation, buildBraNationalClubs } from "./geo/bra-national-cities.js";
export { RESOLVED_COUNTRY_BY_CODE, RESOLVED_COUNTRY_PACKS } from "./geo/countries.js";
export { densityForCountry } from "./geo/density-for-country.js";
export {
  BRA_NATIONAL_DENSITY,
  densityTierFor,
  nationalClubSlots,
  TIER_DENSITY,
  type DensityTier,
  type NationalDivisionTier,
} from "./geo/tiers.js";
export {
  BRA_CLUBS_PER_MILLION,
  BRA_DIVISION_SHAPE,
  BRA_NATIONAL_CLUBS_REFERENCE,
  BRA_NATIONAL_DIVISIONS_REFERENCE,
  BRA_POPULATION_REFERENCE,
  COUNTRY_POPULATION,
  SA_CLUB_GROWTH_AMPLIFIER,
  SA_DIVISION_SHAPE,
  SA_EXTRA_DIVISION_SHARE_STEP,
  SA_FLOOR_DIVISION_SIZE,
  SA_MAX_CLUBS_PER_DIVISION,
  SA_MIN_CLUBS_PER_DIVISION,
  SA_MIN_NATIONAL_CLUBS,
  SA_MIN_NATIONAL_DIVISIONS,
  targetNationalDivisionsFromPopulation,
  allocateDivisionSizes,
  brazilCompensationScale,
  brazilRelativeScaleFor,
  isSouthAmericaCountry,
  nationalDensityFromPopulation,
  southAmericaDensityFor,
  targetNationalClubsFromPopulation,
  targetNationalDivisions,
  type BrazilRelativeScale,
} from "./geo/population-scale.js";
export { BRA_UF_FLAGS, curatedBraUfFlag } from "./geo/bra-uf-flags.js";
export {
  BRA_UF_GENTILICS,
  braUfGentilic,
  regionCompetitionTitles,
} from "./geo/bra-uf-gentilics.js";
export { colorsFromFlag, regionFlagSpec, renderFlagSvg } from "./flags.js";
export { flagAssetForCode, flagSrcForCode } from "./flag-assets.js";
export { generateCulturalAthleteName } from "./names.js";

export type {
  AtlasCountryDef,
  ClubSeedDef,
  ContinentCode,
  ContinentalPackDef,
  CountryPackDef,
  CultureId,
  DefaultWorldCatalogItem,
  FlagSpec,
} from "./types.js";
