// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BuiltinGameScreenId, LeagueSubId } from "../state/types";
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
  /** League sub-tab; honours load only on the competition history tab. */
  leagueSub?: LeagueSubId | null;
}

export interface SliceNeeds {
  standings: boolean;
  fixtures: boolean;
  club: boolean;
  market: boolean;
  opponent: boolean;
  honours: boolean;
}

/** Which slices the open screen actually renders. */
export function sliceNeeds(query: SeasonSliceQuery): SliceNeeds {
  switch (query.screen) {
    case "league":
      return {
        standings: true,
        fixtures: true,
        club: false,
        market: false,
        opponent: false,
        honours: true,
      };
    case "club":
      return {
        standings: false,
        fixtures: false,
        club: true,
        market: false,
        opponent: false,
        honours: false,
      };
    case "market":
      return {
        standings: false,
        fixtures: false,
        club: false,
        market: true,
        opponent: false,
        honours: false,
      };
    case "match":
      return {
        standings: false,
        fixtures: true,
        club: true,
        market: false,
        opponent: true,
        honours: false,
      };
    case "inbox":
      return {
        standings: true,
        fixtures: true,
        club: false,
        market: false,
        opponent: false,
        honours: false,
      };
    case "custom":
      return {
        standings: true,
        fixtures: true,
        club: true,
        market: false,
        opponent: false,
        honours: false,
      };
    default:
      return {
        standings: false,
        fixtures: false,
        club: false,
        market: false,
        opponent: false,
        honours: false,
      };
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

export function applyFixtures(
  season: SeasonView,
  fixtures: FixtureView[],
  date: string,
): SeasonView {
  return { ...season, fixtures, fixturesDate: date };
}

export interface SliceLoadedState {
  epoch: number;
  competitionId: string | null;
  fixturesDate: string | null;
  clubKey: string | null;
  marketClubId: string | null;
  honoursLoaded: boolean;
}

export function sliceClubKey(query: SeasonSliceQuery): string | null {
  return query.screen === "match" || query.screen === "custom"
    ? (query.managedClubId ?? query.clubId)
    : query.clubId;
}

/** Custom dashboards keep a season-wide fixture list instead of one match day. */
export function customFixturesKey(query: SeasonSliceQuery): string {
  return `custom:${query.managedClubId ?? query.clubId ?? "all"}`;
}

/** The league matches carousel needs every fixture of the season. */
export const LEAGUE_FIXTURES_KEY = "league:all";

export function usesAllFixtures(query: SeasonSliceQuery): boolean {
  return query.screen === "custom" || query.screen === "league";
}

export function allFixturesKey(query: SeasonSliceQuery): string {
  return query.screen === "league" ? LEAGUE_FIXTURES_KEY : customFixturesKey(query);
}

/** Skip slices that are already on the shell when only the browsed date changed. */
export function sliceRefetchNeeds(
  query: SeasonSliceQuery,
  loaded: SliceLoadedState,
  epoch: number,
): SliceNeeds {
  const needs = sliceNeeds(query);
  const sameEpoch = loaded.epoch === epoch;
  return {
    standings:
      needs.standings &&
      Boolean(query.competitionId) &&
      (!sameEpoch || loaded.competitionId !== query.competitionId),
    fixtures:
      needs.fixtures &&
      Boolean(query.date) &&
      (!sameEpoch ||
        loaded.fixturesDate !== (usesAllFixtures(query) ? allFixturesKey(query) : query.date)),
    club:
      needs.club &&
      Boolean(sliceClubKey(query)) &&
      (!sameEpoch || loaded.clubKey !== sliceClubKey(query)),
    market:
      needs.market &&
      Boolean(query.managedClubId ?? query.clubId) &&
      (!sameEpoch || loaded.marketClubId !== (query.managedClubId ?? query.clubId)),
    opponent: needs.opponent,
    honours: needs.honours && (!sameEpoch || !loaded.honoursLoaded),
  };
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
