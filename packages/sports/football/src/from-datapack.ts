// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackCompetition,
  DataPackCountry,
  DataPackTerritory,
  DataPackTeamRow,
  DataPackAthleteRow,
} from "@stadion-engine/data";
import {
  athleteId,
  competitionId,
  participantId,
  type Athlete,
  type Competition,
  type CompetitionPhaseConfig,
  type CompetitionPhaseType,
  type CalendarConfig,
  type CalendarType,
  type Country,
  type PhaseMatchFormat,
  type GroupDefinition,
  type GroupStageConfig,
  type KnockoutRoundConfig,
  type CrestAsset,
  type Participant,
  type Territory,
  type TieBreakCriterion,
} from "@stadion-engine/kernel";
import { createDefaultFootballAttributes, type FootballAttributes } from "./attributes.js";
import type { FootballUniverse } from "./generate.js";

function attributesFromRow(row: Record<string, number>): FootballAttributes {
  const defaults = createDefaultFootballAttributes(10);
  return {
    finishing: row.finishing ?? defaults.finishing,
    shooting: row.shooting ?? defaults.shooting,
    passing: row.passing ?? defaults.passing,
    tackling: row.tackling ?? defaults.tackling,
    positioning: row.positioning ?? defaults.positioning,
    pace: row.pace ?? defaults.pace,
    stamina: row.stamina ?? defaults.stamina,
  };
}

const ALLOWED_TIE_BREAKERS = new Set<TieBreakCriterion>([
  "points",
  "scoreDifference",
  "scoreFor",
  "headToHead",
  "participantName",
]);

function parseGroupStageConfig(raw: unknown): GroupStageConfig | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const groupCount = Number(obj.groupCount ?? 0);
  const teamsPerGroup = Number(obj.teamsPerGroup ?? 0);
  const advancePerGroup = Number(obj.advancePerGroup ?? 0);
  const bestRunnersUp = Number(obj.bestRunnersUp ?? 0);
  const format = (obj.format === "single_round_robin" ? "single_round_robin" : "round_robin") as
    "round_robin" | "single_round_robin";

  let points: GroupStageConfig["points"] | undefined;
  if (obj.points && typeof obj.points === "object" && obj.points !== null) {
    const p = obj.points as Record<string, unknown>;
    const win = Number(p.win ?? 3);
    const draw = Number(p.draw ?? 1);
    const loss = Number(p.loss ?? 0);
    // Only include points if we have valid values
    if (Number.isFinite(p.win) && Number.isFinite(p.draw) && Number.isFinite(p.loss)) {
      points = { win, draw, loss };
    }
  }

  let groups: GroupDefinition[] | undefined;
  if (Array.isArray(obj.groups)) {
    const parsed: GroupDefinition[] = [];
    for (const rawGroup of obj.groups) {
      if (Array.isArray(rawGroup)) {
        const teamIds = rawGroup.filter((id): id is string => typeof id === "string");
        if (teamIds.length > 0) parsed.push({ teamIds });
      } else if (rawGroup && typeof rawGroup === "object") {
        const gObj = rawGroup as Record<string, unknown>;
        const teamIds = Array.isArray(gObj.teamIds)
          ? gObj.teamIds.filter((id): id is string => typeof id === "string")
          : [];
        if (teamIds.length > 0) {
          const name =
            typeof gObj.name === "string" && gObj.name.trim() ? gObj.name.trim() : undefined;
          parsed.push({ ...(name !== undefined ? { name } : {}), teamIds });
        }
      }
    }
    if (parsed.length > 0) groups = parsed;
  }

  const result: GroupStageConfig = {
    groupCount,
    teamsPerGroup,
    advancePerGroup,
    bestRunnersUp,
    format,
  };

  if (points !== undefined) {
    result.points = points;
  }
  if (groups !== undefined) {
    result.groups = groups;
  }

  return result;
}

function parseKnockoutRounds(raw: unknown): KnockoutRoundConfig[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r, i) => {
    const obj = r as Record<string, unknown>;
    return {
      round: String(obj.round ?? `round_${i + 1}`),
      teams: Number(obj.teams ?? 0),
      twoLegged: Boolean(obj.twoLegged ?? true),
      awayGoals: Boolean(obj.awayGoals ?? false),
      extraTime: Boolean(obj.extraTime ?? true),
    };
  });
}

