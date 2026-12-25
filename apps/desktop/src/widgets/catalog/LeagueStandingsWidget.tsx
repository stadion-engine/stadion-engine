// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { ClubNameCell } from "../../components/ClubNameCell";
import { CompetitionMark } from "../../components/CompetitionMark";
import {
  ALL_COMPETITIONS_ID,
  AUTO_TARGET_ID,
  type LeagueStandingsWidgetConfig,
} from "../../customScreens/types";
import { useLocale } from "../../i18n/useLocale";
import { resolveCompetitionTarget, type WidgetRenderContext } from "../registry";
import type { StandingView } from "../../worker/messages";
import { getCompetitionGroupEntries } from "./GroupSelector";
import { StandingZoneLegend, StandingZoneMarker } from "../../components/StandingZoneLegend";
import { standingZones } from "../../league/standingZones";

interface LeagueStandingsWidgetBodyProps {
  config: LeagueStandingsWidgetConfig;
  ctx: WidgetRenderContext;
}

export function LeagueStandingsWidgetBody({ config, ctx }: LeagueStandingsWidgetBodyProps) {
  const { t } = useLocale();
  const { season, onOpenClub } = ctx;
  const resolved = resolveCompetitionTarget(config.competitionId, season, ctx.activeCompetitionId, {
    preferRoundRobin: true,
    clubId: season.managedClubId ?? ctx.focusedClub?.id ?? null,
  });
  const competition = resolved.competition;

  const groupEntries = useMemo(
    () => getCompetitionGroupEntries(season, competition?.id),
    [competition?.id, season],
  );

  const effectiveGroupFilter =
    config.groupFilter ?? (config.showAllGroups ? ALL_COMPETITIONS_ID : AUTO_TARGET_ID);
  const pinnedGroup = useMemo(() => {
    if (
      !effectiveGroupFilter ||
      effectiveGroupFilter === AUTO_TARGET_ID ||
      effectiveGroupFilter === ALL_COMPETITIONS_ID
    ) {
      return null;
    }
    return groupEntries.find((g) => g.number === effectiveGroupFilter) ?? null;
  }, [effectiveGroupFilter, groupEntries]);

  const defaultGroup = effectiveGroupFilter === ALL_COMPETITIONS_ID ? "all" : "1";
  const selectedGroup = config.selectedGroup ?? defaultGroup;

  const showingAllGroups = !pinnedGroup && groupEntries.length > 1 && selectedGroup === "all";

  const activeGroup = useMemo(() => {
    if (pinnedGroup) return pinnedGroup;
    if (groupEntries.length === 0 || showingAllGroups) return null;
    return groupEntries.find((g) => g.number === selectedGroup) ?? groupEntries[0]!;
  }, [groupEntries, pinnedGroup, selectedGroup, showingAllGroups]);

  const singleRows: StandingView[] = useMemo(() => {
    if (showingAllGroups) return [];
    if (activeGroup) {
      return season.standingsByCompetitionId[activeGroup.id] ?? [];
    }
    if (competition) {
      const baseRows = season.standingsByCompetitionId[competition.id];
      if (baseRows && baseRows.some((r) => r.played > 0)) return baseRows;
      const firstPhase = competition.calendar?.phases
        ? [...competition.calendar.phases]
            .sort((a, b) => a.order - b.order)
            .find(
              (phase) =>
                phase.format !== "preliminary_knockout" &&
                phase.format !== "centralized_groups" &&
                !/^[a-z]{2}_t\d_/.test(phase.name),
            )
        : undefined;
      if (firstPhase && firstPhase.format !== "groups") {
        const phaseRows =
          season.standingsByCompetitionId[`${competition.id}__PHASE__${firstPhase.name}`];
        if (phaseRows) return phaseRows;
      }
      return baseRows ?? [];
    }
    return season.standings;
  }, [
    activeGroup,
    competition,
    season.standings,
    season.standingsByCompetitionId,
    showingAllGroups,
  ]);

  const clubById = useMemo(
    () => new Map(season.clubs.map((club) => [club.id, club])),
    [season.clubs],
  );

  const hasAnyRows = showingAllGroups
    ? groupEntries.some((entry) => (season.standingsByCompetitionId[entry.id]?.length ?? 0) > 0)
    : singleRows.length > 0;

  if (!competition || !hasAnyRows) {
    return <p className="empty">{t("desktop.widgets.empty.standings")}</p>;
  }

  function renderTable(rows: StandingView[], groupStage: boolean) {
    const zones = standingZones(season, competition, rows.length, { groupStage });
    return (
      <table className={`table standings-table cw-table${config.compact ? " table--compact" : ""}`}>
        <colgroup>
          <col className="col-pos" />
          <col className="col-club" />
          <col className="col-stat" />
          {!config.compact ? (
            <>
              <col className="col-stat" />
              <col className="col-stat" />
              <col className="col-stat" />
              <col className="col-stat" />
              <col className="col-stat" />
            </>
          ) : null}
          <col className="col-stat" />
          <col className="col-pts" />
        </colgroup>
        <thead>
          <tr>
            <th>#</th>
            <th>{t("desktop.table.club")}</th>
            <th className="num">{t("desktop.table.p")}</th>
            {!config.compact ? (
              <>
                <th className="num">{t("desktop.table.w")}</th>
                <th className="num">{t("desktop.table.d")}</th>
                <th className="num">{t("desktop.table.l")}</th>
                <th className="num">{t("desktop.table.gf")}</th>
                <th className="num">{t("desktop.table.ga")}</th>
              </>
            ) : null}
            <th className="num">{t("desktop.table.gd")}</th>
            <th className="num">{t("desktop.table.pts")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const club = clubById.get(row.participantId);
            const gd = row.scoreFor - row.scoreAgainst;
            const isFocused = ctx.focusedClub?.id === row.participantId;
            return (
              <tr key={row.participantId} className={isFocused ? "is-focused" : undefined}>
                <td className="num standing-position">
                  <StandingZoneMarker zone={zones[idx]} />
                  {idx + 1}
                </td>
                <td>
                  <ClubNameCell
                    name={row.name}
                    crest={club?.graphics?.crest}
                    clubId={row.participantId}
                    onOpenClub={onOpenClub}
                    countryCode={
                      competition?.pyramidId?.trim().toLowerCase().startsWith("continental:")
                        ? club?.nationId
                        : undefined
                    }
                  />
                </td>
                <td className="num">{row.played}</td>
                {!config.compact ? (
                  <>
                    <td className="num">{row.won}</td>
                    <td className="num">{row.drawn}</td>
                    <td className="num">{row.lost}</td>
                    <td className="num">{row.scoreFor}</td>
                    <td className="num">{row.scoreAgainst}</td>
                  </>
                ) : null}
                <td className="num">{gd > 0 ? `+${gd}` : gd}</td>
                <td className="num pts">{row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  return (
    <div className="cw-standings">
      <div className="cw-meta-row">
        <span className="cw-meta-label">
          <CompetitionMark competition={competition} size="sm" />
          {competition.name}
          {pinnedGroup
            ? ` · ${pinnedGroup.label ?? t("desktop.league.groupLabel", { group: pinnedGroup.number })}`
            : ""}
        </span>
        {resolved.fallback ? (
          <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
        ) : null}
      </div>

      {showingAllGroups ? (
        <div
          className={`cw-all-groups${config.twoColumnGroups !== false ? " cw-all-groups--two-col" : ""}`}
        >
          {groupEntries.map((entry) => {
            const rows = season.standingsByCompetitionId[entry.id] ?? [];
            if (rows.length === 0) return null;
            return (
              <div key={entry.id} className="cw-group-section">
                <h4 className="cw-group-heading">
                  {entry.label ?? t("desktop.league.groupLabel", { group: entry.number })}
                </h4>
                <div className="table-wrap cw-table-wrap">{renderTable(rows, true)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="table-wrap cw-table-wrap">
          {renderTable(singleRows, Boolean(activeGroup))}
        </div>
      )}
      <StandingZoneLegend
        zones={standingZones(
          season,
          competition,
          showingAllGroups
            ? Math.max(
                0,
                ...groupEntries.map(
                  (entry) => season.standingsByCompetitionId[entry.id]?.length ?? 0,
                ),
              )
            : singleRows.length,
          { groupStage: showingAllGroups || Boolean(activeGroup) },
        )}
      />
    </div>
  );
}
