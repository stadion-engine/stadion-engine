// SPDX-License-Identifier: AGPL-3.0-or-later
import { isFixtureOfCompetition } from "@stadion-engine/football";
import { useEffect, useMemo, useState } from "react";
import {
  ALL_COMPETITIONS_ID,
  AUTO_TARGET_ID,
  type FixturesResultsWidgetConfig,
} from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { FixtureGrid } from "../FixtureGrid";
import { resolveCompetitionTarget, type WidgetRenderContext } from "../registry";

import type { FixtureView } from "../../worker/messages";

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
  });

  const groupEntries = useMemo(() => {
    if (resolved.all || !resolved.competition) return [];
    const prefix = `${resolved.competition.id}__PHASE__`;
    const numbers = new Set<string>();
    for (const id of Object.keys(season.standingsByCompetitionId)) {
      if (id.startsWith(prefix) && id.includes("__GROUP__")) {
        const num = id.split("__GROUP__")[1];
        if (num) numbers.add(num);
      }
    }
    if (numbers.size === 0) {
      for (const f of season.fixtures) {
        if (f.competitionId.startsWith(prefix) && f.competitionId.includes("__GROUP__")) {
          const num = f.competitionId.split("__GROUP__")[1];
          if (num) numbers.add(num);
        }
      }
    }
    return [...numbers].sort((a, b) => Number(a) - Number(b)).map((number) => ({ number }));
  }, [resolved.all, resolved.competition, season.fixtures, season.standingsByCompetitionId]);

  const effectiveGroupFilter = config.groupFilter ?? AUTO_TARGET_ID;
  const pinnedGroupNumber = useMemo(() => {
    if (
      !effectiveGroupFilter ||
      effectiveGroupFilter === ALL_COMPETITIONS_ID ||
      effectiveGroupFilter === AUTO_TARGET_ID
    ) {
      return null;
    }
    return groupEntries.some((g) => g.number === effectiveGroupFilter)
      ? effectiveGroupFilter
      : null;
  }, [effectiveGroupFilter, groupEntries]);

  const [selectedGroup, setSelectedGroup] = useState<string>("all");

  useEffect(() => {
    setSelectedGroup("all");
  }, [effectiveGroupFilter, resolved.competition?.id]);

  const activeGroupNumber =
    pinnedGroupNumber ??
    (groupEntries.length > 1 && selectedGroup !== "all" ? selectedGroup : null);

  const fixtures = useMemo(() => {
    let list = season.fixtures;
    if (!resolved.all && resolved.competition) {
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
    config.limit,
    config.mode,
    focusedClub?.id,
    resolved.all,
    resolved.competition,
    season,
  ]);

  const scopeLabel = resolved.all
    ? t("desktop.widgets.options.allCompetitions")
    : `${resolved.competition?.name ?? ""}${
        pinnedGroupNumber
          ? ` · ${t("desktop.league.groupLabel", { group: pinnedGroupNumber })}`
          : ""
      }`;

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

      {!pinnedGroupNumber && groupEntries.length > 1 ? (
        <div className="cw-group-pills" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={selectedGroup === "all"}
            className={`cw-group-pill${selectedGroup === "all" ? " active" : ""}`}
            onClick={() => setSelectedGroup("all")}
          >
            {t("desktop.league.allGroups")}
          </button>
          {groupEntries.map((entry) => (
            <button
              key={entry.number}
              type="button"
              role="tab"
              aria-selected={selectedGroup === entry.number}
              className={`cw-group-pill${selectedGroup === entry.number ? " active" : ""}`}
              onClick={() => setSelectedGroup(entry.number)}
            >
              {t("desktop.league.groupLabel", { group: entry.number })}
            </button>
          ))}
        </div>
      ) : null}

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
