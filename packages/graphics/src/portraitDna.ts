// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  PlayerPortraitInput,
  PortraitDna,
  PortraitManifest,
  PortraitPatternStyle,
  PortraitRegionGroup,
} from "./portraitTypes.js";
import { hashSeed, seededInt, seededUnit } from "./seed.js";

const PATTERN_STYLES: readonly PortraitPatternStyle[] = [
  "solid",
  "stripes",
  "hoops",
  "sash",
  "pinstripes",
  "half_split",
  "chest_band",
  "chevron",
  "contrast_sleeves",
] as const;

export function isPortraitPatternStyle(value: string): value is PortraitPatternStyle {
  return (PATTERN_STYLES as readonly string[]).includes(value);
}

const REGION_BY_CODE: Readonly<Record<string, PortraitRegionGroup>> = {
  // Europe North / Central
  ENG: "europe_north",
  GB: "europe_north",
  GBR: "europe_north",
  SCO: "europe_north",
  SCT: "europe_north",
  WAL: "europe_north",
  WLS: "europe_north",
  NIR: "europe_north",
  IRL: "europe_north",
  IE: "europe_north",
  GER: "europe_north",
  DEU: "europe_north",
  DE: "europe_north",
  NED: "europe_north",
  NLD: "europe_north",
  NL: "europe_north",
  BEL: "europe_north",
  BE: "europe_north",
  AUT: "europe_north",
  AT: "europe_north",
  SUI: "europe_north",
  CHE: "europe_north",
  CH: "europe_north",
  SWE: "europe_north",
  SE: "europe_north",
  NOR: "europe_north",
  NO: "europe_north",
  DEN: "europe_north",
  DNK: "europe_north",
  DK: "europe_north",
  FIN: "europe_north",
  FI: "europe_north",
  ISL: "europe_north",
  IS: "europe_north",
  POL: "europe_north",
  PL: "europe_north",
  CZE: "europe_north",
  CZ: "europe_north",
  SVK: "europe_north",
  HUN: "europe_north",
  UKR: "europe_north",
  RUS: "europe_north",
  ROU: "europe_north",
  // Europe South / Mediterranean
  ESP: "europe_south",
  ES: "europe_south",
  POR: "europe_south",
  PRT: "europe_south",
  PT: "europe_south",
  ITA: "europe_south",
  IT: "europe_south",
  FRA: "europe_south",
  FR: "europe_south",
  GRE: "europe_south",
  GRC: "europe_south",
  GR: "europe_south",
  CRO: "europe_south",
  HRV: "europe_south",
  SRB: "europe_south",
  TUR: "europe_south",
  TR: "europe_south",
  // Latin America (Mixed)
  BRA: "latam_mixed",
  BR: "latam_mixed",
  ARG: "latam_mixed",
  AR: "latam_mixed",
  URU: "latam_mixed",
  URY: "latam_mixed",
  UY: "latam_mixed",
  PAR: "latam_mixed",
  PRY: "latam_mixed",
  CHI: "latam_mixed",
  CHL: "latam_mixed",
  CL: "latam_mixed",
  COL: "latam_mixed",
  CO: "latam_mixed",
  VEN: "latam_mixed",
  VE: "latam_mixed",
  MEX: "latam_mixed",
  MX: "latam_mixed",
  CRC: "latam_mixed",
  PAN: "latam_mixed",
  CUB: "latam_mixed",
  DOM: "latam_mixed",
  // Latin America (Andes)
  PER: "latam_andes",
  PE: "latam_andes",
  BOL: "latam_andes",
  BO: "latam_andes",
  ECU: "latam_andes",
  EC: "latam_andes",
  // Sub-Saharan Africa
  NGA: "sub_saharan_africa",
  NG: "sub_saharan_africa",
  SEN: "sub_saharan_africa",
  SN: "sub_saharan_africa",
  GHA: "sub_saharan_africa",
  GH: "sub_saharan_africa",
  CMR: "sub_saharan_africa",
  CM: "sub_saharan_africa",
  CIV: "sub_saharan_africa",
  CI: "sub_saharan_africa",
  MLI: "sub_saharan_africa",
  COD: "sub_saharan_africa",
  ANG: "sub_saharan_africa",
  AGO: "sub_saharan_africa",
  ZAF: "sub_saharan_africa",
  RSA: "sub_saharan_africa",
  ZA: "sub_saharan_africa",
  KEN: "sub_saharan_africa",
  ETH: "sub_saharan_africa",
  TAN: "sub_saharan_africa",
  MOZ: "sub_saharan_africa",
  CPV: "sub_saharan_africa",
  GNB: "sub_saharan_africa",
  JAM: "sub_saharan_africa",
  // MENA
  MAR: "mena",
  MA: "mena",
  ALG: "mena",
  DZA: "mena",
  DZ: "mena",
  TUN: "mena",
  TN: "mena",
  EGY: "mena",
  EG: "mena",
  KSA: "mena",
  SAU: "mena",
  SA: "mena",
  QAT: "mena",
  UAE: "mena",
  IRN: "mena",
  IRQ: "mena",
  JOR: "mena",
  ISR: "mena",
  // East Asia
  JPN: "east_asia",
  JP: "east_asia",
  KOR: "east_asia",
  KR: "east_asia",
  PRK: "east_asia",
  CHN: "east_asia",
  CN: "east_asia",
  TWN: "east_asia",
  HKG: "east_asia",
  // South Asia
  IND: "south_asia",
  IN: "south_asia",
  PAK: "south_asia",
  BGD: "south_asia",
  LKA: "south_asia",
  // Southeast Asia
  THA: "southeast_asia",
  TH: "southeast_asia",
  VNM: "southeast_asia",
  IDN: "southeast_asia",
  ID: "southeast_asia",
  MYS: "southeast_asia",
  PHL: "southeast_asia",
  SGP: "southeast_asia",
  // Oceania
  AUS: "oceania",
  AU: "oceania",
  NZL: "oceania",
  NZ: "oceania",
  // North America / global fallback
  USA: "global",
  US: "global",
  CAN: "global",
  CA: "global",
};

