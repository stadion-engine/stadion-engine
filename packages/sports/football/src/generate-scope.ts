// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackAthleteRow,
  DataPackCompetition,
  DataPackCountry,
  DataPackGraphicsEntry,
  DataPackTeamRow,
  DataPackTerritory,
  DataPackType,
  KnockoutRoundConfig,
} from "@stadion-engine/data";
import { generateClubGraphics } from "@stadion-engine/graphics";
import { createRng, type Rng } from "@stadion-engine/kernel";
import { deriveScopeSeed, type ScopePackGeneratorOptions } from "@stadion-engine/pack-resolver";
import {
  createDefaultFootballAttributes,
  type FootballAttributes,
  type FootballPosition,
} from "./attributes.js";
import { generatePersonName } from "./names.js";
import { clamp, MAX_ABILITY, MAX_ATTRIBUTE, MIN_ATTRIBUTE } from "./progression.js";
import type { FootballStrategyId } from "./tactics.js";

export { deriveScopeSeed };

export type GenerateScopePackOptions = ScopePackGeneratorOptions & {
  /** Whether to include a knockout cup competition for the generated scope (defaults to `true`). */
  includeCup?: boolean;
};

/** Reputation bounds for Tier 1 and Tier 2 generated clubs in a scope. */
export interface ScopeReputationProfile {
  tier1Min: number;
  tier1Max: number;
  tier2Min: number;
  tier2Max: number;
}

const DEFAULT_TIE_BREAKERS = [
  "points",
  "scoreDifference",
  "scoreFor",
  "headToHead",
  "participantName",
];

const STRATEGY_POOL: readonly FootballStrategyId[] = [
  "balanced",
  "attacking",
  "defensive",
  "counter",
];

const BASE_SQUAD_ROLES: readonly FootballPosition[] = [
  "gk",
  "gk",
  "df",
  "df",
  "df",
  "df",
  "df",
  "df",
  "mf",
  "mf",
  "mf",
  "mf",
  "mf",
  "mf",
  "fw",
  "fw",
  "fw",
  "fw",
];

const EXTRA_SQUAD_ROLES: readonly FootballPosition[] = ["df", "mf", "fw", "gk"];

// 100% synthetic phonetic syllables with zero real-world club or city IP.
const SYNTH_ONSETS = [
  "Val",
  "Nor",
  "Bel",
  "Cor",
  "Sol",
  "Mar",
  "Ver",
  "Alt",
  "Bris",
  "Kal",
  "Drav",
  "Forn",
  "Gran",
  "Harv",
  "Jor",
  "Lom",
  "Mir",
  "Orr",
  "Pell",
  "Rov",
  "Sar",
  "Tav",
  "Ulv",
  "Zan",
] as const;

const SYNTH_CORES = [
  "en",
  "ar",
  "is",
  "on",
  "al",
  "or",
  "em",
  "ur",
  "an",
  "ir",
  "ol",
  "el",
] as const;

const SYNTH_CODAS = [
  "ia",
  "o",
  "a",
  "os",
  "er",
  "um",
  "is",
  "en",
  "al",
  "ik",
  "ara",
  "ona",
] as const;

const CLUB_DESCRIPTORS = [
  "Atlético",
  "União",
  "Estrela",
  "Esporte",
  "Sporting",
  "Real",
  "Clube",
  "FC",
  "SC",
  "AC",
  "EC",
  "United",
  "Rovers",
  "Wanderers",
] as const;

const PREFIX_DESCRIPTORS = new Set<string>([
  "Atlético",
  "União",
  "Estrela",
  "Esporte",
  "Sporting",
  "Real",
  "Clube",
]);

function pick<T>(items: readonly T[], rng: Rng): T {
  const index = Math.floor(rng.next() * items.length);
  return items[Math.min(index, items.length - 1)] as T;
}

function randomInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng.next() * (max - min + 1));
}

