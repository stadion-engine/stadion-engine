// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  ALL_COMPETITIONS_ID,
  ALL_CUPS_TARGET_ID,
  AUTO_TARGET_ID,
  CLUB_LEAGUE_TARGET_ID,
  MANAGED_CLUB_TARGET_ID,
  type WidgetCategoryId,
  type WidgetSpan,
  type WidgetTypeId,
} from "../customScreens/types";
import { defaultWidgetSpan } from "../customScreens/storage";
import type { InboxItem } from "../news/deriveInbox";
import type { BuiltinGameScreenId } from "../state/types";
import type { ClubView, CompetitionView, SeasonView } from "../worker/messages";

export interface WidgetCatalogEntry {
  type: WidgetTypeId;
  category: WidgetCategoryId;
  titleKey: string;
  descriptionKey: string;
  defaultSpan: WidgetSpan;
}

export const WIDGET_CATEGORIES: readonly WidgetCategoryId[] = [
  "competitions",
  "matches",
  "club",
  "news",
] as const;

export const WIDGET_CATALOG: readonly WidgetCatalogEntry[] = [
  {
    type: "league-standings",
    category: "competitions",
    titleKey: "desktop.widgets.catalog.leagueStandings.title",
    descriptionKey: "desktop.widgets.catalog.leagueStandings.description",
    defaultSpan: defaultWidgetSpan("league-standings"),
  },
  {
    type: "fixtures-results",
    category: "matches",
    titleKey: "desktop.widgets.catalog.fixturesResults.title",
    descriptionKey: "desktop.widgets.catalog.fixturesResults.description",
    defaultSpan: defaultWidgetSpan("fixtures-results"),
  },
  {
    type: "calendar-strip",
    category: "matches",
    titleKey: "desktop.widgets.catalog.calendarStrip.title",
    descriptionKey: "desktop.widgets.catalog.calendarStrip.description",
    defaultSpan: defaultWidgetSpan("calendar-strip"),
  },
  {
    type: "club-summary",
    category: "club",
    titleKey: "desktop.widgets.catalog.clubSummary.title",
    descriptionKey: "desktop.widgets.catalog.clubSummary.description",
    defaultSpan: defaultWidgetSpan("club-summary"),
  },
  {
    type: "club-finances",
    category: "club",
    titleKey: "desktop.widgets.catalog.clubFinances.title",
    descriptionKey: "desktop.widgets.catalog.clubFinances.description",
    defaultSpan: defaultWidgetSpan("club-finances"),
  },
  {
    type: "squad-overview",
    category: "club",
    titleKey: "desktop.widgets.catalog.squadOverview.title",
    descriptionKey: "desktop.widgets.catalog.squadOverview.description",
    defaultSpan: defaultWidgetSpan("squad-overview"),
  },
  {
    type: "inbox-feed",
    category: "news",
    titleKey: "desktop.widgets.catalog.inboxFeed.title",
    descriptionKey: "desktop.widgets.catalog.inboxFeed.description",
    defaultSpan: defaultWidgetSpan("inbox-feed"),
  },
  {
    type: "market-activity",
    category: "news",
    titleKey: "desktop.widgets.catalog.marketActivity.title",
    descriptionKey: "desktop.widgets.catalog.marketActivity.description",
    defaultSpan: defaultWidgetSpan("market-activity"),
  },
] as const;

export function getWidgetCatalogEntry(type: WidgetTypeId): WidgetCatalogEntry {
  return WIDGET_CATALOG.find((entry) => entry.type === type) ?? WIDGET_CATALOG[0]!;
}

/** Shared context passed to every custom-screen widget renderer. */
export interface WidgetRenderContext {
  season: SeasonView;
  focusedClub: ClubView | null;
  activeCompetitionId: string | null;
  inbox: readonly InboxItem[];
  onOpenClub: (clubId: string) => void;
  onNavigateBuiltin: (screen: BuiltinGameScreenId) => void;
}