const REGION_BY_SLUG: ReadonlyArray<readonly [string, PortraitRegionGroup]> = [
  ["england", "europe_north"],
  ["germany", "europe_north"],
  ["sweden", "europe_north"],
  ["norway", "europe_north"],
  ["denmark", "europe_north"],
  ["netherlands", "europe_north"],
  ["belgium", "europe_north"],
  ["poland", "europe_north"],
  ["spain", "europe_south"],
  ["portugal", "europe_south"],
  ["italy", "europe_south"],
  ["france", "europe_south"],
  ["greece", "europe_south"],
  ["croatia", "europe_south"],
  ["turkey", "europe_south"],
  ["brazil", "latam_mixed"],
  ["brasil", "latam_mixed"],
  ["argentina", "latam_mixed"],
  ["uruguay", "latam_mixed"],
  ["colombia", "latam_mixed"],
  ["chile", "latam_mixed"],
  ["mexico", "latam_mixed"],
  ["peru", "latam_andes"],
  ["bolivia", "latam_andes"],
  ["ecuador", "latam_andes"],
  ["nigeria", "sub_saharan_africa"],
  ["senegal", "sub_saharan_africa"],
  ["ghana", "sub_saharan_africa"],
  ["cameroon", "sub_saharan_africa"],
  ["morocco", "mena"],
  ["egypt", "mena"],
  ["algeria", "mena"],
  ["tunisia", "mena"],
  ["saudi", "mena"],
  ["japan", "east_asia"],
  ["korea", "east_asia"],
  ["china", "east_asia"],
  ["india", "south_asia"],
  ["pakistan", "south_asia"],
  ["thailand", "southeast_asia"],
  ["vietnam", "southeast_asia"],
  ["indonesia", "southeast_asia"],
  ["australia", "oceania"],
  ["zealand", "oceania"],
];

export function resolvePortraitRegion(nationCodeOrId?: string | null): PortraitRegionGroup {
  if (!nationCodeOrId) return "global";
  const raw = nationCodeOrId.trim();
  if (!raw) return "global";
  const upper = raw.toUpperCase();
  const direct = REGION_BY_CODE[upper];
  if (direct) return direct;
  // Handle prefixed ids like "country:BRA" or "BRA-RS"
  const prefixSplit = upper.split(/[:\-_/]/);
  for (const part of prefixSplit) {
    if (part && REGION_BY_CODE[part]) {
      return REGION_BY_CODE[part];
    }
  }
  const lower = raw.toLowerCase();
  for (const [needle, group] of REGION_BY_SLUG) {
    if (lower.includes(needle)) return group;
  }
  return "global";
}