function toEven(n: number): number {
  return n % 2 === 0 ? n : n + 1;
}

function clampReputation(value: number): number {
  return Math.round(clamp(value, 400, 9500));
}

/**
 * Calibrates club reputation ranges based on territorial scope level and
 * how many qualification slots upper competitions request from this scope.
 */
export function calibrateScopeReputation(
  scopeType: Exclude<DataPackType, "atlas">,
  requestedSlots: number,
): ScopeReputationProfile {
  const slotBoost = Math.min(12, Math.max(0, Math.floor(requestedSlots) - 1)) * 180;

  let raw: [number, number, number, number];
  switch (scopeType) {
    case "world":
      raw = [6200 + slotBoost * 0.5, 8600 + slotBoost * 0.5, 4800, 6400];
      break;
    case "continental":
      raw = [5400 + slotBoost * 0.7, 7800 + slotBoost * 0.7, 4000, 5600];
      break;
    case "country":
      raw = [3600 + slotBoost, 6400 + slotBoost, 2200 + slotBoost * 0.5, 4000 + slotBoost * 0.5];
      break;
    case "region":
      raw = [
        2000 + slotBoost * 0.7,
        4200 + slotBoost * 0.7,
        1200 + slotBoost * 0.4,
        2500 + slotBoost * 0.4,
      ];
      break;
    case "local":
    case "custom":
      raw = [
        1100 + slotBoost * 0.5,
        2600 + slotBoost * 0.5,
        650 + slotBoost * 0.3,
        1500 + slotBoost * 0.3,
      ];
      break;
  }

  return {
    tier1Min: clampReputation(raw[0]),
    tier1Max: clampReputation(raw[1]),
    tier2Min: clampReputation(raw[2]),
    tier2Max: clampReputation(raw[3]),
  };
}

/**
 * Derives procedural athlete Current Ability and Potential Ability calibrated
 * to the parent club reputation.
 */
export function calibrateAbilityFromReputation(
  reputation: number,
  rng: Rng,
): { currentAbility: number; potentialAbility: number } {
  const meanCa = clamp(Math.round(42 + (reputation / 9500) * 120), 40, 170);
  const jitter = Math.round((rng.next() - 0.5) * 24);
  const currentAbility = clamp(meanCa + jitter, 38, 180);
  const potentialAbility = clamp(
    currentAbility + Math.round(rng.next() * 24),
    currentAbility,
    MAX_ABILITY,
  );
  return { currentAbility, potentialAbility };
}

function generateSyntheticToponym(rng: Rng): string {
  const onset = pick(SYNTH_ONSETS, rng);
  const core = pick(SYNTH_CORES, rng);
  const coda = pick(SYNTH_CODAS, rng);
  return `${onset}${core}${coda}`;
}

function generateUniqueClubIdentity(
  rng: Rng,
  index: number,
  usedNames: Set<string>,
  usedCodes: Set<string>,
): { name: string; shortName: string; code: string } {
  let name = "";
  let toponym = "";

  for (let attempt = 0; attempt < 64; attempt += 1) {
    toponym = generateSyntheticToponym(rng);
    const descriptor = pick(CLUB_DESCRIPTORS, rng);
    const candidate = PREFIX_DESCRIPTORS.has(descriptor)
      ? `${descriptor} ${toponym}`
      : `${toponym} ${descriptor}`;
    if (!usedNames.has(candidate)) {
      name = candidate;
      break;
    }
  }
  if (!name) {
    toponym = generateSyntheticToponym(rng);
    name = `${toponym} SC ${index + 1}`;
  }
  usedNames.add(name);

  const shortName =
    name.length <= 18 ? name : toponym.length <= 18 ? toponym : name.slice(0, 18).trim();

  const lettersOnly = toponym.replace(/[^a-zA-Z]/g, "").toUpperCase();
  const baseCode = (lettersOnly.slice(0, 3) || "FCT").padEnd(3, "X");
  let code = baseCode;
  if (usedCodes.has(code)) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    for (let c = 0; c < alphabet.length; c += 1) {
      const candidate = `${baseCode.slice(0, 2)}${alphabet[c]}`;
      if (!usedCodes.has(candidate)) {
        code = candidate;
        break;
      }
    }
  }
  usedCodes.add(code);

  return { name, shortName, code };
}

