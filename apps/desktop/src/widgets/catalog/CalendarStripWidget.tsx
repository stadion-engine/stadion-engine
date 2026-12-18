// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf, isFixtureOfCompetition } from "@stadion-engine/football";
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
    allowCups: true,
    clubId: season.managedClubId ?? ctx.focusedClub?.id ?? null,
  });

  const competitionKindById = useMemo(
    () => Object.fromEntries(season.competitions.map((c) => [c.id, c.kind])),
    [season.competitions],
  );

  const fixtures = useMemo(() => {
    if (resolved.cupsOnly) {
      return season.fixtures.filter(
        (f) => competitionKindById[baseCompetitionIdOf(f.competitionId)] === "knockout",
      );
    }
    if (resolved.all || !resolved.competition) return season.fixtures;
    const compId = resolved.competition.id;
    return season.fixtures.filter((f) => isFixtureOfCompetition(f.competitionId, compId));
  }, [competitionKindById, resolved.all, resolved.competition, resolved.cupsOnly, season.fixtures]);

  const scopeName = resolved.cupsOnly
    ? t("desktop.widgets.options.allCups")
    : resolved.competition?.name;

  return (
    <div className="cw-calendar">
      {!resolved.all && scopeName ? (
        <div className="cw-meta-row">
          <span className="cw-meta-label">{scopeName}</span>
          {resolved.fallback ? (
            <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
          ) : null}
        </div>
      ) : null}
      <CalendarStrip
        fixtures={fixtures}
        matchDays={season.fixtureDays?.map((day) => ({
          iso: day.date,
          count: day.count,
          competitions: day.competitionNames,
        }))}
        currentDate={season.currentDate}
        maxDays={config.maxDays}
        showAllDays={config.maxDays === 0}
        showCompetitions={config.showCompetitions}
      />
    </div>
  );
}
