// SPDX-License-Identifier: AGPL-3.0-or-later

/** Column span inside the 12-column custom screen grid. */
export type WidgetSpan = 4 | 6 | 8 | 12;

export const WIDGET_SPANS: readonly WidgetSpan[] = [4, 6, 8, 12] as const;

export type WidgetTypeId =
  | "league-standings"
  | "fixtures-results"
  | "calendar-strip"
  | "club-summary"
  | "club-finances"
  | "squad-overview"
  | "inbox-feed"
  | "market-activity";

export type WidgetCategoryId = "competitions" | "matches" | "club" | "news";

/** Special dynamic target ids resolved against the currently loaded save. */
export const AUTO_TARGET_ID = "auto" as const;
export const ALL_COMPETITIONS_ID = "all" as const;
export const MANAGED_CLUB_TARGET_ID = "managed" as const;

export interface LeagueStandingsWidgetConfig {
  /** Competition id or `"auto"` for the active/primary league. */
  competitionId: string;
  /** Compact table omits extra stat columns. */
  compact: boolean;
}

export interface FixturesResultsWidgetConfig {
  /** Competition id, `"all"`, or `"auto"`. */
  competitionId: string;
  /** Which fixtures to display. */
  mode: "upcoming" | "results" | "club";
  /** Maximum fixtures rendered. */
  limit: number;
}

export interface CalendarStripWidgetConfig {
  /** Competition id or `"all"` for the entire season. */
  competitionId: string;
  /** Maximum visible matchdays (`0` = all). */
  maxDays: number;
  /** Show competition names beneath each day chip. */
  showCompetitions: boolean;
}

export interface ClubSummaryWidgetConfig {
  /** Club id, `"auto"` (focused club), or `"managed"`. */
  clubId: string;
}

export interface ClubFinancesWidgetConfig {
  /** Club id, `"auto"` (focused club), or `"managed"`. */
  clubId: string;
}

export interface SquadOverviewWidgetConfig {
  /** Club id, `"auto"` (focused club), or `"managed"`. */
  clubId: string;
  /** Sort order for listed players. */
  sortBy: "overall" | "position";
  /** Maximum players listed. */
  limit: number;
}

export interface InboxFeedWidgetConfig {
  /** Maximum inbox messages listed. */
  limit: number;
}

export interface MarketActivityWidgetConfig {
  /** Maximum market events listed. */
  limit: number;
}

export interface WidgetConfigMap {
  "league-standings": LeagueStandingsWidgetConfig;
  "fixtures-results": FixturesResultsWidgetConfig;
  "calendar-strip": CalendarStripWidgetConfig;
  "club-summary": ClubSummaryWidgetConfig;
  "club-finances": ClubFinancesWidgetConfig;
  "squad-overview": SquadOverviewWidgetConfig;
  "inbox-feed": InboxFeedWidgetConfig;
  "market-activity": MarketActivityWidgetConfig;
}

export interface WidgetInstanceDef<T extends WidgetTypeId = WidgetTypeId> {
  id: string;
  type: T;
  /** Optional user-defined title override. */
  title?: string;
  span: WidgetSpan;
  config: WidgetConfigMap[T];
}

/** Discriminated union of all concrete widget instances. */
export type AnyWidgetInstance = {
  [K in WidgetTypeId]: WidgetInstanceDef<K>;
}[WidgetTypeId];

export interface CustomScreenDef {
  id: string;
  name: string;
  widgets: AnyWidgetInstance[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomScreensDocument {
  version: 1;
  screens: CustomScreenDef[];
}

export type ScreenTemplateId = "blank" | "league-hub" | "club-dashboard";