function buildAttributesForPosition(
  rng: Rng,
  currentAbility: number,
  position: FootballPosition,
): FootballAttributes {
  const mean = clamp(currentAbility / 10, MIN_ATTRIBUTE, MAX_ATTRIBUTE);
  const attrs = createDefaultFootballAttributes(mean);
  for (const key of Object.keys(attrs) as (keyof FootballAttributes)[]) {
    let bias = 0;
    if (position === "fw" && (key === "finishing" || key === "shooting" || key === "pace")) {
      bias = 1.5;
    } else if (position === "mf" && (key === "passing" || key === "stamina")) {
      bias = 1.5;
    } else if (
      (position === "df" || position === "gk") &&
      (key === "tackling" || key === "positioning")
    ) {
      bias = 1.5;
    }
    const jitter = Math.round((rng.next() - 0.5) * 4 + bias);
    attrs[key] = clamp(Math.round(mean + jitter), MIN_ATTRIBUTE, MAX_ATTRIBUTE);
  }
  return attrs;
}

function buildSquadAthletes(
  rng: Rng,
  team: DataPackTeamRow,
  seasonYear: number,
): DataPackAthleteRow[] {
  const extraCount = randomInt(rng, 0, 4);
  const roles: FootballPosition[] = [...BASE_SQUAD_ROLES];
  for (let i = 0; i < extraCount; i += 1) {
    roles.push(pick(EXTRA_SQUAD_ROLES, rng));
  }

  return roles.map((position, slot) => {
    const age = randomInt(rng, 17, 34);
    const month = String(randomInt(rng, 1, 12)).padStart(2, "0");
    const day = String(randomInt(rng, 1, 28)).padStart(2, "0");
    const birthDate = `${seasonYear - age}-${month}-${day}`;
    const { currentAbility, potentialAbility } = calibrateAbilityFromReputation(
      team.reputation,
      rng,
    );
    const wage = Math.max(450, Math.round(currentAbility * currentAbility * 3.2));
    const contractExpires = `${seasonYear + randomInt(rng, 1, 4)}-06-30`;
    const attributes = buildAttributesForPosition(rng, currentAbility, position);

    return {
      id: `${team.id}_a${slot + 1}`,
      teamId: team.id,
      name: generatePersonName(rng),
      birthDate,
      positions: [position],
      currentAbility,
      potentialAbility,
      wage,
      contractExpires,
      ...(team.countryId !== undefined ? { nationalityCountryId: team.countryId } : {}),
      attributes: {
        finishing: attributes.finishing,
        shooting: attributes.shooting,
        passing: attributes.passing,
        tackling: attributes.tackling,
        positioning: attributes.positioning,
        pace: attributes.pace,
        stamina: attributes.stamina,
      },
    };
  });
}

function buildKnockoutRounds(teamCount: number): KnockoutRoundConfig[] {
  let bracket = 2;
  while (bracket * 2 <= teamCount && bracket < 32) {
    bracket *= 2;
  }

  const labelBySize: Record<number, string> = {
    32: "round_of_32",
    16: "round_of_16",
    8: "quarter",
    4: "semi",
    2: "final",
  };

  const rounds: KnockoutRoundConfig[] = [];
  for (let size = bracket; size >= 2; size = Math.floor(size / 2)) {
    rounds.push({
      round: labelBySize[size] ?? `round_${size}`,
      teams: size,
      twoLegged: false,
      extraTime: true,
    });
  }
  return rounds;
}

