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
export { RESOLVED_COUNTRY_BY_CODE, RESOLVED_COUNTRY_PACKS } from "./geo/countries.js";
export { densityTierFor, TIER_DENSITY, type DensityTier } from "./geo/tiers.js";
export { renderFlagSvg } from "./flags.js";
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