function findClubLeague(
  season: SeasonView,
  clubId: string | null | undefined,
): CompetitionView | null {
  if (!clubId) return null;
  const roundRobins = season.competitions.filter((c) => c.kind === "roundRobin");
  const byStandings = roundRobins.find((comp) => {
    const standings = season.standingsByCompetitionId[comp.id] ?? [];
    return standings.some((row) => row.participantId === clubId);
  });
  if (byStandings) return byStandings;
  return roundRobins.find((comp) => comp.participantIds.includes(clubId)) ?? null;
}

/**
 * Resolves a configured competition id (`"auto"`, `"all"`, `"club-league"`, `"cups"`, or a specific id)
 * against the currently loaded save. Returns `fallback: true` when a saved id
 * does not exist in the active save and fell back to the default competition.
 */
export function resolveCompetitionTarget(
  configuredId: string,
  season: SeasonView,
  activeCompetitionId: string | null,
  options?: {
    allowAll?: boolean;
    allowCups?: boolean;
    preferRoundRobin?: boolean;
    clubId?: string | null;
  },
): { competition: CompetitionView | null; all: boolean; cupsOnly: boolean; fallback: boolean } {
  if (options?.allowAll && configuredId === ALL_COMPETITIONS_ID) {
    return { competition: null, all: true, cupsOnly: false, fallback: false };
  }
  if (options?.allowCups && configuredId === ALL_CUPS_TARGET_ID) {
    return { competition: null, all: false, cupsOnly: true, fallback: false };
  }

  const pickDefault = (): CompetitionView | null => {
    if (activeCompetitionId) {
      const active = season.competitions.find((c) => c.id === activeCompetitionId);
      if (active && (!options?.preferRoundRobin || active.kind === "roundRobin")) {
        return active;
      }
    }
    if (options?.preferRoundRobin) {
      const rr = season.competitions.find((c) => c.kind === "roundRobin");
      if (rr) return rr;
    }
    return season.competitions[0] ?? null;
  };

  if (configuredId === CLUB_LEAGUE_TARGET_ID) {
    const clubId = options?.clubId ?? season.managedClubId ?? null;
    const clubLeague = findClubLeague(season, clubId);
    if (clubLeague) {
      return { competition: clubLeague, all: false, cupsOnly: false, fallback: false };
    }
    const rr = season.competitions.find((c) => c.kind === "roundRobin") ?? null;
    return { competition: rr ?? pickDefault(), all: false, cupsOnly: false, fallback: false };
  }

  if (!configuredId || configuredId === AUTO_TARGET_ID) {
    return { competition: pickDefault(), all: false, cupsOnly: false, fallback: false };
  }

  const exact = season.competitions.find((c) => c.id === configuredId);
  if (exact) {
    return { competition: exact, all: false, cupsOnly: false, fallback: false };
  }

  return { competition: pickDefault(), all: false, cupsOnly: false, fallback: true };
}

/**
 * Resolves a configured club id (`"auto"`, `"managed"`, or a specific id)
 * against the currently loaded save.
 */
export function resolveClubTarget(
  configuredId: string,
  season: SeasonView,
  focusedClub: ClubView | null,
): { club: ClubView | null; fallback: boolean } {
  const pickDefault = (): ClubView | null =>
    focusedClub ??
    (season.managedClubId
      ? (season.clubs.find((c) => c.id === season.managedClubId) ?? null)
      : null) ??
    season.clubs[0] ??
    null;

  if (!configuredId || configuredId === AUTO_TARGET_ID) {
    return { club: pickDefault(), fallback: false };
  }

  if (configuredId === MANAGED_CLUB_TARGET_ID) {
    const managed = season.managedClubId
      ? (season.clubs.find((c) => c.id === season.managedClubId) ?? null)
      : null;
    if (managed) return { club: managed, fallback: false };
    return { club: pickDefault(), fallback: false };
  }

  const exact = season.clubs.find((c) => c.id === configuredId);
  if (exact) return { club: exact, fallback: false };

  return { club: pickDefault(), fallback: true };
}
