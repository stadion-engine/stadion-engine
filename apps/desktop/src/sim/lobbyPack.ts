// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  CompetitionFormat,
  DataPack,
  DataPackCompetition,
  DataPackTeamRow,
} from "@stadion-engine/data";
import { buildAtlasPack } from "@stadion-engine/default-world";

export interface NationClubPreview {
  id: string;
  name: string;
  nationCode: string;
  nationName: string;
  reputation: number;
  crestSrc?: string;
}

export interface NationCompetitionPreview {
  id: string;
  name: string;
  format: string;
  tier: number;
  teamIds: string[];
  nationCode: string;
}

export interface NationLobbyCatalog {
  clubs: readonly NationClubPreview[];
  competitions: readonly NationCompetitionPreview[];
}

const COMPETITION_FORMATS = new Set<CompetitionFormat>([
  "league_round_robin",
  "league_split",
  "apertura_clausura",
  "league_with_playoffs",
  "group_knockout",
  "pure_knockout",
  "league_cup_hybrid",
  "state_championship",
  "super_cup",
]);

const CUP_FORMATS = new Set<CompetitionFormat>(["pure_knockout", "super_cup"]);

function competitionFormat(value: string): CompetitionFormat {
  return COMPETITION_FORMATS.has(value as CompetitionFormat)
    ? (value as CompetitionFormat)
    : "league_round_robin";
}

function catalogCompetition(comp: NationCompetitionPreview): DataPackCompetition {
  const format = competitionFormat(comp.format);
  const legs = comp.format === "pure_knockout" ? 1 : 2;
  return {
    id: comp.id,
    name: comp.name,
    format,
    legs,
    teamIds: [...comp.teamIds],
    tieBreakers: ["points", "scoreDifference", "scoreFor", "headToHead", "participantName"],
    tier: comp.tier,
    isCup: CUP_FORMATS.has(format),
    countryId: comp.nationCode,
    territoryId: comp.nationCode,
    pyramidId: `country:${comp.nationCode}`,
  };
}

/**
 * Lobby pack for the club picker.
 * Club and division names come from the nation catalog. Continents, countries
 * and flags come from the same atlas the world builder already uses.
 * Athletes stay out of this pack.
 */
export function lobbyPackFromClubs(
  catalog: NationLobbyCatalog,
  userPacks: readonly DataPack[],
): DataPack {
  const selected = new Set<string>();
  for (const club of catalog.clubs) selected.add(club.nationCode.toUpperCase());
  for (const pack of userPacks) {
    for (const team of pack.teams) {
      const nation = team.countryId?.trim();
      if (nation) selected.add(nation.toUpperCase());
    }
    for (const country of pack.countries ?? []) {
      selected.add((country.code ?? country.id).toUpperCase());
    }
  }

  const atlas = buildAtlasPack();
  const countryCodes = new Set(
    (atlas.countries ?? [])
      .filter((country) => selected.has((country.code ?? country.id).toUpperCase()))
      .map((country) => (country.code ?? country.id).toUpperCase()),
  );
  const continentIds = new Set(
    (atlas.territories ?? [])
      .filter(
        (territory) =>
          territory.kind === "country" &&
          countryCodes.has((territory.code ?? territory.id).toUpperCase()),
      )
      .map((territory) => territory.parentId)
      .filter((id): id is string => Boolean(id)),
  );

  const territories = (atlas.territories ?? []).filter((territory) => {
    if (territory.id === "WORLD" || territory.kind === "world") return true;
    if (territory.kind === "continent") return continentIds.has(territory.id);
    if (territory.kind === "country") {
      return countryCodes.has((territory.code ?? territory.id).toUpperCase());
    }
    return false;
  });
  const countries = (atlas.countries ?? []).filter((country) =>
    countryCodes.has((country.code ?? country.id).toUpperCase()),
  );

  const teams = new Map<string, DataPackTeamRow>(
    catalog.clubs.map((club) => [
      club.id,
      {
        id: club.id,
        name: club.name,
        reputation: club.reputation,
        balance: club.reputation * 1200,
        transferBudget: Math.round(club.reputation * 180),
        wageBudget: Math.round(club.reputation * 90),
        strategyId: "balanced",
        countryId: club.nationCode,
      },
    ]),
  );
  const competitions = new Map(
    catalog.competitions.map((comp) => [comp.id, catalogCompetition(comp)]),
  );
  const regions = new Map<string, NonNullable<DataPack["regions"]>[number]>();
  const graphics = [...(atlas.graphics ?? [])];
  for (const club of catalog.clubs) {
    if (club.crestSrc) {
      graphics.push({
        teamId: club.id,
        crest: { kind: "image", src: club.crestSrc },
      });
    }
  }

  for (const pack of userPacks) {
    for (const team of pack.teams) teams.set(team.id, team);
    for (const comp of pack.competitions) competitions.set(comp.id, comp);
    for (const country of pack.countries ?? []) {
      const key = (country.code ?? country.id).toUpperCase();
      const index = countries.findIndex(
        (existing) => (existing.code ?? existing.id).toUpperCase() === key,
      );
      if (index >= 0) countries[index] = { ...countries[index], ...country };
      else countries.push(country);
    }
    for (const territory of pack.territories ?? []) {
      if (!territories.some((existing) => existing.id === territory.id))
        territories.push(territory);
    }
    for (const region of pack.regions ?? []) regions.set(region.id, region);
    for (const entry of pack.graphics ?? []) graphics.push(entry);
  }

  return {
    manifest: {
      schemaVersion: 2,
      id: "resolved-world",
      name: "Mundo",
      shortName: "Mundo",
      type: "world",
      scope: { code: "WORLD", territoryId: "WORLD" },
      sport: "football",
      license: "CC-BY-SA-4.0",
      author: "Stadion Engine",
      playable: true,
      standalone: false,
      files: {},
    },
    teams: [...teams.values()],
    athletes: [],
    competitions: [...competitions.values()],
    countries,
    territories,
    regions: [...regions.values()],
    graphics,
  };
}