type WeightEntry = readonly [string, number];

const SKIN_WEIGHTS: Readonly<Record<PortraitRegionGroup, readonly WeightEntry[]>> = {
  europe_north: [
    ["porcelain_rosy", 20],
    ["fair_rosy", 28],
    ["light_neutral", 28],
    ["light_warm", 14],
    ["olive_light", 4],
    ["tan_golden", 2],
    ["brown_medium", 2],
    ["brown_deep", 2],
  ],
  europe_south: [
    ["fair_rosy", 10],
    ["light_neutral", 22],
    ["light_warm", 26],
    ["olive_light", 22],
    ["medium_olive", 12],
    ["tan_golden", 4],
    ["brown_medium", 2],
    ["brown_deep", 2],
  ],
  latam_mixed: [
    ["fair_rosy", 6],
    ["light_neutral", 12],
    ["light_warm", 14],
    ["olive_light", 14],
    ["medium_olive", 14],
    ["tan_golden", 12],
    ["tan_warm", 12],
    ["caramel_deep", 7],
    ["brown_medium", 5],
    ["brown_deep", 3],
    ["dark_ebony", 1],
  ],
  latam_andes: [
    ["light_warm", 10],
    ["olive_light", 20],
    ["medium_olive", 28],
    ["tan_golden", 22],
    ["tan_warm", 14],
    ["caramel_deep", 6],
  ],
  sub_saharan_africa: [
    ["caramel_deep", 10],
    ["brown_medium", 22],
    ["brown_deep", 34],
    ["dark_ebony", 34],
  ],
  mena: [
    ["light_warm", 14],
    ["olive_light", 22],
    ["medium_olive", 26],
    ["tan_golden", 20],
    ["tan_warm", 12],
    ["caramel_deep", 6],
  ],
  east_asia: [
    ["porcelain_rosy", 10],
    ["fair_rosy", 12],
    ["light_neutral", 32],
    ["light_warm", 28],
    ["olive_light", 14],
    ["medium_olive", 4],
  ],
  south_asia: [
    ["olive_light", 8],
    ["medium_olive", 18],
    ["tan_golden", 24],
    ["tan_warm", 24],
    ["caramel_deep", 16],
    ["brown_medium", 10],
  ],
  southeast_asia: [
    ["light_warm", 12],
    ["olive_light", 24],
    ["medium_olive", 30],
    ["tan_golden", 22],
    ["tan_warm", 12],
  ],
  oceania: [
    ["porcelain_rosy", 14],
    ["fair_rosy", 22],
    ["light_neutral", 24],
    ["light_warm", 16],
    ["olive_light", 8],
    ["tan_golden", 6],
    ["tan_warm", 6],
    ["brown_medium", 4],
  ],
  global: [
    ["porcelain_rosy", 5],
    ["fair_rosy", 8],
    ["light_neutral", 10],
    ["light_warm", 10],
    ["olive_light", 10],
    ["medium_olive", 11],
    ["tan_golden", 10],
    ["tan_warm", 10],
    ["caramel_deep", 8],
    ["brown_medium", 7],
    ["brown_deep", 6],
    ["dark_ebony", 5],
  ],
};