function parsePhaseConfig(raw: unknown): CompetitionPhaseConfig | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type ?? "") as CompetitionPhaseType;
  const name = String(obj.name ?? "");
  const order = Number(obj.order ?? 0);
  const format = String(obj.format ?? "round_robin") as PhaseMatchFormat;
  const matchesPerTeam = obj.matchesPerTeam !== undefined ? Number(obj.matchesPerTeam) : undefined;
  const groupStage = obj.groupStage ? parseGroupStageConfig(obj.groupStage) : undefined;
  const knockoutRounds = obj.knockoutRounds ? parseKnockoutRounds(obj.knockoutRounds) : undefined;
  const teamsQualify = Number(obj.teamsQualify ?? 0);
  const pointsCarryOver = Boolean(obj.pointsCarryOver ?? false);
  const pointsMultiplier =
    obj.pointsMultiplier !== undefined ? Number(obj.pointsMultiplier) : undefined;
  const participantTeamIds = Array.isArray(obj.participantTeamIds)
    ? obj.participantTeamIds.map(String)
    : undefined;
  const tieBreakers = Array.isArray(obj.tieBreakers)
    ? obj.tieBreakers.map(String)
    : ["points", "scoreDifference", "scoreFor", "headToHead", "participantName"];
  const minTeams = obj.minTeams !== undefined ? Number(obj.minTeams) : undefined;
  if (!type || !name || order <= 0 || !format || teamsQualify <= 0) return undefined;
  const result: CompetitionPhaseConfig = {
    type,
    name,
    order,
    format,
    teamsQualify,
    pointsCarryOver,
    tieBreakers,
  };
  if (matchesPerTeam !== undefined) result.matchesPerTeam = matchesPerTeam;
  if (groupStage !== undefined) result.groupStage = groupStage;
  if (knockoutRounds !== undefined) result.knockoutRounds = knockoutRounds;
  if (pointsCarryOver !== undefined) result.pointsCarryOver = pointsCarryOver;
  if (pointsMultiplier !== undefined) result.pointsMultiplier = pointsMultiplier;
  if (participantTeamIds !== undefined) result.participantTeamIds = participantTeamIds;
  if (minTeams !== undefined) result.minTeams = minTeams;
  return result;
}

function parseCalendarConfig(raw: unknown): CalendarConfig | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const type = String(obj.type ?? "calendar_year") as CalendarType;
  const startMonth = Number(obj.startMonth ?? 1);
  const endMonth = Number(obj.endMonth ?? 12);
  let winterBreak: CalendarConfig["winterBreak"];
  if (obj.winterBreak && typeof obj.winterBreak === "object" && obj.winterBreak !== null) {
    const wb = obj.winterBreak as Record<string, unknown>;
    const startMonth = Number(wb.startMonth ?? 1);
    const endMonth = Number(wb.endMonth ?? 2);
    winterBreak = { startMonth, endMonth };
  }
  const phases = Array.isArray(obj.phases)
    ? (obj.phases.map((p) => parsePhaseConfig(p)).filter(Boolean) as CompetitionPhaseConfig[])
    : [];
  const result: CalendarConfig = { type, startMonth, endMonth, phases };
  if (winterBreak !== undefined) {
    result.winterBreak = winterBreak;
  }
  return result;
}

function countryFromPack(entry: DataPackCountry): Country {
  let flag: CrestAsset | undefined;
  if (entry.flag?.kind === "svg") {
    flag = { kind: "svg", markup: entry.flag.markup };
  } else if (entry.flag?.kind === "image" && entry.flag.src) {
    flag = { kind: "image", src: entry.flag.src };
  }
  return {
    id: entry.id,
    name: entry.name,
    code: entry.code,
    ...(entry.fullName !== undefined ? { fullName: entry.fullName } : {}),
    ...(entry.shortName !== undefined ? { shortName: entry.shortName } : {}),
    ...(entry.region !== undefined ? { region: entry.region } : {}),
    ...(flag !== undefined ? { flag } : {}),
  };
}

