// SPDX-License-Identifier: AGPL-3.0-or-later

/** Club palette as `#RRGGBB` hex strings. */
export interface ClubColors {
  primary: string;
  secondary: string;
  accent: string;
}

export type KitStyle = "solid" | "stripes" | "hoops" | "sash";

export interface ClubKitSpec {
  style: KitStyle;
  shirt: string;
  shorts: string;
  socks: string;
  trim?: string;
}

/** Inline SVG asset. */
export interface SvgAsset {
  kind: "svg";
  markup: string;
}

/** Raster/logo image (typically a data URL from a datapack). */
export interface ImageAsset {
  kind: "image";
  src: string;
}

export type CrestAsset = SvgAsset | ImageAsset;

export interface ClubKitGraphics extends ClubKitSpec {
  markup: string;
}

export interface ClubGraphics {
  teamId: string;
  colors: ClubColors;
  crest: CrestAsset;
  kits: {
    home: ClubKitGraphics;
    away: ClubKitGraphics;
  };
}

/** Partial pack override used by datapacks and resolvers. */
export interface ClubGraphicsOverride {
  teamId: string;
  colors?: Partial<ClubColors>;
  crest?: CrestAsset;
  kits?: {
    home?: Partial<ClubKitSpec> & { markup?: string };
    away?: Partial<ClubKitSpec> & { markup?: string };
  };
}

export interface ClubIdentityInput {
  id: string;
  name: string;
}

/** Competition identity input for generating/resolving competition graphics. */
export interface CompetitionIdentityInput {
  id: string;
  name: string;
}

/** Competition graphics including logo/crest. */
export interface CompetitionGraphics {
  competitionId: string;
  logo: CrestAsset;
}

/** Partial pack override used by datapacks and resolvers. */
export interface CompetitionGraphicsOverride {
  competitionId: string;
  logo?: CrestAsset;
}
