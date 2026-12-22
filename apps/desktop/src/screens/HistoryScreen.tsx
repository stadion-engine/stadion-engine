// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import { ClubNameCell } from "../components/ClubNameCell";
import { StandingZoneLegend, StandingZoneMarker } from "../components/StandingZoneLegend";
import { useLocale } from "../i18n/LocaleProvider";
import { standingZones, type StandingZoneInfo } from "../league/standingZones";
import { rustQuerySeasonHistory } from "../sim/rustSimBridge";
import { HistoryResultsCarousel } from "./HistoryResultsCarousel";
import type { HonourView, SeasonHistoryView, SeasonView } from "../worker/messages";

interface HistoryScreenProps {
  season: SeasonView;
  competitionId: string | null;
  onOpenClub: (clubId: string) => void;
}

type DetailTab = "table" | "results";

export function HistoryScreen({ season, competitionId, onOpenClub }: HistoryScreenProps) {
  const { t } = useLocale();
  const honours = season.honours;
  const rows = useMemo(
    () => honoursForCompetition(honours ?? [], competitionId),
    [honours, competitionId],
  );
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [detail, setDetail] = useState<SeasonHistoryView | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<DetailTab>("table");

  useEffect(() => {
    setSelectedYear(null);
    setDetail(null);
  }, [competitionId]);

  useEffect(() => {
    if (selectedYear === null || !competitionId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setDetail(null);
    rustQuerySeasonHistory(selectedYear, competitionId)
      .then((result) => {
        if (!cancelled) {
          setDetail(result);
          if (result.tables.length === 0 && result.fixtures.length > 0) setTab("results");
          else setTab("table");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDetail({
            seasonYear: selectedYear,
            competitionId,
            available: false,
            tables: [],
            fixtures: [],
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYear, competitionId]);

  const crestOf = (clubId: string) =>
    season.clubs.find((item) => item.id === clubId)?.graphics.crest;

  const placeCell = (row: HonourView, place: number) => {
    const club = row.podium?.[place - 2];
    if (!club) return <span className="meta">—</span>;
    return (
      <ClubNameCell
        name={club.name}
        crest={crestOf(club.clubId)}
        clubId={club.clubId}
        onOpenClub={onOpenClub}
      />
    );
  };

  return (
    <div className="history-screen">
      <p className="meta">{t("desktop.history.meta")}</p>

      {honours === undefined ? null : rows.length === 0 ? (
        <p className="empty">{t("desktop.history.empty")}</p>
      ) : (
        <div className="table-wrap">
          <table className="table history-table">
            <thead>
              <tr>
                <th>{t("desktop.history.season")}</th>
                <th>{t("desktop.history.champion")}</th>
                <th>{t("desktop.history.second")}</th>
                <th>{t("desktop.history.third")}</th>
                <th>{t("desktop.history.fourth")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={`${row.seasonYear}-${row.competitionId}`}
                  className={
                    selectedYear === row.seasonYear
                      ? "history-row history-row--selected"
                      : "history-row"
                  }
                >
                  <td>
                    <button
                      type="button"
                      className="history-season-button"
                      aria-pressed={selectedYear === row.seasonYear}
                      title={t("desktop.history.openSeason")}
                      onClick={() =>
                        setSelectedYear((current) =>
                          current === row.seasonYear ? null : row.seasonYear,
                        )
                      }
                    >
                      {row.seasonYear}
                    </button>
                  </td>
                  <td>
                    <ClubNameCell
                      name={row.championName}
                      crest={crestOf(row.championId)}
                      clubId={row.championId}
                      onOpenClub={onOpenClub}
                    />
                  </td>
                  <td>{placeCell(row, 2)}</td>
                  <td>{placeCell(row, 3)}</td>
                  <td>{placeCell(row, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedYear !== null ? (
        <section className="history-detail" aria-live="polite">
          <header className="history-detail-header">
            <h3>{t("desktop.history.seasonDetail", { year: selectedYear })}</h3>
            <div className="history-detail-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "table"}
                className={tab === "table" ? "is-active" : ""}
                onClick={() => setTab("table")}
              >
                {t("desktop.history.standings")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "results"}
                className={tab === "results" ? "is-active" : ""}
                onClick={() => setTab("results")}
              >
                {t("desktop.history.results")}
              </button>
            </div>
            <button
              type="button"
              className="history-detail-close"
              onClick={() => setSelectedYear(null)}
            >
              {t("desktop.history.close")}
            </button>
          </header>

          {loading ? <p className="meta">{t("desktop.history.loading")}</p> : null}
          {!loading && detail && !detail.available ? (
            <p className="empty">{t("desktop.history.unavailable")}</p>
          ) : null}
          {!loading && detail?.available && tab === "table" ? (
            detail.tables.length === 0 ? (
              <p className="empty">{t("desktop.history.noTable")}</p>
            ) : (
              detail.tables.map((table) => {
                const parentCompetition = season.competitions.find(
                  (item) => item.id === competitionId,
                );
                const groupStage = table.competitionId.includes("__GROUP__");
                const tableCompetition = groupStage
                  ? (parentCompetition ??
                    season.competitions.find((item) => item.id === table.competitionId))
                  : (season.competitions.find((item) => item.id === table.competitionId) ??
                    parentCompetition);
                const zones = standingZones(season, tableCompetition, table.rows.length, {
                  groupStage,
                });
                if (groupStage) {
                  const qualified = qualifiedFromGroup(detail, table.competitionId);
                  if (qualified.size > 0) {
                    table.rows.forEach((row, rowIndex) => {
                      zones[rowIndex] = qualified.has(row.clubId) ? { zone: "nextPhase" } : null;
                    });
                  }
                }
                return (
                  <div key={table.competitionId} className="history-detail-table">
                    {detail.tables.length > 1 ? <h4>{historyTableTitle(table, t)}</h4> : null}
                    <div className="table-wrap">
                      <table className="table standings-table history-standings">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>{t("desktop.table.club")}</th>
                            <th>{t("desktop.table.p")}</th>
                            <th>{t("desktop.table.w")}</th>
                            <th>{t("desktop.table.d")}</th>
                            <th>{t("desktop.table.l")}</th>
                            <th>{t("desktop.table.gf")}</th>
                            <th>{t("desktop.table.ga")}</th>
                            <th>{t("desktop.table.gd")}</th>
                            <th>{t("desktop.table.pts")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {table.rows.map((row, rowIndex) => (
                            <tr key={row.clubId} className={historyRowClass(zones[rowIndex])}>
                              <td className="standing-position">
                                <StandingZoneMarker zone={zones[rowIndex]} />
                                {row.position}
                              </td>
                              <td>
                                <ClubNameCell
                                  name={row.name}
                                  crest={crestOf(row.clubId)}
                                  clubId={row.clubId}
                                  onOpenClub={onOpenClub}
                                />
                              </td>
                              <td>{row.played}</td>
                              <td>{row.won}</td>
                              <td>{row.drawn}</td>
                              <td>{row.lost}</td>
                              <td>{row.scoreFor}</td>
                              <td>{row.scoreAgainst}</td>
                              <td>{row.scoreFor - row.scoreAgainst}</td>
                              <td className="pts">{row.points}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <StandingZoneLegend zones={zones} />
                  </div>
                );
              })
            )
          ) : null}
          {!loading && detail?.available && tab === "results" ? (
            detail.fixtures.length === 0 ? (
              <p className="empty">{t("desktop.history.noResults")}</p>
            ) : (
              <HistoryResultsCarousel
                season={season}
                competitionId={competitionId ?? detail.competitionId}
                fixtures={detail.fixtures}
                onOpenClub={onOpenClub}
              />
            )
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function historyRowClass(zone: StandingZoneInfo | null | undefined): string | undefined {
  if (!zone) return undefined;
  if (
    zone.zone === "champion" ||
    zone.zone === "promotion" ||
    zone.zone === "relegation" ||
    zone.zone === "nextPhase"
  ) {
    return `history-standing-row history-standing-row--${zone.zone}`;
  }
  return "history-standing-row";
}

function phaseOrder(competitionId: string, detail: SeasonHistoryView): string {
  const dates = detail.fixtures
    .filter((fixture) => fixture.competitionId === competitionId)
    .map((fixture) => fixture.date)
    .sort();
  return dates[0] ?? "";
}

/** Clubs of a group that appear in a later phase of the same competition. */
function qualifiedFromGroup(detail: SeasonHistoryView, groupId: string): Set<string> {
  const groupStart = phaseOrder(groupId, detail);
  const groupClubs = new Set(
    detail.fixtures
      .filter((fixture) => fixture.competitionId === groupId)
      .flatMap((fixture) => [fixture.homeId, fixture.awayId]),
  );
  const qualified = new Set<string>();
  const laterIds = new Set(
    detail.fixtures
      .map((fixture) => fixture.competitionId)
      .filter((id) => id !== groupId && id.includes("__PHASE__") && !id.includes("__GROUP__")),
  );
  for (const id of laterIds) {
    const start = phaseOrder(id, detail);
    if (!start || (groupStart && start < groupStart)) continue;
    for (const fixture of detail.fixtures) {
      if (fixture.competitionId !== id) continue;
      if (groupClubs.has(fixture.homeId)) qualified.add(fixture.homeId);
      if (groupClubs.has(fixture.awayId)) qualified.add(fixture.awayId);
    }
  }
  return qualified;
}

function historyTableTitle(
  table: { competitionId: string; name: string },
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const groupIndex = table.competitionId.indexOf("__GROUP__");
  if (groupIndex === -1) return table.name;
  const separator = table.name.lastIndexOf(" · ");
  if (separator !== -1) {
    const suffix = table.name.slice(separator + 3).trim();
    if (suffix) return suffix;
  }
  const groupNumber = Number(table.competitionId.slice(groupIndex + "__GROUP__".length));
  if (Number.isFinite(groupNumber) && groupNumber > 0) {
    return t("desktop.league.groupLabel", { group: groupNumber });
  }
  return table.name;
}

function honoursForCompetition(honours: HonourView[], competitionId: string | null): HonourView[] {
  if (!competitionId) return [];
  return honours
    .filter((row) => row.competitionId === competitionId)
    .sort((left, right) => right.seasonYear - left.seasonYear);
}