function buildLeagueCompetition(opts: {
  id: string;
  name: string;
  shortName: string;
  code: string;
  teamIds: string[];
  tier: number;
  pyramidId: string;
  territoryId: string;
  countryId?: string;
  regionId?: string;
  promotionSlots?: number;
  relegationSlots?: number;
  startMonth: number;
  endMonth: number;
}): DataPackCompetition {
  return {
    id: opts.id,
    name: opts.name,
    shortName: opts.shortName,
    code: opts.code,
    format: "league_round_robin",
    legs: 2,
    tier: opts.tier,
    teamIds: opts.teamIds,
    tieBreakers: [...DEFAULT_TIE_BREAKERS],
    pyramidId: opts.pyramidId,
    territoryId: opts.territoryId,
    ...(opts.countryId !== undefined ? { countryId: opts.countryId } : {}),
    ...(opts.regionId !== undefined ? { regionId: opts.regionId } : {}),
    ...(opts.promotionSlots !== undefined ? { promotionSlots: opts.promotionSlots } : {}),
    ...(opts.relegationSlots !== undefined ? { relegationSlots: opts.relegationSlots } : {}),
    calendar: {
      type: "calendar_year",
      startMonth: opts.startMonth,
      endMonth: opts.endMonth,
      phases: [
        {
          type: "regular_season",
          name: "Regular Season",
          order: 1,
          format: "round_robin",
          teamsQualify: 1,
          pointsCarryOver: false,
          tieBreakers: [...DEFAULT_TIE_BREAKERS],
        },
      ],
    },
  };
}

function buildCupCompetition(opts: {
  id: string;
  name: string;
  shortName: string;
  code: string;
  teamIds: string[];
  pyramidId: string;
  territoryId: string;
  countryId?: string;
  regionId?: string;
  startMonth: number;
  endMonth: number;
}): DataPackCompetition {
  return {
    id: opts.id,
    name: opts.name,
    shortName: opts.shortName,
    code: opts.code,
    format: "pure_knockout",
    legs: 1,
    isCup: true,
    teamIds: opts.teamIds,
    tieBreakers: [...DEFAULT_TIE_BREAKERS],
    pyramidId: opts.pyramidId,
    territoryId: opts.territoryId,
    ...(opts.countryId !== undefined ? { countryId: opts.countryId } : {}),
    ...(opts.regionId !== undefined ? { regionId: opts.regionId } : {}),
    calendar: {
      type: "calendar_year",
      startMonth: opts.startMonth,
      endMonth: opts.endMonth,
      phases: [
        {
          type: "knockout",
          name: "Knockout",
          order: 1,
          format: "knockout",
          knockoutRounds: buildKnockoutRounds(opts.teamIds.length),
          teamsQualify: 1,
          pointsCarryOver: false,
          tieBreakers: ["scoreDifference", "scoreFor", "participantName"],
        },
      ],
    },
  };
}

function toGraphicsEntry(team: DataPackTeamRow): DataPackGraphicsEntry {
  const generated = generateClubGraphics({ id: team.id, name: team.name });
  return {
    teamId: generated.teamId,
    colors: {
      primary: generated.colors.primary,
      secondary: generated.colors.secondary,
      accent: generated.colors.accent,
    },
    crest: generated.crest,
    kits: {
      home: {
        style: generated.kits.home.style,
        shirt: generated.kits.home.shirt,
        shorts: generated.kits.home.shorts,
        socks: generated.kits.home.socks,
        ...(generated.kits.home.trim !== undefined ? { trim: generated.kits.home.trim } : {}),
        markup: generated.kits.home.markup,
      },
      away: {
        style: generated.kits.away.style,
        shirt: generated.kits.away.shirt,
        shorts: generated.kits.away.shorts,
        socks: generated.kits.away.socks,
        ...(generated.kits.away.trim !== undefined ? { trim: generated.kits.away.trim } : {}),
        markup: generated.kits.away.markup,
      },
    },
  };
}