const HAIR_COLOR_WEIGHTS: Readonly<Record<PortraitRegionGroup, readonly WeightEntry[]>> = {
  europe_north: [
    ["dark_brown", 22],
    ["chestnut", 18],
    ["light_brown", 20],
    ["dirty_blonde", 16],
    ["blonde", 14],
    ["ginger", 7],
    ["black", 3],
  ],
  europe_south: [
    ["jet_black", 10],
    ["black", 20],
    ["dark_brown", 32],
    ["chestnut", 20],
    ["light_brown", 12],
    ["dirty_blonde", 4],
    ["blonde", 2],
  ],
  latam_mixed: [
    ["jet_black", 18],
    ["black", 26],
    ["dark_brown", 28],
    ["chestnut", 14],
    ["light_brown", 8],
    ["dirty_blonde", 4],
    ["blonde", 2],
  ],
  latam_andes: [
    ["jet_black", 40],
    ["black", 36],
    ["dark_brown", 20],
    ["chestnut", 4],
  ],
  sub_saharan_africa: [
    ["jet_black", 55],
    ["black", 38],
    ["dark_brown", 7],
  ],
  mena: [
    ["jet_black", 32],
    ["black", 36],
    ["dark_brown", 24],
    ["chestnut", 8],
  ],
  east_asia: [
    ["jet_black", 56],
    ["black", 34],
    ["dark_brown", 10],
  ],
  south_asia: [
    ["jet_black", 52],
    ["black", 36],
    ["dark_brown", 12],
  ],
  southeast_asia: [
    ["jet_black", 52],
    ["black", 34],
    ["dark_brown", 14],
  ],
  oceania: [
    ["black", 14],
    ["dark_brown", 24],
    ["chestnut", 18],
    ["light_brown", 18],
    ["dirty_blonde", 12],
    ["blonde", 10],
    ["ginger", 4],
  ],
  global: [
    ["jet_black", 18],
    ["black", 20],
    ["dark_brown", 22],
    ["chestnut", 14],
    ["light_brown", 10],
    ["dirty_blonde", 6],
    ["blonde", 6],
    ["ginger", 4],
  ],
};

const EYE_COLOR_WEIGHTS: Readonly<Record<PortraitRegionGroup, readonly WeightEntry[]>> = {
  europe_north: [
    ["blue", 28],
    ["blue_grey", 18],
    ["green", 18],
    ["hazel", 16],
    ["brown", 12],
    ["dark_brown", 8],
  ],
  europe_south: [
    ["dark_brown", 26],
    ["brown", 26],
    ["hazel", 20],
    ["amber", 8],
    ["green", 10],
    ["blue_grey", 5],
    ["blue", 5],
  ],
  latam_mixed: [
    ["deep_brown", 16],
    ["dark_brown", 28],
    ["brown", 24],
    ["hazel", 14],
    ["amber", 6],
    ["green", 7],
    ["blue", 5],
  ],
  latam_andes: [
    ["deep_brown", 32],
    ["dark_brown", 42],
    ["brown", 20],
    ["hazel", 6],
  ],
  sub_saharan_africa: [
    ["deep_brown", 48],
    ["dark_brown", 38],
    ["brown", 12],
    ["amber", 2],
  ],
  mena: [
    ["deep_brown", 24],
    ["dark_brown", 34],
    ["brown", 22],
    ["hazel", 12],
    ["amber", 4],
    ["green", 4],
  ],
  east_asia: [
    ["deep_brown", 50],
    ["dark_brown", 38],
    ["brown", 12],
  ],
  south_asia: [
    ["deep_brown", 42],
    ["dark_brown", 38],
    ["brown", 16],
    ["hazel", 4],
  ],
  southeast_asia: [
    ["deep_brown", 44],
    ["dark_brown", 40],
    ["brown", 14],
    ["hazel", 2],
  ],
  oceania: [
    ["blue", 20],
    ["blue_grey", 12],
    ["green", 14],
    ["hazel", 16],
    ["brown", 18],
    ["dark_brown", 20],
  ],
  global: [
    ["deep_brown", 16],
    ["dark_brown", 22],
    ["brown", 18],
    ["hazel", 14],
    ["amber", 8],
    ["green", 8],
    ["blue_grey", 6],
    ["blue", 8],
  ],
};

function weightedPick(
  seed: number,
  channel: number,
  entries: readonly WeightEntry[],
  available: ReadonlySet<string>,
  fallbackList: readonly string[],
): string {
  const valid = entries.filter(([id, w]) => w > 0 && available.has(id));
  if (valid.length === 0) {
    return fallbackList[seededInt(seed, channel, Math.max(1, fallbackList.length))] ?? "";
  }
  const total = valid.reduce((sum, [, w]) => sum + w, 0);
  let target = seededUnit(seed, channel) * total;
  for (const [id, w] of valid) {
    target -= w;
    if (target <= 0) return id;
  }
  return valid[valid.length - 1]![0];
}

function stemFromPath(path: string): string {
  const file = path.split("/").pop() ?? path;
  return file.replace(/\.[^.]+$/, "");
}

