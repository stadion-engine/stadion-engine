// SPDX-License-Identifier: AGPL-3.0-or-later
export {
  generateClubColors,
  isHexColor,
  normalizeHex,
  relativeLuminance,
  contrastingInk,
} from "./colors.js";
export { clubInitials, generateCrestSvg } from "./crest.js";
export { generateClubGraphics } from "./generate.js";
export {
  generateAwayKitSpec,
  generateHomeKitSpec,
  generateKitSvg,
  isKitStyle,
  kitGraphicsFromSpec,
} from "./kits.js";
export {
  resolveClubGraphics,
  resolveClubGraphicsMap,
  resolveCompetitionGraphics,
  resolveCompetitionGraphicsMap,
} from "./resolve.js";
export {
  deriveKitPatternForClub,
  generatePlayerPortraitDna,
  isPortraitPatternStyle,
  resolvePortraitRegion,
} from "./portraitDna.js";
export { hashSeed, seededInt, seededUnit } from "./seed.js";
export type {
  ClubColors,
  ClubGraphics,
  ClubGraphicsOverride,
  ClubIdentityInput,
  ClubKitGraphics,
  ClubKitSpec,
  CompetitionGraphics,
  CompetitionGraphicsOverride,
  CompetitionIdentityInput,
  CrestAsset,
  ImageAsset,
  KitStyle,
  SvgAsset,
} from "./types.js";
export type {
  PlayerPortraitInput,
  PortraitAssetMeta,
  PortraitDna,
  PortraitEyeAsset,
  PortraitHairAsset,
  PortraitJerseyAsset,
  PortraitKitColors,
  PortraitManifest,
  PortraitMaskedAsset,
  PortraitMouthAsset,
  PortraitPaletteStop,
  PortraitPatternStyle,
  PortraitRegionGroup,
  PortraitSkinPreset,
} from "./portraitTypes.js";
