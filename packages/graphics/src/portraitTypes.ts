// SPDX-License-Identifier: AGPL-3.0-or-later

export type PortraitPaletteStop = readonly [number, readonly [number, number, number]];

export interface PortraitSkinPreset {
  label: string;
  stops: readonly PortraitPaletteStop[];
  lipTint: readonly [number, number, number];
  lipStrength: number;
}

export type PortraitPatternStyle =
  | "solid"
  | "stripes"
  | "hoops"
  | "sash"
  | "pinstripes"
  | "half_split"
  | "chest_band"
  | "chevron"
  | "contrast_sleeves";

export type PortraitRegionGroup =
  | "europe_north"
  | "europe_south"
  | "latam_mixed"
  | "latam_andes"
  | "sub_saharan_africa"
  | "mena"
  | "east_asia"
  | "south_asia"
  | "southeast_asia"
  | "oceania"
  | "global";

export interface PortraitAssetMeta {
  tags?: readonly string[];
  texture?: string;
  minAge?: number;
}

export interface PortraitEyeAsset {
  id: string;
  sclera: string;
  iris: string;
  eyelids: string;
}

export interface PortraitMouthAsset {
  id: string;
  base: string;
  lipMask: string | null;
}

export interface PortraitHairAsset {
  id: string;
  front: string;
  back: string | null;
}

export interface PortraitJerseyAsset {
  id: string;
  base: string;
  mask: string | null;
  longSleeve?: boolean;
}

export interface PortraitMaskedAsset {
  id: string;
  base: string;
  mask: string | null;
}

export interface PortraitManifest {
  version: number;
  format: string;
  quality?: number;
  canvas: { width: number; height: number };
  sourceCanvas?: { width: number; height: number };
  bustCrop: { x: number; y: number; width: number; height: number };
  profileCrop?: { x: number; y: number; width: number; height: number };
  anchorGrid?: Record<string, number>;
  assets: {
    body: readonly string[];
    heads: readonly string[];
    eyes: readonly PortraitEyeAsset[];
    eyebrows: readonly string[];
    noses: readonly string[];
    mouths: readonly PortraitMouthAsset[];
    hair: readonly PortraitHairAsset[];
    beards: readonly string[];
    jerseys: readonly PortraitJerseyAsset[];
    shorts: readonly PortraitMaskedAsset[];
    socks: readonly PortraitMaskedAsset[];
    boots: readonly string[];
    patterns: Partial<Record<Exclude<PortraitPatternStyle, "solid">, string>>;
    age: readonly string[];
  };
  assetMeta?: Record<string, PortraitAssetMeta>;
  palettes: {
    skin: Record<string, PortraitSkinPreset>;
    hair: Record<string, readonly PortraitPaletteStop[]>;
    eyes: Record<string, readonly [number, number, number]>;
  };
}

/** Stable ID-based athlete portrait DNA (safe to persist across catalog expansions). */
export interface PortraitDna {
  region: PortraitRegionGroup;
  skin: string;
  hairColor: string;
  eyeColor: string;
  head: string;
  eyes: string | null;
  eyebrows: string | null;
  nose: string | null;
  mouth: string | null;
  hair: string | null;
  beard: string | null;
  age: string | null;
  jersey: string;
  shorts: string;
  socks: string;
  boots: string;
}

export interface PortraitKitColors {
  primary: string;
  secondary: string;
  trim: string;
  shorts?: string;
  socks?: string;
  style?: PortraitPatternStyle;
}

export interface PlayerPortraitInput {
  athleteId: string;
  name: string;
  age: number;
  nationId?: string | null;
  clubId?: string | null;
}
