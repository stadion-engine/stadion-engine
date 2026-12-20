// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf, isFixtureOfCompetition } from "@stadion-engine/football";
import { useMemo } from "react";
import type { CalendarStripWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { provisionalKnockoutDates } from "../../fixtures/estimateKnockoutPhaseDates";
import { matchDaysForCompetition } from "../../fixtures/matchDaysForCompetition";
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
        matchDays={matchDaysForCompetition(
          season.fixtureDays,
          resolved.all || resolved.cupsOnly ? null : (resolved.competition?.id ?? null),
        )}
        currentDate={season.currentDate}
        provisionalDates={
          resolved.competition
            ? provisionalKnockoutDates(resolved.competition, season.currentDate)
            : []
        }
        drawDates={(season.drawDays ?? [])
          .filter(
            (draw) =>
              resolved.all ||
              resolved.cupsOnly ||
              !resolved.competition ||
              draw.competitionId === resolved.competition.id ||
              draw.competitionId.startsWith(`${resolved.competition.id}__`),
          )
          .map((draw) => draw.date)}
        maxDays={config.maxDays}
        showAllDays={config.maxDays === 0}
        showCompetitions={config.showCompetitions}
      />
    </div>
  );
}