function scopeDimensions(
  scopeType: Exclude<DataPackType, "atlas">,
  requestedSlots: number,
): {
  tier1Count: number;
  tier2Count: number;
  promoRelegSlots: number;
  startMonth: number;
  endMonth: number;
  cupStartMonth: number;
  cupEndMonth: number;
} {
  if (scopeType === "country") {
    const tier1Count = toEven(Math.max(10, Math.min(20, requestedSlots + 8)));
    const tier2Count = toEven(Math.max(8, Math.min(16, tier1Count - 2)));
    const promoRelegSlots = Math.max(
      1,
      Math.min(3, Math.floor(Math.min(tier1Count, tier2Count) / 4)),
    );
    return {
      tier1Count,
      tier2Count,
      promoRelegSlots,
      startMonth: 4,
      endMonth: 11,
      cupStartMonth: 2,
      cupEndMonth: 10,
    };
  }
  if (scopeType === "region") {
    const tier1Count = toEven(Math.max(8, requestedSlots + 2));
    const tier2Count = toEven(Math.max(6, Math.floor(tier1Count * 0.75)));
    const promoRelegSlots = Math.max(
      1,
      Math.min(2, Math.floor(Math.min(tier1Count, tier2Count) / 4)),
    );
    return {
      tier1Count,
      tier2Count,
      promoRelegSlots,
      startMonth: 1,
      endMonth: 4,
      cupStartMonth: 1,
      cupEndMonth: 4,
    };
  }
  if (scopeType === "local" || scopeType === "custom") {
    const tier1Count = toEven(Math.max(6, requestedSlots + 2));
    const tier2Count = toEven(Math.max(6, Math.floor(tier1Count * 0.75)));
    const promoRelegSlots = Math.max(
      1,
      Math.min(2, Math.floor(Math.min(tier1Count, tier2Count) / 4)),
    );
    return {
      tier1Count,
      tier2Count,
      promoRelegSlots,
      startMonth: 1,
      endMonth: 5,
      cupStartMonth: 1,
      cupEndMonth: 5,
    };
  }
  // continental | world
  return {
    tier1Count: toEven(Math.max(8, requestedSlots + 6)),
    tier2Count: 0,
    promoRelegSlots: 0,
    startMonth: 3,
    endMonth: 10,
    cupStartMonth: 3,
    cupEndMonth: 10,
  };
}

/**
 * Generates a complete, deterministic, 100% fictional football Data Pack module
 * for a requested territorial scope (`local`, `custom`, `region`, `country`, `continental`, `world`).
 */
