// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from "react";
import type { AnyWidgetInstance } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { Widget } from "../Widget";
import { getWidgetCatalogEntry, type WidgetRenderContext } from "../registry";
import { CalendarStripWidgetBody } from "./CalendarStripWidget";
import { ClubFinancesWidgetBody } from "./ClubFinancesWidget";
import { ClubSummaryWidgetBody } from "./ClubSummaryWidget";
import { FixturesResultsWidgetBody } from "./FixturesResultsWidget";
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
}

export function CustomWidgetCard({
  instance,
  ctx,
  actions,
  className,
  heightOverride,
}: CustomWidgetCardProps) {
  const { t } = useLocale();
  const entry = getWidgetCatalogEntry(instance.type);
  const title = instance.title?.trim() || t(entry.titleKey);
  const effectiveHeight = heightOverride ?? instance.height;

  let body: ReactNode;
  switch (instance.type) {
    case "league-standings":
      body = <LeagueStandingsWidgetBody config={instance.config} ctx={ctx} />;
      break;
    case "fixtures-results":
      body = <FixturesResultsWidgetBody config={instance.config} ctx={ctx} />;
      break;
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
      actions={actions}
      className={classes || undefined}
      style={effectiveHeight !== undefined ? { height: `${effectiveHeight}px` } : undefined}
    >
      {body}
    </Widget>
  );
}