function territoryFromPack(entry: DataPackTerritory): Territory {
  let flag: CrestAsset | undefined;
  if (entry.flag?.kind === "svg") {
    flag = { kind: "svg", markup: entry.flag.markup };
  } else if (entry.flag?.kind === "image" && entry.flag.src) {
    flag = { kind: "image", src: entry.flag.src };
  }
  return {
    id: entry.id,
    ...(entry.parentId !== undefined ? { parentId: entry.parentId } : {}),
    kind: entry.kind,
    name: entry.name,
    ...(entry.shortName !== undefined ? { shortName: entry.shortName } : {}),
    ...(entry.fullName !== undefined ? { fullName: entry.fullName } : {}),
    code: entry.code,
    ...(flag !== undefined ? { flag } : {}),
  };
}

function resolvePackCountries(pack: DataPack): {
  countries: Country[];
  countryIdByCompetitionId: Map<string, string>;
} {
  const countries: Country[] = (pack.countries ?? []).map(countryFromPack);
  const byKey = new Map<string, Country>();
  const register = (c: Country) => {
    byKey.set(c.id.toLowerCase(), c);
    byKey.set(c.code.toLowerCase(), c);
    byKey.set(c.name.toLowerCase(), c);
    if (c.shortName) byKey.set(c.shortName.toLowerCase(), c);
    if (c.fullName) byKey.set(c.fullName.toLowerCase(), c);
  };
  for (const c of countries) register(c);

  const ensureInlineCountry = (ref: string): Country => {
    const existing = byKey.get(ref.toLowerCase());
    if (existing) return existing;
    const slug =
      ref
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "country";
    const created: Country = {
      id: slug,
      name: ref,
      code:
        ref
          .replace(/[^a-zA-Z0-9]/g, "")
          .slice(0, 3)
          .toUpperCase() || "CTY",
    };
    countries.push(created);
    register(created);
    return created;
  };

  const singlePackCountry = countries.length === 1 ? countries[0] : undefined;
  const manifestRef = pack.manifest.countryId?.trim() || pack.manifest.country?.trim();
  const manifestCountry = manifestRef ? ensureInlineCountry(manifestRef) : undefined;

  const countryIdByCompetitionId = new Map<string, string>();
  for (const comp of pack.competitions) {
    const compRef = comp.countryId?.trim() || comp.country?.trim();
    const resolved = compRef
      ? ensureInlineCountry(compRef)
      : (manifestCountry ?? singlePackCountry);
    if (resolved) {
      countryIdByCompetitionId.set(comp.id, resolved.id);
    }
  }

  return { countries, countryIdByCompetitionId };
}

function competitionFromPack(
  source: DataPackCompetition,
  defaultPyramidId: string,
  resolvedCountryId?: string,
): Competition {
  const tieBreakers = source.tieBreakers.filter((value): value is TieBreakCriterion =>
    ALLOWED_TIE_BREAKERS.has(value as TieBreakCriterion),
  );

  // Handle both legacy V1 formats and new V2 formats
  // Use a wider type for fmt to allow comparison with all format strings
  const fmt: string = source.format;
  let format: Competition["format"];

  // Check for V2 formats first (more specific)
  if (fmt === "group_knockout" || fmt === "league_cup_hybrid") {
    format = { kind: "roundRobin", legs: source.legs }; // Group stage then knockout
  } else if (fmt === "league_with_playoffs" || fmt === "state_championship") {
    format = { kind: "roundRobin", legs: source.legs };
  } else if (fmt === "league_split" || fmt === "apertura_clausura") {
    format = { kind: "roundRobin", legs: source.legs };
  } else if (fmt === "league_round_robin" || fmt === "roundRobin") {
    format = { kind: "roundRobin", legs: source.legs };
  } else if (fmt === "pure_knockout" || fmt === "knockout") {
    format = { kind: "knockout", legs: source.legs };
  } else if (fmt === "super_cup") {
    format = { kind: "knockout", legs: source.legs };
  } else {
    // Default fallback for unknown formats
    format = { kind: "roundRobin", legs: source.legs };
  }

  const calendar = source.calendar ? parseCalendarConfig(source.calendar) : undefined;
  const effectivePyramidId = source.pyramidId ?? defaultPyramidId;

  return {
    id: competitionId(source.id),
    name: source.name,
    ...(source.shortName !== undefined ? { shortName: source.shortName } : {}),
    ...(source.code !== undefined ? { code: source.code } : {}),
    format,
    participantIds: source.teamIds.map((id) => participantId(id)),
    tieBreakers:
      tieBreakers.length > 0
        ? tieBreakers
        : ["points", "scoreDifference", "scoreFor", "headToHead", "participantName"],
    ...(source.tier === undefined ? {} : { tier: source.tier }),
    ...(source.promotionSlots === undefined ? {} : { promotionSlots: source.promotionSlots }),
    ...(source.relegationSlots === undefined ? {} : { relegationSlots: source.relegationSlots }),
    ...(source.logo === undefined ? {} : { logo: source.logo as CrestAsset }),
    ...(resolvedCountryId === undefined ? {} : { countryId: resolvedCountryId }),
    ...(source.regionId === undefined ? {} : { regionId: source.regionId }),
    ...(source.territoryId === undefined ? {} : { territoryId: source.territoryId }),
    pyramidId: effectivePyramidId,
    ...(calendar ? { calendar } : {}),
  };
}

