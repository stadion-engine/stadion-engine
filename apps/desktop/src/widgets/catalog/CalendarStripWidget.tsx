// SPDX-License-Identifier: AGPL-3.0-or-later
import { isFixtureOfCompetition } from "@stadion-engine/football";
import { useMemo } from "react";
import type { CalendarStripWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { CalendarStrip } from "../CalendarStrip";
import { resolveCompetitionTarget, type WidgetRenderContext } from "../registry";

interface CalendarStripWidgetBodyProps {
  config: CalendarStripWidgetConfig;
  ctx: WidgetRenderContext;
}

export function CalendarStripWidgetBody({ config, ctx }: CalendarStripWidgetBodyProps) {
  const { t } = useLocale();
  const { season } = ctx;

  const resolved = resolveCompetitionTarget(config.competitionId, season, ctx.activeCompetitionId, {
    allowAll: true,
  });

  const fixtures = useMemo(() => {
    if (resolved.all || !resolved.competition) return season.fixtures;
    const compId = resolved.competition.id;
    return season.fixtures.filter((f) => isFixtureOfCompetition(f.competitionId, compId));
  }, [resolved.all, resolved.competition, season.fixtures]);

  return (
    <div className="cw-calendar">
      {!resolved.all && resolved.competition ? (
        <div className="cw-meta-row">
          <span className="cw-meta-label">{resolved.competition.name}</span>
          {resolved.fallback ? (
            <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
          ) : null}
        </div>
      ) : null}
      <CalendarStrip
        fixtures={fixtures}
        currentDate={season.currentDate}
        maxDays={config.maxDays}
        showAllDays={config.maxDays === 0}
        showCompetitions={config.showCompetitions}
      />
    </div>
  );
}