function pickHairId(
  seed: number,
  region: PortraitRegionGroup,
  age: number,
  manifest: PortraitManifest,
): string | null {
  const hairs = manifest.assets.hair;
  if (hairs.length === 0) return null;
  const meta = manifest.assetMeta ?? {};
  const available = new Set(hairs.map((h) => h.id));
  const weights: WeightEntry[] = hairs.map((h) => {
    const m = meta[h.id];
    if (m?.minAge !== undefined && age < m.minAge) return [h.id, 0];
    const tex = m?.texture;
    if (region === "sub_saharan_africa") {
      if (tex === "coily") return [h.id, 42];
      if (tex === "buzz") return [h.id, 24];
      if (tex === "curly") return [h.id, 18];
      return [h.id, 6];
    }
    if (region === "latam_mixed") {
      if (tex === "coily" || tex === "curly") return [h.id, 26];
      if (tex === "wavy") return [h.id, 20];
      return [h.id, 18];
    }
    if (region === "east_asia" || region === "southeast_asia" || region === "latam_andes") {
      if (tex === "straight") return [h.id, 30];
      if (tex === "wavy") return [h.id, 16];
      if (tex === "buzz") return [h.id, 14];
      if (tex === "coily") return [h.id, 1];
      return [h.id, 6];
    }
    if (region === "europe_north") {
      if (tex === "straight" || tex === "wavy") return [h.id, 28];
      if (tex === "curly") return [h.id, 14];
      if (tex === "buzz") return [h.id, 12];
      if (tex === "coily") return [h.id, 4];
      return [h.id, 12];
    }
    return [h.id, 16];
  });
  return weightedPick(
    seed,
    14,
    weights,
    available,
    hairs.map((h) => h.id),
  );
}

function pickEyesId(
  seed: number,
  region: PortraitRegionGroup,
  manifest: PortraitManifest,
): string | null {
  const eyes = manifest.assets.eyes;
  if (eyes.length === 0) return null;
  const meta = manifest.assetMeta ?? {};
  const available = new Set(eyes.map((e) => e.id));
  const weights: WeightEntry[] = eyes.map((e) => {
    const tags = meta[e.id]?.tags ?? [];
    if (region === "east_asia") {
      return [e.id, tags.includes("monolid") ? 58 : tags.includes("narrow") ? 20 : 8];
    }
    if (region === "southeast_asia") {
      return [e.id, tags.includes("monolid") ? 36 : 16];
    }
    if (region === "latam_andes") {
      return [e.id, tags.includes("monolid") ? 24 : 18];
    }
    if (tags.includes("monolid")) {
      return [e.id, region === "global" ? 12 : 3];
    }
    return [e.id, 20];
  });
  return weightedPick(
    seed,
    11,
    weights,
    available,
    eyes.map((e) => e.id),
  );
}

function pickBeardId(seed: number, age: number, manifest: PortraitManifest): string | null {
  const beards = manifest.assets.beards.map(stemFromPath);
  if (beards.length === 0) return null;
  const meta = manifest.assetMeta ?? {};
  // Young players usually clean-shaven or light stubble
  const noneChance = age < 19 ? 0.85 : age < 22 ? 0.65 : age < 26 ? 0.45 : 0.35;
  if (seededUnit(seed, 16) < noneChance) return null;

  const eligible = beards.filter((id) => {
    const m = meta[id];
    if (age < 20 && m?.tags?.includes("full")) return false;
    return m?.minAge === undefined || age >= m.minAge;
  });
  if (eligible.length === 0) return null;
  return eligible[seededInt(seed, 17, eligible.length)] ?? null;
}

function pickAgeOverlay(seed: number, age: number, manifest: PortraitManifest): string | null {
  const overlays = manifest.assets.age.map(stemFromPath);
  if (overlays.length === 0 || age < 26) return null;
  const meta = manifest.assetMeta ?? {};
  const eligible = overlays.filter((id) => {
    const m = meta[id];
    return m?.minAge === undefined || age >= m.minAge;
  });
  if (eligible.length === 0) return null;
  // Prefer strongest applicable overlay for older veterans
  if (age >= 35) return eligible[eligible.length - 1] ?? null;
  if (seededUnit(seed, 18) < (age >= 31 ? 0.72 : 0.42)) {
    return eligible[eligible.length - 1] ?? null;
  }
  return null;
}