export function generateScopePack(options: GenerateScopePackOptions): DataPack {
  const rng = createRng(options.seed >>> 0);
  const seasonYear = options.seasonYear ?? 2026;
  const includeCup = options.includeCup ?? true;
  const requestedSlots = Math.max(1, options.requestedSlots);

  const scopeSlug =
    options.scopeCode
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 20) || "scope";
  const manifestId = `gen-${options.scopeType}-${scopeSlug}`;
  const shortCode = options.scopeCode.toUpperCase();
  const fallbackToponym = generateSyntheticToponym(rng);
  const scopeLabel = options.territoryName?.trim() || `${fallbackToponym} (${shortCode})`;

  const dims = scopeDimensions(options.scopeType, requestedSlots);
  const repProfile = calibrateScopeReputation(options.scopeType, requestedSlots);

  const countryIdForScope =
    options.scopeType === "country"
      ? options.scopeCode
      : options.scopeType === "region" && options.parentScopeCode
        ? options.parentScopeCode
        : undefined;
  const regionIdForScope = options.scopeType === "region" ? options.scopeCode : undefined;

  const usedNames = new Set<string>();
  const usedCodes = new Set<string>();
  const teams: DataPackTeamRow[] = [];
  const athletes: DataPackAthleteRow[] = [];
  const graphics: DataPackGraphicsEntry[] = [];
  const tier1Teams: DataPackTeamRow[] = [];
  const tier2Teams: DataPackTeamRow[] = [];

  const totalCount = dims.tier1Count + dims.tier2Count;
  for (let i = 0; i < totalCount; i += 1) {
    const isTier1 = i < dims.tier1Count;
    const minRep = isTier1 ? repProfile.tier1Min : repProfile.tier2Min;
    const maxRep = isTier1 ? repProfile.tier1Max : repProfile.tier2Max;
    const reputation = randomInt(rng, Math.min(minRep, maxRep), Math.max(minRep, maxRep));
    const identity = generateUniqueClubIdentity(rng, i, usedNames, usedCodes);

    const team: DataPackTeamRow = {
      id: `gen_${scopeSlug}_c${i + 1}`,
      name: identity.name,
      shortName: identity.shortName,
      code: identity.code,
      reputation,
      balance: reputation * 500,
      transferBudget: reputation * 85,
      wageBudget: reputation * 24,
      strategyId: pick(STRATEGY_POOL, rng),
      territoryId: options.scopeCode,
      ...(countryIdForScope !== undefined ? { countryId: countryIdForScope } : {}),
      ...(regionIdForScope !== undefined ? { regionId: regionIdForScope } : {}),
    };

    teams.push(team);
    if (isTier1) tier1Teams.push(team);
    else tier2Teams.push(team);

    athletes.push(...buildSquadAthletes(rng, team, seasonYear));
    graphics.push(toGraphicsEntry(team));
  }

  // Sort rankings cleanly by reputation so exports pick the strongest fictional sides first.
  const sortByRep = (a: DataPackTeamRow, b: DataPackTeamRow) =>
    b.reputation - a.reputation || a.id.localeCompare(b.id);
  const tier1RankedIds = [...tier1Teams].sort(sortByRep).map((t) => t.id);
  const tier2RankedIds = [...tier2Teams].sort(sortByRep).map((t) => t.id);

  const pyramidId = `${options.scopeType}:${options.scopeCode}`;
  const competitions: DataPackCompetition[] = [];

  const div1Id = `gen_${scopeSlug}_div1`;
  const div2Id = `gen_${scopeSlug}_div2`;
  const cupId = `gen_${scopeSlug}_cup`;
  const codeBase = shortCode.replace(/[^A-Z0-9]/g, "").slice(0, 4) || "GEN";

  const div1Label =
    options.scopeType === "country"
      ? `${scopeLabel} — Division 1`
      : options.scopeType === "region"
        ? `${scopeLabel} — Série A1`
        : `${scopeLabel} — League 1`;

  competitions.push(
    buildLeagueCompetition({
      id: div1Id,
      name: div1Label,
      shortName: `${codeBase} 1`,
      code: `${codeBase}1`,
      teamIds: tier1RankedIds,
      tier: 1,
      pyramidId,
      territoryId: options.scopeCode,
      ...(countryIdForScope !== undefined ? { countryId: countryIdForScope } : {}),
      ...(regionIdForScope !== undefined ? { regionId: regionIdForScope } : {}),
      ...(dims.tier2Count > 0 ? { promotionSlots: 0, relegationSlots: dims.promoRelegSlots } : {}),
      startMonth: dims.startMonth,
      endMonth: dims.endMonth,
    }),
  );

  if (dims.tier2Count > 0) {
    const div2Label =
      options.scopeType === "country"
        ? `${scopeLabel} — Division 2`
        : options.scopeType === "region"
          ? `${scopeLabel} — Série A2`
          : `${scopeLabel} — League 2`;

    competitions.push(
      buildLeagueCompetition({
        id: div2Id,
        name: div2Label,
        shortName: `${codeBase} 2`,
        code: `${codeBase}2`,
        teamIds: tier2RankedIds,
        tier: 2,
        pyramidId,
        territoryId: options.scopeCode,
        ...(countryIdForScope !== undefined ? { countryId: countryIdForScope } : {}),
        ...(regionIdForScope !== undefined ? { regionId: regionIdForScope } : {}),
        promotionSlots: dims.promoRelegSlots,
        relegationSlots: 0,
        startMonth: dims.startMonth,
        endMonth: dims.endMonth,
      }),
    );
  }

  if (includeCup) {
    competitions.push(
      buildCupCompetition({
        id: cupId,
        name: `${scopeLabel} — Cup`,
        shortName: `${codeBase} Cup`,
        code: `${codeBase}C`,
        teamIds: [...tier1RankedIds, ...tier2RankedIds],
        pyramidId,
        territoryId: options.scopeCode,
        ...(countryIdForScope !== undefined ? { countryId: countryIdForScope } : {}),
        ...(regionIdForScope !== undefined ? { regionId: regionIdForScope } : {}),
        startMonth: dims.cupStartMonth,
        endMonth: dims.cupEndMonth,
      }),
    );
  }

  const territoryKind =
    options.scopeType === "continental"
      ? "continent"
      : options.scopeType === "world"
        ? "world"
        : options.scopeType;

  const territories: DataPackTerritory[] = [
    {
      id: options.scopeCode,
      ...(options.parentScopeCode !== undefined ? { parentId: options.parentScopeCode } : {}),
      kind: territoryKind,
      name: scopeLabel,
      shortName: scopeLabel,
      code: shortCode,
    },
  ];

  const countries: DataPackCountry[] | undefined =
    options.scopeType === "country"
      ? [
          {
            id: options.scopeCode,
            name: scopeLabel,
            shortName: scopeLabel,
            code: shortCode,
          },
        ]
      : undefined;

  const champions: Record<string, string> = {};
  if (tier1RankedIds[0]) champions[div1Id] = tier1RankedIds[0];
  if (dims.tier2Count > 0 && tier2RankedIds[0]) champions[div2Id] = tier2RankedIds[0];

  const rankingsByCompetition: Record<string, string[]> = {
    [div1Id]: tier1RankedIds,
    ...(dims.tier2Count > 0 ? { [div2Id]: tier2RankedIds } : {}),
  };

  const cupWinners: Record<string, string> | undefined =
    includeCup && tier1RankedIds[0] ? { [cupId]: tier1RankedIds[0] } : undefined;

  return {
    manifest: {
      schemaVersion: 2,
      id: manifestId,
      name: scopeLabel,
      shortName: scopeLabel,
      code: shortCode,
      type: options.scopeType,
      scope: {
        code: options.scopeCode,
        ...(options.parentScopeCode !== undefined ? { parentScope: options.parentScopeCode } : {}),
        territoryId: options.scopeCode,
        ...(countryIdForScope !== undefined ? { countryCode: countryIdForScope } : {}),
        ...(regionIdForScope !== undefined ? { regionCode: regionIdForScope } : {}),
      },
      sport: "football",
      license: "Procedural (100% Fictional)",
      author: "Stadion Engine Procedural Generator",
      description: `Procedurally generated fictional ${options.scopeType} module for scope ${shortCode}`,
      exports: {
        ranking: [...tier1RankedIds, ...tier2RankedIds],
        champions,
        ...(cupWinners !== undefined ? { cupWinners } : {}),
        rankingsByCompetition,
      },
      files: {
        teams: "teams.csv",
        athletes: "athletes.csv",
        competitions: "competitions.json",
        graphics: "graphics.json",
        territories: "territories.json",
        ...(countries !== undefined ? { countries: "countries.json" } : {}),
      },
      competitionSchemaVersion: 2,
    },
    teams,
    athletes,
    competitions,
    territories,
    ...(countries !== undefined ? { countries } : {}),
    graphics,
  };
}
