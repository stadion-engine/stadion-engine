// SPDX-License-Identifier: AGPL-3.0-or-later
import { isFixtureOfCompetition } from "@stadion-engine/football";
import { useMemo } from "react";
import type { FixturesResultsWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { FixtureGrid } from "../FixtureGrid";
import { resolveCompetitionTarget, type WidgetRenderContext } from "../registry";

interface FixturesResultsWidgetBodyProps {
  config: FixturesResultsWidgetConfig;
  ctx: WidgetRenderContext;
}

export function FixturesResultsWidgetBody({ config, ctx }: FixturesResultsWidgetBodyProps) {
  const { t } = useLocale();
  const { season, focusedClub, onOpenClub } = ctx;

  const resolved = resolveCompetitionTarget(config.competitionId, season, ctx.activeCompetitionId, {
    allowAll: true,
  });

  const fixtures = useMemo(() => {
    let list = season.fixtures;
    if (!resolved.all && resolved.competition) {
      const compId = resolved.competition.id;
      list = list.filter((f) => isFixtureOfCompetition(f.competitionId, compId));
    }

    if (config.mode === "club") {
      const clubId = focusedClub?.id ?? season.managedClubId;
      if (!clubId) return [];
      const clubFixtures = list
        .filter((f) => f.homeId === clubId || f.awayId === clubId)
        .slice()
        .sort(
          (a, b) => (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") || a.round - b.round,
        );
      const nextIdx = clubFixtures.findIndex((f) => f.homeScore === null);
      if (nextIdx === -1) {
        return clubFixtures.slice(-config.limit);
      }
      const start = Math.max(0, nextIdx - Math.floor(config.limit / 3));
      return clubFixtures.slice(start, start + config.limit);
    }

    if (config.mode === "results") {
      return list
        .filter((f) => f.homeScore !== null)
        .slice()
        .sort(
          (a, b) => (b.scheduledOn ?? "").localeCompare(a.scheduledOn ?? "") || b.round - a.round,
        )
        .slice(0, config.limit);
    }

    // upcoming
    return list
      .filter((f) => f.homeScore === null)
      .slice()
      .sort((a, b) => (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") || a.round - b.round)
      .slice(0, config.limit);
  }, [config.limit, config.mode, focusedClub?.id, resolved.all, resolved.competition, season]);

  const scopeLabel = resolved.all
    ? t("desktop.widgets.options.allCompetitions")
    : (resolved.competition?.name ?? "");

  return (
    <div className="cw-fixtures">
      <div className="cw-meta-row">
        <span className="cw-meta-label">
          {scopeLabel} · {t(`desktop.widgets.options.fixtureMode.${config.mode}`)}
        </span>
        {resolved.fallback ? (
          <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
        ) : null}
      </div>

      {fixtures.length === 0 ? (
        <p className="empty">{t("desktop.widgets.empty.fixtures")}</p>
      ) : (
        <FixtureGrid
          fixtures={fixtures}
          clubs={season.clubs}
          showScores={config.mode !== "upcoming"}
          groupBy="date"
          onOpenClub={onOpenClub}
        />
      )}
    </div>
  );
}
