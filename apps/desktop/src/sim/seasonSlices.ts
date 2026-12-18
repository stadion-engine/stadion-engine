// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BuiltinGameScreenId } from "../state/types";
import type {
  ClubView,
  FixtureView,
  SeasonView,
  SquadPlayerView,
  StandingView,
} from "../worker/messages";

export interface SeasonSliceQuery {
  screen: BuiltinGameScreenId | "custom";
  competitionId: string | null;
  clubId: string | null;
  date: string;
  managedClubId: string | null;
}

export interface SliceNeeds {
  standings: boolean;
  fixtures: boolean;
  club: boolean;
  market: boolean;
  opponent: boolean;
}

/** Which slices the open screen actually renders. */
export function sliceNeeds(query: SeasonSliceQuery): SliceNeeds {
  switch (query.screen) {
    case "league":
      return { standings: true, fixtures: true, club: false, market: false, opponent: false };
    case "club":
      return { standings: false, fixtures: false, club: true, market: false, opponent: false };
    case "market":
      return { standings: false, fixtures: false, club: false, market: true, opponent: false };
    case "match":
      return { standings: false, fixtures: true, club: true, market: false, opponent: true };
    case "inbox":
      return { standings: true, fixtures: true, club: false, market: false, opponent: false };
    case "custom":
      return { standings: true, fixtures: true, club: true, market: false, opponent: false };
    default:
      return { standings: false, fixtures: false, club: false, market: false, opponent: false };
  }
}

export function applyStandings(
  season: SeasonView,
  competitionId: string,
  tables: Record<string, StandingView[]>,
): SeasonView {
  return {
    ...season,
    standings: tables[competitionId] ?? season.standings,
    standingsByCompetitionId: { ...season.standingsByCompetitionId, ...tables },
  };
}

export function applyClub(season: SeasonView, club: ClubView): SeasonView {
  const clubs = season.clubs.some((item) => item.id === club.id)
    ? season.clubs.map((item) =>
        item.id === club.id ? { ...item, ...club, graphics: club.graphics ?? item.graphics } : item,
      )
    : [...season.clubs, club];
  return { ...season, clubs };
}

export function applyFixtures(season: SeasonView, fixtures: FixtureView[]): SeasonView {
  return { ...season, fixtures };
}

export interface MarketBoard {
  clubId: string;
  sell: SquadPlayerView[];
  buy: Array<SquadPlayerView & { clubId: string; clubName: string }>;
}

export function applyMarketBoard(season: SeasonView, board: MarketBoard): SeasonView {
  const byClub = new Map<string, SquadPlayerView[]>();
  for (const player of board.buy) {
    const list = byClub.get(player.clubId) ?? [];
    list.push(player);
    byClub.set(player.clubId, list);
  }
  const clubs = season.clubs.map((club) => {
    if (club.id === board.clubId) return { ...club, squad: board.sell };
    const squad = byClub.get(club.id);
    return squad ? { ...club, squad } : club;
  });
  return { ...season, clubs };
}