/** Converts a validated football Data Pack into a playable universe (all competitions). */
export function footballUniverseFromDataPack(
  pack: DataPack,
  options?: { seasonYear?: number; competitionId?: string },
): FootballUniverse {
  if (pack.manifest.sport !== "football") {
    throw new Error(`Expected football pack, got "${pack.manifest.sport}"`);
  }

  const seasonYear = options?.seasonYear ?? 2026;
  if (pack.competitions.length === 0) {
    throw new Error("Data Pack has no competitions");
  }

  const athletes: Record<string, Athlete<FootballAttributes>> = {};
  const participants: Participant[] = pack.teams.map((team: DataPackTeamRow) => {
    const squadIds = pack.athletes
      .filter((athlete: DataPackAthleteRow) => athlete.teamId === team.id)
      .map((athlete: DataPackAthleteRow) => athleteId(athlete.id));

    return {
      id: participantId(team.id),
      name: team.name,
      ...(team.shortName !== undefined ? { shortName: team.shortName } : {}),
      ...(team.code !== undefined ? { code: team.code } : {}),
      reputation: team.reputation,
      squad: squadIds,
      defaultStrategyId: team.strategyId,
      ...(team.territoryId !== undefined ? { territoryId: team.territoryId } : {}),
      ...(team.canonicalId !== undefined ? { canonicalId: team.canonicalId } : {}),
      finances: {
        balance: team.balance,
        transferBudget: team.transferBudget,
        wageBudget: team.wageBudget,
      },
    };
  });

  for (const row of pack.athletes) {
    athletes[row.id] = {
      id: athleteId(row.id),
      name: row.name,
      birthDate: row.birthDate,
      positions: row.positions,
      attributes: attributesFromRow(row.attributes),
      currentAbility: row.currentAbility,
      potentialAbility: row.potentialAbility,
      contract: {
        participantId: participantId(row.teamId),
        wage: row.wage,
        expiresOn: row.contractExpires,
      },
      form: 1,
      fatigue: 0,
      injuryDaysRemaining: 0,
      consistency: 50,
      bigGame: 50,
    };
  }

  const { countries, countryIdByCompetitionId } = resolvePackCountries(pack);
  const territories = (pack.territories ?? []).map(territoryFromPack);
  const defaultPyramidId = `${pack.manifest.type}:${pack.manifest.scope.code}`;
  let competitions = pack.competitions.map((comp) =>
    competitionFromPack(comp, defaultPyramidId, countryIdByCompetitionId.get(comp.id)),
  );
  // Optional filter: keep only the named competition (legacy single-league import).
  if (options?.competitionId) {
    const selected = competitions.find((competition) => competition.id === options.competitionId);
    if (!selected) {
      throw new Error(`Data Pack has no competition "${options.competitionId}"`);
    }
    competitions = [selected];
  }

  return {
    seasonYear,
    participants,
    athletes,
    competitions,
    ...(countries.length > 0 ? { countries } : {}),
    ...(territories.length > 0 ? { territories } : {}),
  };
}