/** Deterministic kit pattern style derived from club id + name against available manifest masks. */
export function deriveKitPatternForClub(
  clubId: string,
  clubName: string,
  manifest?: PortraitManifest | null,
): PortraitPatternStyle {
  const seed = hashSeed(clubId, clubName);
  const available: PortraitPatternStyle[] = ["solid"];
  for (const style of PATTERN_STYLES) {
    if (style === "solid") continue;
    if (!manifest || manifest.assets.patterns[style]) {
      available.push(style);
    }
  }
  return available[seededInt(seed, 41, available.length)] ?? "solid";
}

/**
 * Generates a deterministic, stable-ID portrait DNA for a player given the current manifest.
 * Works identically with partial MVP manifests and expanded global manifests.
 */
export function generatePlayerPortraitDna(
  input: PlayerPortraitInput,
  manifest: PortraitManifest,
): PortraitDna {
  const seed = hashSeed(input.athleteId, input.name);
  const region = resolvePortraitRegion(input.nationId);
  const age = Number.isFinite(input.age) ? input.age : 24;

  const skinKeys = Object.keys(manifest.palettes.skin);
  const hairColorKeys = Object.keys(manifest.palettes.hair);
  const eyeColorKeys = Object.keys(manifest.palettes.eyes);

  const skin = weightedPick(seed, 1, SKIN_WEIGHTS[region], new Set(skinKeys), skinKeys);

  let hairColor = weightedPick(
    seed,
    2,
    HAIR_COLOR_WEIGHTS[region],
    new Set(hairColorKeys),
    hairColorKeys,
  );
  // Age-based greying (never grey under 20; progressive salt_pepper / grey_veteran >= 31)
  if (age < 20 && (hairColor === "salt_pepper" || hairColor === "grey_veteran")) {
    hairColor = hairColorKeys.includes("dark_brown") ? "dark_brown" : (hairColorKeys[0] ?? "black");
  } else if (age >= 31) {
    const greyRoll = seededUnit(seed, 3);
    if (age >= 36 && greyRoll < 0.34 && hairColorKeys.includes("grey_veteran")) {
      hairColor = "grey_veteran";
    } else if (age >= 31 && greyRoll < 0.28 && hairColorKeys.includes("salt_pepper")) {
      hairColor = "salt_pepper";
    }
  }

  const eyeColor = weightedPick(
    seed,
    4,
    EYE_COLOR_WEIGHTS[region],
    new Set(eyeColorKeys),
    eyeColorKeys,
  );

  const headIds = manifest.assets.heads.map(stemFromPath);
  const head = headIds[seededInt(seed, 10, Math.max(1, headIds.length))] ?? "head_01";
  const eyes = pickEyesId(seed, region, manifest);
  const browIds = manifest.assets.eyebrows.map(stemFromPath);
  const eyebrows =
    browIds.length > 0 ? (browIds[seededInt(seed, 12, browIds.length)] ?? null) : null;
  const noseIds = manifest.assets.noses.map(stemFromPath);
  const nose = noseIds.length > 0 ? (noseIds[seededInt(seed, 13, noseIds.length)] ?? null) : null;
  const mouthIds = manifest.assets.mouths.map((m) => m.id);
  const mouth =
    mouthIds.length > 0 ? (mouthIds[seededInt(seed, 15, mouthIds.length)] ?? null) : null;

  const hair = pickHairId(seed, region, age, manifest);
  const beard = pickBeardId(seed, age, manifest);
  const ageOverlay = pickAgeOverlay(seed, age, manifest);

  const jerseys = manifest.assets.jerseys.map((j) => j.id);
  const shortsList = manifest.assets.shorts.map((s) => s.id);
  const socksList = manifest.assets.socks.map((s) => s.id);
  const bootsList = manifest.assets.boots.map(stemFromPath);

  const jersey = jerseys[seededInt(seed, 21, Math.max(1, jerseys.length))] ?? "kit_01";
  const shorts = shortsList[seededInt(seed, 22, Math.max(1, shortsList.length))] ?? "shorts_01";
  const socks = socksList[seededInt(seed, 23, Math.max(1, socksList.length))] ?? "socks_01";
  const boots = bootsList[seededInt(seed, 24, Math.max(1, bootsList.length))] ?? "boots_01";

  return {
    region,
    skin,
    hairColor,
    eyeColor,
    head,
    eyes,
    eyebrows,
    nose,
    mouth,
    hair,
    beard,
    age: ageOverlay,
    jersey,
    shorts,
    socks,
    boots,
  };
}
