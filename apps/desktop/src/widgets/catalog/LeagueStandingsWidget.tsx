// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState } from "react";
import { ClubNameCell } from "../../components/ClubNameCell";
import type { LeagueStandingsWidgetConfig } from "../../customScreens/types";
import { useLocale } from "../../i18n/LocaleProvider";
import { resolveCompetitionTarget, type WidgetRenderContext } from "../registry";
import type { StandingView } from "../../worker/messages";

interface LeagueStandingsWidgetBodyProps {
  config: LeagueStandingsWidgetConfig;
  ctx: WidgetRenderContext;
}

export function LeagueStandingsWidgetBody({ config, ctx }: LeagueStandingsWidgetBodyProps) {
  const { t } = useLocale();
  const { season, onOpenClub } = ctx;
  const resolved = resolveCompetitionTarget(config.competitionId, season, ctx.activeCompetitionId, {
    preferRoundRobin: true,
  });
  const competition = resolved.competition;

  const groupEntries = useMemo(() => {
    if (!competition) return [];
    const prefix = `${competition.id}__PHASE__`;
    return Object.keys(season.standingsByCompetitionId)
      .filter((id) => id.startsWith(prefix) && id.includes("__GROUP__"))
      .sort(
        (a, b) => Number(a.split("__GROUP__")[1] ?? "0") - Number(b.split("__GROUP__")[1] ?? "0"),
      )
      .map((id, idx) => ({
        id,
        number: id.split("__GROUP__")[1] ?? String(idx + 1),
      }));
  }, [competition, season.standingsByCompetitionId]);

  const [selectedGroup, setSelectedGroup] = useState<string>("1");

  const activeGroup = useMemo(() => {
    if (groupEntries.length === 0) return null;
    return groupEntries.find((g) => g.number === selectedGroup) ?? groupEntries[0]!;
  }, [groupEntries, selectedGroup]);

  const rows: StandingView[] = useMemo(() => {
    if (activeGroup) {
      return season.standingsByCompetitionId[activeGroup.id] ?? [];
    }
    if (competition) {
      const baseRows = season.standingsByCompetitionId[competition.id];
      if (baseRows && baseRows.some((r) => r.played > 0)) return baseRows;
      const firstPhase = competition.calendar?.phases
        ? [...competition.calendar.phases].sort((a, b) => a.order - b.order)[0]
        : undefined;
      if (firstPhase && firstPhase.format !== "groups") {
        const phaseRows =
          season.standingsByCompetitionId[`${competition.id}__PHASE__${firstPhase.name}`];
        if (phaseRows) return phaseRows;
      }
      return baseRows ?? [];
    }
    return season.standings;
  }, [activeGroup, competition, season.standings, season.standingsByCompetitionId]);

  const clubById = useMemo(
    () => new Map(season.clubs.map((club) => [club.id, club])),
    [season.clubs],
  );

  if (!competition || rows.length === 0) {
    return <p className="empty">{t("desktop.widgets.empty.standings")}</p>;
  }

  return (
    <div className="cw-standings">
      <div className="cw-meta-row">
        <span className="cw-meta-label">{competition.name}</span>
        {resolved.fallback ? (
          <span className="cw-fallback-pill">{t("desktop.widgets.fallbackNotice")}</span>
        ) : null}
      </div>

      {groupEntries.length > 1 ? (
        <div className="cw-group-pills" role="tablist">
          {groupEntries.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={activeGroup?.id === entry.id}
              className={`cw-group-pill${activeGroup?.id === entry.id ? " active" : ""}`}
              onClick={() => setSelectedGroup(entry.number)}
            >
              {t("desktop.league.groupNumber", { number: entry.number })}
            </button>
          ))}
        </div>
      ) : null}

      <div className="table-wrap cw-table-wrap">
        <table className={`standings-table${config.compact ? " standings-table--compact" : ""}`}>
          <thead>
            <tr>
              <th>#</th>
              <th>{t("desktop.table.club")}</th>
              <th>{t("desktop.table.p")}</th>
              {!config.compact ? (
                <>
                  <th>{t("desktop.table.w")}</th>
                  <th>{t("desktop.table.d")}</th>
                  <th>{t("desktop.table.l")}</th>
                </>
              ) : null}
              <th>{t("desktop.table.gd")}</th>
              <th>{t("desktop.table.pts")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const club = clubById.get(row.participantId);
              const gd = row.scoreFor - row.scoreAgainst;
              const isFocused = ctx.focusedClub?.id === row.participantId;
              return (
                <tr key={row.participantId} className={isFocused ? "is-focused" : undefined}>
                  <td className="num">{idx + 1}</td>
                  <td>
                    <ClubNameCell
                      name={row.name}
                      crest={club?.graphics.crest}
                      clubId={row.participantId}
                      onOpenClub={onOpenClub}
                    />
                  </td>
                  <td className="num">{row.played}</td>
                  {!config.compact ? (
                    <>
                      <td className="num">{row.won}</td>
                      <td className="num">{row.drawn}</td>
                      <td className="num">{row.lost}</td>
                    </>
                  ) : null}
                  <td className="num">{gd > 0 ? `+${gd}` : gd}</td>
                  <td className="num pts">{row.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
