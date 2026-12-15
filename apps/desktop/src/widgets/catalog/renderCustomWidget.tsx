// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import {
  ALL_COMPETITIONS_ID,
  AUTO_TARGET_ID,
  type AnyWidgetInstance,
} from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { Widget } from "../Widget";
import {
  getWidgetCatalogEntry,
  resolveCompetitionTarget,
  type WidgetRenderContext,
} from "../registry";
import { CalendarStripWidgetBody } from "./CalendarStripWidget";
import { ClubFinancesWidgetBody } from "./ClubFinancesWidget";
import { ClubSummaryWidgetBody } from "./ClubSummaryWidget";
import { FixturesResultsWidgetBody } from "./FixturesResultsWidget";
import { getCompetitionGroupEntries, GroupSelector } from "./GroupSelector";
import { InboxFeedWidgetBody } from "./InboxFeedWidget";
import { LeagueStandingsWidgetBody } from "./LeagueStandingsWidget";
import { MarketActivityWidgetBody } from "./MarketActivityWidget";
import { SquadOverviewWidgetBody } from "./SquadOverviewWidget";

interface CustomWidgetCardProps {
  instance: AnyWidgetInstance;
  ctx: WidgetRenderContext;
  actions?: ReactNode;
  className?: string;
  /** Optional live height preview while dragging the resize handle. */
  heightOverride?: number;
  onPatchConfig?: (patch: Record<string, unknown>) => void;
}

export function CustomWidgetCard({
  instance,
  ctx,
  actions,
  className,
  heightOverride,
  onPatchConfig,
}: CustomWidgetCardProps) {
  const { t } = useLocale();
  const entry = getWidgetCatalogEntry(instance.type);
  const title = instance.title?.trim() || t(entry.titleKey);
  const effectiveHeight = heightOverride ?? instance.height;

  let body: ReactNode;
  let headerActions: ReactNode = actions;

  switch (instance.type) {
    case "league-standings": {
      const resolved = resolveCompetitionTarget(
        instance.config.competitionId,
        ctx.season,
        ctx.activeCompetitionId,
        {
          preferRoundRobin: true,
          clubId: ctx.season.managedClubId ?? ctx.focusedClub?.id ?? null,
        },
      );
      const groupEntries = getCompetitionGroupEntries(ctx.season, resolved.competition?.id);
      const effectiveFilter =
        instance.config.groupFilter ??
        (instance.config.showAllGroups ? ALL_COMPETITIONS_ID : AUTO_TARGET_ID);
      const isPinned =
        Boolean(effectiveFilter) &&
        effectiveFilter !== AUTO_TARGET_ID &&
        effectiveFilter !== ALL_COMPETITIONS_ID &&
        groupEntries.some((g) => g.number === effectiveFilter);
      if (!isPinned && groupEntries.length > 1 && resolved.competition) {
        const defaultGroup = effectiveFilter === ALL_COMPETITIONS_ID ? "all" : "1";
        const currentValue = instance.config.selectedGroup ?? defaultGroup;
        headerActions = (
          <GroupSelector
            id={`cw-standings-group-${instance.id}`}
            groups={groupEntries}
            value={currentValue}
            onChange={(next) => onPatchConfig?.({ selectedGroup: next })}
          />
        );
      }
      body = <LeagueStandingsWidgetBody config={instance.config} ctx={ctx} />;
      break;
    }
    case "fixtures-results": {
      const resolved = resolveCompetitionTarget(
        instance.config.competitionId,
        ctx.season,
        ctx.activeCompetitionId,
        {
          allowAll: true,
          allowCups: true,
          clubId: ctx.season.managedClubId ?? ctx.focusedClub?.id ?? null,
        },
      );
      const groupEntries =
        resolved.all || resolved.cupsOnly
          ? []
          : getCompetitionGroupEntries(ctx.season, resolved.competition?.id);
      const effectiveFilter = instance.config.groupFilter ?? AUTO_TARGET_ID;
      const isPinned =
        Boolean(effectiveFilter) &&
        effectiveFilter !== AUTO_TARGET_ID &&
        effectiveFilter !== ALL_COMPETITIONS_ID &&
        groupEntries.some((g) => g.number === effectiveFilter);
      if (!isPinned && groupEntries.length > 1) {
        const currentValue = instance.config.selectedGroup ?? "all";
        headerActions = (
          <GroupSelector
            id={`cw-fixtures-group-${instance.id}`}
            groups={groupEntries}
            value={currentValue}
            onChange={(next) => onPatchConfig?.({ selectedGroup: next })}
          />
        );
      }
      body = <FixturesResultsWidgetBody config={instance.config} ctx={ctx} />;
      break;
    }
    case "calendar-strip":
      body = <CalendarStripWidgetBody config={instance.config} ctx={ctx} />;
      break;
    case "club-summary":
      body = <ClubSummaryWidgetBody config={instance.config} ctx={ctx} />;
      break;
    case "club-finances":
      body = <ClubFinancesWidgetBody config={instance.config} ctx={ctx} />;
      break;
    case "squad-overview":
      body = <SquadOverviewWidgetBody config={instance.config} ctx={ctx} />;
      break;
    case "inbox-feed":
      body = <InboxFeedWidgetBody config={instance.config} ctx={ctx} />;
      break;
    case "market-activity":
      body = <MarketActivityWidgetBody config={instance.config} ctx={ctx} />;
      break;
  }

  const classes = [className, effectiveHeight !== undefined ? "widget--fixed-height" : undefined]
    .filter(Boolean)
    .join(" ");

  return (
    <Widget
      id={instance.id}
      title={title}
      actions={headerActions}
      className={classes || undefined}
      style={effectiveHeight !== undefined ? { height: `${effectiveHeight}px` } : undefined}
    >
      {body}
    </Widget>
  );
}
