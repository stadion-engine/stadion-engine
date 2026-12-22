// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  CalendarType,
  DataPackAthleteRow,
  DataPackCompetition,
  DataPackGraphicsEntry,
  DataPackTeamRow,
} from "@stadion-engine/data";
import { generateClubGraphics } from "@stadion-engine/graphics";
import { createRng, type Rng } from "@stadion-engine/kernel";
import { flagAssetForCode } from "../flag-assets.js";
import { colorsFromFlag, renderFlagSvg } from "../flags.js";
import { curatedBraUfFlag } from "../geo/bra-uf-flags.js";
import { regionFlagSrc } from "../geo/world-cities.js";
import { generateCulturalAthleteName } from "../names.js";
import type { ClubSeedDef, CultureId } from "../types.js";
import { STRATEGY_POOL, TIE_BREAKERS } from "../constants.js";

const BASE_SQUAD: readonly string[] = [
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

function pickStrategy(rng: Rng): string {
  return STRATEGY_POOL[Math.floor(rng.next() * STRATEGY_POOL.length)] ?? "balanced";
}

export function teamRowsFromClubs(
  clubs: readonly ClubSeedDef[],
  opts: {
    countryId?: string;
    regionId?: string;
    territoryId?: string;
    balanceScale?: number;
  } = {},
): DataPackTeamRow[] {
  const scale = opts.balanceScale ?? 1;
  return clubs.map((club) => ({
    id: club.slug,
    name: club.name,
    shortName: club.shortName,
    code: club.code,
    reputation: club.reputation,
    balance: Math.round(club.reputation * 1200 * scale),
    transferBudget: Math.round(club.reputation * 180 * scale),
    wageBudget: Math.round(club.reputation * 90 * scale),
    strategyId: "balanced",
    ...(opts.countryId ? { countryId: opts.countryId } : {}),
    ...(opts.regionId ? { regionId: opts.regionId } : {}),
    ...(opts.territoryId ? { territoryId: opts.territoryId } : {}),
    canonicalId: club.slug,
  }));
}

export function assignStrategies(teams: DataPackTeamRow[], seed: number): DataPackTeamRow[] {
  const rng = createRng(seed ^ 0x51a7);
  return teams.map((team) => ({
    ...team,
    strategyId: pickStrategy(rng),
  }));
}

export function generateAthletesForTeams(
  teams: readonly DataPackTeamRow[],
  culture: CultureId,
  seed: number,
  nationalityCountryId?: string,
): DataPackAthleteRow[] {
  const rng = createRng(seed ^ 0xa7e1);
  const athletes: DataPackAthleteRow[] = [];
  for (const team of teams) {
    const squadSize = 18 + Math.floor(rng.next() * 5);
    for (let i = 0; i < squadSize; i += 1) {
      const pos = BASE_SQUAD[i % BASE_SQUAD.length] ?? "mf";
      const meanCa = Math.round(42 + (team.reputation / 9500) * 120);
      const caJitter = Math.round((rng.next() - 0.5) * 24);
      const currentAbility = Math.max(38, Math.min(180, meanCa + caJitter));
      const potentialAbility = Math.min(200, currentAbility + Math.round(rng.next() * 24));
      const age = 17 + Math.floor(rng.next() * 18);
      const birthYear = 2027 - age;
      const month = 1 + Math.floor(rng.next() * 12);
      const day = 1 + Math.floor(rng.next() * 28);
      const mean = Math.round(currentAbility / 2);
      const attrJitter = () => Math.round((rng.next() - 0.5) * 8);
      athletes.push({
        id: `${team.id}_p${i + 1}`,
        teamId: team.id,
        name: generateCulturalAthleteName(culture, rng),
        birthDate: `${birthYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        positions: [pos],
        currentAbility,
        potentialAbility,
        wage: Math.max(450, Math.round(currentAbility * currentAbility * 3.2)),
        contractExpires: `${2027 + 1 + Math.floor(rng.next() * 4)}-06-30`,
        ...(nationalityCountryId ? { nationalityCountryId } : {}),
        attributes: {
          finishing: Math.max(1, Math.min(20, mean + attrJitter())),
          shooting: Math.max(1, Math.min(20, mean + attrJitter())),
          passing: Math.max(1, Math.min(20, mean + attrJitter())),
          tackling: Math.max(1, Math.min(20, mean + attrJitter())),
          positioning: Math.max(1, Math.min(20, mean + attrJitter())),
          pace: Math.max(1, Math.min(20, mean + attrJitter())),
          stamina: Math.max(1, Math.min(20, mean + attrJitter())),
        },
      });
    }
  }
  return athletes;
}

export function graphicsForTeams(teams: readonly DataPackTeamRow[]): DataPackGraphicsEntry[] {
  return teams.map((team) => {
    const g = generateClubGraphics({ id: team.id, name: team.name });
    return {
      teamId: team.id,
      colors: g.colors,
      crest: g.crest,
      kits: {
        home: {
          style: g.kits.home.style,
          shirt: g.kits.home.shirt,
          shorts: g.kits.home.shorts,
          socks: g.kits.home.socks,
          ...(g.kits.home.trim ? { trim: g.kits.home.trim } : {}),
          markup: g.kits.home.markup,
        },
        away: {
          style: g.kits.away.style,
          shirt: g.kits.away.shirt,
          shorts: g.kits.away.shorts,
          socks: g.kits.away.socks,
          ...(g.kits.away.trim ? { trim: g.kits.away.trim } : {}),
          markup: g.kits.away.markup,
        },
      },
    };
  });
}

/**
 * Like `graphicsForTeams`, but when the club belongs to a region with a flag
 * file, the crest becomes that region's flag image.
 * Brazilian UF flags also set the kit colors from the flag palette.
 */
export function graphicsForTeamsWithRegionFlags(
  teams: readonly DataPackTeamRow[],
): DataPackGraphicsEntry[] {
  return teams.map((team) => {
    const regionSrc = regionFlagSrc(team.regionId);
    const ufSpec = team.code ? curatedBraUfFlag(team.code) : null;
    if (!ufSpec) {
      const graphics = graphicsForTeams([team])[0]!;
      if (!regionSrc) return graphics;
      return { ...graphics, crest: { kind: "image", src: regionSrc } };
    }
    const flagColors = colorsFromFlag(ufSpec);
    const primary = flagColors[0] ?? "#111111";
    const secondary = flagColors[1] ?? "#FFFFFF";
    const accent = flagColors[2] ?? secondary;
    const g = generateClubGraphics({ id: team.id, name: team.name });
    return {
      teamId: team.id,
      colors: {
        primary,
        secondary,
        accent,
      },
      crest: (team.code ? flagAssetForCode(team.code) : null) ?? renderFlagSvg(ufSpec),
      kits: {
        home: {
          style: g.kits.home.style,
          shirt: primary,
          shorts: secondary,
          socks: primary,
          ...(g.kits.home.trim ? { trim: accent } : { trim: accent }),
          markup: g.kits.home.markup,
        },
        away: {
          style: g.kits.away.style,
          shirt: secondary,
          shorts: primary,
          socks: secondary,
          trim: accent,
          markup: g.kits.away.markup,
        },
      },
    };
  });
}

function knockoutRoundsFor(teamCount: number, twoLegged: boolean) {
  const rounds: Array<{ round: string; teams: number; twoLegged: boolean }> = [];
  let teams = Math.max(2, teamCount);
  // Pad to power of 2 for cleaner brackets when needed.
  let size = 2;
  while (size < teams) size *= 2;
  if (size > teams) {
    rounds.push({ round: "preliminary", teams, twoLegged });
    teams = size / 2;
  }
  const names = ["round_of_64", "round_of_32", "round_of_16", "quarter", "semi", "final"] as const;
  while (teams >= 2) {
    const name =
      teams === 2
        ? "final"
        : teams === 4
          ? "semi"
          : teams === 8
            ? "quarter"
            : teams === 16
              ? "round_of_16"
              : teams === 32
                ? "round_of_32"
                : teams === 64
                  ? "round_of_64"
                  : `r${teams}`;
    rounds.push({
      round: names.includes(name as (typeof names)[number]) ? name : `r${teams}`,
      teams,
      twoLegged: teams === 2 ? false : twoLegged,
    });
    teams = Math.floor(teams / 2);
  }
  return rounds;
}

export function leagueCompetition(opts: {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  teamIds: string[];
  tier: number;
  legs?: 1 | 2;
  calendarType: CalendarType;
  startMonth: number;
  endMonth: number;
  promotionSlots?: number;
  relegationSlots?: number;
  pyramidId: string;
  countryId?: string;
  regionId?: string;
  territoryId?: string;
}): DataPackCompetition {
  return {
    id: opts.id,
    name: opts.name,
    ...(opts.shortName ? { shortName: opts.shortName } : {}),
    ...(opts.code ? { code: opts.code } : {}),
    format: "league_round_robin",
    legs: opts.legs ?? 2,
    teamIds: opts.teamIds,
    tieBreakers: [...TIE_BREAKERS],
    tier: opts.tier,
    ...(opts.promotionSlots != null ? { promotionSlots: opts.promotionSlots } : {}),
    ...(opts.relegationSlots != null ? { relegationSlots: opts.relegationSlots } : {}),
    calendar: {
      type: opts.calendarType,
      startMonth: opts.startMonth,
      endMonth: opts.endMonth,
      preferredWeekday: opts.calendarType === "european" ? "saturday" : "sunday",
      weekdaySpread: 2,
      maxMatchesPerWeek: 12,
      phases: [
        {
          type: "regular_season",
          name: "Fase Regular",
          order: 1,
          format: "round_robin",
          matchesPerTeam: Math.max(2, (opts.teamIds.length - 1) * (opts.legs ?? 2)),
          teamsQualify: opts.teamIds.length,
          pointsCarryOver: false,
          tieBreakers: [...TIE_BREAKERS],
        },
      ],
    },
    pyramidId: opts.pyramidId,
    ...(opts.countryId ? { countryId: opts.countryId } : {}),
    ...(opts.regionId ? { regionId: opts.regionId } : {}),
    ...(opts.territoryId ? { territoryId: opts.territoryId } : {}),
  };
}

export function cupCompetition(opts: {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  teamIds: string[];
  calendarType: CalendarType;
  startMonth: number;
  endMonth: number;
  pyramidId: string;
  countryId?: string;
  regionId?: string;
  territoryId?: string;
  legs?: 1 | 2;
  cupDraw?: DataPackCompetition["cupDraw"];
}): DataPackCompetition {
  const twoLegged = (opts.legs ?? 2) === 2;
  return {
    id: opts.id,
    name: opts.name,
    ...(opts.shortName ? { shortName: opts.shortName } : {}),
    ...(opts.code ? { code: opts.code } : {}),
    format: "pure_knockout",
    legs: opts.legs ?? 2,
    teamIds: opts.teamIds,
    tieBreakers: [...TIE_BREAKERS],
    isCup: true,
    calendar: {
      type: opts.calendarType,
      startMonth: opts.startMonth,
      endMonth: opts.endMonth,
      preferredWeekday: "wednesday",
      weekdaySpread: 2,
      maxMatchesPerWeek: 24,
      phases: [
        {
          type: "knockout",
          name: "Mata-mata",
          order: 1,
          format: "knockout",
          knockoutRounds: knockoutRoundsFor(opts.teamIds.length, twoLegged),
          teamsQualify: 1,
          pointsCarryOver: false,
          tieBreakers: [...TIE_BREAKERS],
        },
      ],
    },
    pyramidId: opts.pyramidId,
    ...(opts.countryId ? { countryId: opts.countryId } : {}),
    ...(opts.regionId ? { regionId: opts.regionId } : {}),
    ...(opts.territoryId ? { territoryId: opts.territoryId } : {}),
    cupDraw: {
      shuffle: true,
      avoidSameRegionUntilTeams: 32,
      avoidSameDivisionUntilTeams: 32,
      oppositeDivisions: true,
      penaltiesOnDraw: true,
      drawDelayDays: 3,
      ...opts.cupDraw,
    },
  };
}

export function superCupCompetition(opts: {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  teamIds: string[];
  calendarType: CalendarType;
  pyramidId: string;
  countryId?: string;
  territoryId?: string;
  startMonth?: number;
  startDay?: number;
}): DataPackCompetition {
  const startMonth = opts.startMonth ?? 1;
  const startDay = opts.startDay ?? 15;
  return {
    id: opts.id,
    name: opts.name,
    ...(opts.shortName ? { shortName: opts.shortName } : {}),
    ...(opts.code ? { code: opts.code } : {}),
    format: "super_cup",
    legs: 1,
    teamIds: opts.teamIds,
    tieBreakers: [...TIE_BREAKERS],
    isCup: true,
    calendar: {
      type: opts.calendarType,
      startMonth,
      endMonth: startMonth,
      startDate: `${String(startMonth).padStart(2, "0")}-${String(startDay).padStart(2, "0")}`,
      startWeekday: "sunday",
      preferredWeekday: "sunday",
      weekdaySpread: 0,
      maxMatchesPerWeek: 1,
      phases: [
        {
          type: "knockout",
          name: "Final",
          order: 1,
          format: "knockout",
          knockoutRounds: [{ round: "final", teams: 2, twoLegged: false }],
          teamsQualify: 1,
          pointsCarryOver: false,
          tieBreakers: [...TIE_BREAKERS],
        },
      ],
    },
    pyramidId: opts.pyramidId,
    ...(opts.countryId ? { countryId: opts.countryId } : {}),
    ...(opts.territoryId ? { territoryId: opts.territoryId } : {}),
    cupDraw: {
      shuffle: false,
      avoidSameRegionUntilTeams: 0,
      avoidSameDivisionUntilTeams: 0,
      oppositeDivisions: false,
      penaltiesOnDraw: true,
      drawDelayDays: 0,
    },
  };
}

export function hashSeed(...parts: Array<string | number>): number {
  let h = 2166136261;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return h >>> 0;
}
