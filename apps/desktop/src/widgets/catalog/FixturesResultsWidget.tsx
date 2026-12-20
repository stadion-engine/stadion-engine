// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf, isFixtureOfCompetition } from "@stadion-engine/football";
import { useMemo } from "react";
import {
  ALL_COMPETITIONS_ID,
  AUTO_TARGET_ID,
  type FixturesResultsWidgetConfig,
} from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { competitionFieldSizes } from "../../fixtures/cupPhaseLabel";
import { clubDivisionById } from "../../league/clubDivision";
import { CompetitionMark } from "../../components/CompetitionMark";
import { FixtureGrid } from "../FixtureGrid";
import { resolveCompetitionTarget, type WidgetRenderContext } from "../registry";
import type { FixtureView } from "../../worker/messages";
import { getCompetitionGroupEntries } from "./GroupSelector";

interface FixturesResultsWidgetBodyProps {
  config: FixturesResultsWidgetConfig;
  ctx: WidgetRenderContext;
}

function fixtureDayKey(fixture: FixtureView): string {
  return fixture.scheduledOn ?? `round:${fixture.round}`;
}

/**
 * Slices sorted fixtures up to `limit`, then includes any remaining fixtures
 * sharing the same date/matchday as the last included item so a displayed
 * matchday is never cut in half.
 */
function sliceCompleteDates(sorted: readonly FixtureView[], limit: number): FixtureView[] {
  if (sorted.length <= limit) return [...sorted];
  const lastKey = fixtureDayKey(sorted[limit - 1]!);
  let end = limit;
  while (end < sorted.length && fixtureDayKey(sorted[end]!) === lastKey) {
    end += 1;
  }
  return sorted.slice(0, end);
}

export function FixturesResultsWidgetBody({ config, ctx }: FixturesResultsWidgetBodyProps) {
  const { t } = useLocale();
  const { season, focusedClub, onOpenClub } = ctx;

  const resolved = resolveCompetitionTarget(config.competitionId, season, ctx.activeCompetitionId, {
    allowAll: true,
    allowCups: true,
    clubId: season.managedClubId ?? focusedClub?.id ?? null,
  });

  const groupEntries = useMemo(() => {
    if (resolved.all || resolved.cupsOnly || !resolved.competition) return [];
    return getCompetitionGroupEntries(season, resolved.competition.id);
  }, [resolved.all, resolved.competition, resolved.cupsOnly, season]);

  const effectiveGroupFilter = config.groupFilter ?? AUTO_TARGET_ID;
  const pinnedGroupEntry = useMemo(() => {
    if (
      !effectiveGroupFilter ||
      effectiveGroupFilter === ALL_COMPETITIONS_ID ||
      effectiveGroupFilter === AUTO_TARGET_ID
    ) {
      return null;
    }
    return groupEntries.find((g) => g.number === effectiveGroupFilter) ?? null;
  }, [effectiveGroupFilter, groupEntries]);
  const pinnedGroupNumber = pinnedGroupEntry?.number ?? null;

  const selectedGroup = config.selectedGroup ?? "all";

  const activeGroupNumber =
    pinnedGroupNumber ??
    (groupEntries.length > 1 && selectedGroup !== "all" ? selectedGroup : null);

  const competitionKindById = useMemo(
    () => Object.fromEntries(season.competitions.map((c) => [c.id, c.kind])),
    [season.competitions],
  );

  const fixtures = useMemo(() => {
    let list = season.fixtures;
    if (resolved.cupsOnly) {
      list = list.filter(
        (f) => competitionKindById[baseCompetitionIdOf(f.competitionId)] === "knockout",
      );
    } else if (!resolved.all && resolved.competition) {
      const compId = resolved.competition.id;
      list = list.filter((f) => isFixtureOfCompetition(f.competitionId, compId));
      if (activeGroupNumber) {
        const suffix = `__GROUP__${activeGroupNumber}`;
        const groupList = list.filter((f) => f.competitionId.endsWith(suffix));
        if (groupList.length > 0) {
          list = groupList;
        }
      }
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
      const sorted = list
        .filter((f) => f.homeScore !== null)
        .slice()
        .sort(
          (a, b) =>
            (b.scheduledOn ?? "").localeCompare(a.scheduledOn ?? "") ||
            b.round - a.round ||
            a.competitionId.localeCompare(b.competitionId),
        );
      return sliceCompleteDates(sorted, config.limit);
    }

    // upcoming
    const sorted = list
      .filter((f) => f.homeScore === null)
      .slice()
      .sort(
        (a, b) =>
          (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") ||
          a.round - b.round ||
          a.competitionId.localeCompare(b.competitionId),
      );
    return sliceCompleteDates(sorted, config.limit);
  }, [
    activeGroupNumber,
    competitionKindById,
    config.limit,
    config.mode,
    focusedClub?.id,
    resolved.all,
    resolved.competition,
    resolved.cupsOnly,
    season,
  ]);

  const divisionByClubId = useMemo(() => clubDivisionById(season), [season]);
  const hasMultipleCompetitions = useMemo(
    () => new Set(fixtures.map((f) => baseCompetitionIdOf(f.competitionId))).size > 1,
    [fixtures],
  );

  const scopeLabel = resolved.cupsOnly
    ? t("desktop.widgets.options.allCups")
    : resolved.all
      ? t("desktop.widgets.options.allCompetitions")
      : `${resolved.competition?.name ?? ""}${
          pinnedGroupEntry
            ? ` · ${pinnedGroupEntry.label ?? t("desktop.league.groupLabel", { group: pinnedGroupEntry.number })}`
            : ""
        }`;

  return (
    <div className="cw-fixtures">
      <div className="cw-meta-row">
        <span className="cw-meta-label">
          {resolved.competition ? (
            <CompetitionMark competition={resolved.competition} size="sm" />
          ) : null}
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
          showCompetition={resolved.all || resolved.cupsOnly || hasMultipleCompetitions}
          divisionByClubId={divisionByClubId}
          competitionKindById={competitionKindById}
          competitionById={Object.fromEntries(
            season.competitions.map((competition) => [competition.id, competition]),
          )}
          fieldSizeByCompetitionId={competitionFieldSizes(season.competitions)}
          onOpenClub={onOpenClub}
        />
      )}
    </div>
  );
}
