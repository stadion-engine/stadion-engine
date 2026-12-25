// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState } from "react";
import { Select } from "../components/Select";
import { StandingZoneLegend } from "../components/StandingZoneLegend";
import { useLocale } from "../i18n/useLocale";
import {
  competitionPhaseSlides,
  currentPhaseIndex,
  phaseDefinitionMessage,
  phaseIsUnscheduled,
  type CompetitionPhaseGroup,
} from "../league/competitionPhases";
import { standingZones } from "../league/standingZones";
import { formatFixtureDate } from "../state/types";
import type { CompetitionView, FixtureView, SeasonView } from "../worker/messages";
import { HistoryResultsCarousel, type CarouselFixture } from "./HistoryResultsCarousel";
import { LeagueStandingsTable } from "./LeagueStandingsTable";

interface LeaguePhasesPanelProps {
  season: SeasonView;
  competition: CompetitionView;
  fixtures: FixtureView[];
  fixturesPending?: boolean;
  campaignEnded: boolean;
  onOpenClub: (clubId: string) => void;
  onWatchCupDraw?: () => void;
}

export function LeaguePhasesPanel({
  season,
  competition,
  fixtures,
  fixturesPending = false,
  campaignEnded,
  onOpenClub,
  onWatchCupDraw,
}: LeaguePhasesPanelProps) {
  const { t, locale } = useLocale();
  const groupTablesRef = useRef<HTMLDivElement | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const [selectedGroupFilter, setSelectedGroupFilter] = useState("all");
  const [jumpedGroup, setJumpedGroup] = useState<string | null>(null);

  const slides = useMemo(
    () => competitionPhaseSlides({ ...season, fixtures }, competition, t),
    [competition, fixtures, season, t],
  );

  useEffect(() => {
    setIndex(null);
    setSelectedGroupFilter("all");
    setJumpedGroup(null);
  }, [competition.id]);

  const currentIndex = Math.min(
    index ?? currentPhaseIndex(slides, season.currentDate),
    Math.max(0, slides.length - 1),
  );

  useEffect(() => {
    setSelectedGroupFilter("all");
    setJumpedGroup(null);
  }, [currentIndex]);

  const current = slides[currentIndex];
  const groups = current?.kind === "groups" ? (current.groups ?? []) : [];
  const visibleGroups = useMemo(() => {
    if (selectedGroupFilter === "all") return groups;
    const filtered = groups.filter((entry) => entry.number === selectedGroupFilter);
    return filtered.length > 0 ? filtered : groups;
  }, [groups, selectedGroupFilter]);

  const groupLabelByNumber = useMemo(
    () =>
      new Map(
        groups.map((entry) => [
          entry.number,
          entry.label ?? t("desktop.league.groupLabel", { group: entry.number }),
        ]),
      ),
    [groups, t],
  );

  const managedGroupNumber = useMemo(() => {
    const clubId = season.managedClubId;
    if (!clubId || groups.length === 0) return null;
    for (const entry of groups) {
      const rows = season.standingsByCompetitionId[entry.id] ?? [];
      if (rows.some((row) => row.participantId === clubId)) return entry.number;
    }
    return null;
  }, [groups, season.managedClubId, season.standingsByCompetitionId]);

  const continentalCompetition = Boolean(
    competition.pyramidId?.trim().toLowerCase().startsWith("continental:"),
  );

  const groupZones = useMemo(
    () =>
      standingZones(
        season,
        competition,
        Math.max(
          0,
          ...groups.map((entry) => season.standingsByCompetitionId[entry.id]?.length ?? 0),
        ),
        { groupStage: true },
      ),
    [competition, groups, season],
  );

  const tableRows = current?.tableId
    ? (season.standingsByCompetitionId[current.tableId] ?? [])
    : [];
  const leagueZones = useMemo(
    () => standingZones(season, competition, tableRows.length),
    [competition, season, tableRows.length],
  );

  const knockoutFixtures = useMemo<CarouselFixture[]>(
    () => toCarouselFixtures(current?.kind === "knockout" ? current.fixtures : []),
    [current],
  );

  const phaseFixtures = useMemo(() => {
    if (!current || current.kind === "knockout") return [];
    if (current.kind !== "groups" || selectedGroupFilter === "all") return current.fixtures;
    const suffix = `__GROUP__${selectedGroupFilter}`;
    return current.fixtures.filter((fixture) => fixture.competitionId.endsWith(suffix));
  }, [current, selectedGroupFilter]);

  const phaseCarouselFixtures = useMemo(() => toCarouselFixtures(phaseFixtures), [phaseFixtures]);

  function applyGroupFilter(value: string) {
    setSelectedGroupFilter(value);
    setJumpedGroup(value === "all" ? null : value);
  }

  function jumpToGroup(groupNumber: string) {
    setJumpedGroup(groupNumber);
    if (selectedGroupFilter !== "all") {
      setSelectedGroupFilter(groupNumber);
      return;
    }
    const container = groupTablesRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-group-section="${groupNumber}"]`);
    if (!target) return;
    const top =
      target.getBoundingClientRect().top -
      container.getBoundingClientRect().top +
      container.scrollTop;
    container.scrollTo({ top, behavior: "smooth" });
  }

  if (!current) {
    return <p className="empty">{t("desktop.history.noTable")}</p>;
  }

  const unscheduled = phaseIsUnscheduled(current, season);
  const emptyPhaseMessage = unscheduled
    ? phaseDefinitionMessage(current, t, (iso) => formatFixtureDate(iso, locale))
    : campaignEnded
      ? t("desktop.league.seasonFinishedFixtures")
      : t("desktop.league.phasePending");
  const splitStandings = !unscheduled && (current.kind === "table" || current.kind === "groups");

  return (
    <div className="league-phases">
      <div className="league-phases-nav">
        <Select
          id="league-phase-select"
          className="league-phase-select"
          value={String(currentIndex)}
          options={slides.map((slide, slideIndex) => ({
            value: String(slideIndex),
            label: slide.label,
          }))}
          onChange={(value) => setIndex(Number(value))}
          aria-label={t("desktop.league.selectPhase")}
        />
        <button
          type="button"
          className="history-carousel-arrow"
          aria-label={t("desktop.history.previousPhase")}
          title={t("desktop.history.previousPhase")}
          disabled={currentIndex === 0}
          onClick={() => setIndex(Math.max(0, currentIndex - 1))}
        >
          ‹
        </button>
        <button
          type="button"
          className="history-carousel-arrow"
          aria-label={t("desktop.history.nextPhase")}
          title={t("desktop.history.nextPhase")}
          disabled={currentIndex >= slides.length - 1}
          onClick={() => setIndex(Math.min(slides.length - 1, currentIndex + 1))}
        >
          ›
        </button>
      </div>

      {current.kind === "groups" && groups.length > 1 ? (
        <GroupPhaseToolbar
          groups={groups}
          selectedGroupFilter={selectedGroupFilter}
          jumpedGroup={jumpedGroup}
          managedGroupNumber={managedGroupNumber}
          groupLabelByNumber={groupLabelByNumber}
          onFilter={applyGroupFilter}
          onJump={jumpToGroup}
        />
      ) : null}

      <div className={`league-phases-body${splitStandings ? " league-phases-body--split" : ""}`}>
        {splitStandings ? (
          <>
            <div className="league-phases-standings">
              {current.kind === "groups" ? (
                visibleGroups.length === 0 ? (
                  <p className="empty">{emptyPhaseMessage}</p>
                ) : (
                  <>
                    <div className="group-stage-tables" ref={groupTablesRef}>
                      {visibleGroups.map((entry) => {
                        const groupRows = season.standingsByCompetitionId[entry.id] ?? [];
                        const groupLabel =
                          groupLabelByNumber.get(entry.number) ??
                          t("desktop.league.groupLabel", { group: entry.number });
                        const isSolo = selectedGroupFilter === entry.number;
                        return (
                          <section
                            key={entry.id}
                            className="group-table-section"
                            data-group-section={entry.number}
                          >
                            <div className="group-table-header">
                              <h3 className="group-table-title">{groupLabel}</h3>
                              {groups.length > 1 ? (
                                <button
                                  type="button"
                                  className="group-solo-btn"
                                  onClick={() => applyGroupFilter(isSolo ? "all" : entry.number)}
                                >
                                  {isSolo
                                    ? t("desktop.league.showAllGroups")
                                    : t("desktop.league.onlyThisGroup")}
                                </button>
                              ) : null}
                            </div>
                            {groupRows.length === 0 ? (
                              <p className="empty">{emptyPhaseMessage}</p>
                            ) : (
                              <LeagueStandingsTable
                                season={season}
                                rows={groupRows}
                                zones={groupZones}
                                continentalCompetition={continentalCompetition}
                                onOpenClub={onOpenClub}
                              />
                            )}
                          </section>
                        );
                      })}
                    </div>
                    <StandingZoneLegend zones={groupZones} />
                  </>
                )
              ) : tableRows.length === 0 ? (
                <p className="empty">{emptyPhaseMessage}</p>
              ) : (
                <>
                  <LeagueStandingsTable
                    season={season}
                    rows={tableRows}
                    zones={leagueZones}
                    continentalCompetition={continentalCompetition}
                    onOpenClub={onOpenClub}
                  />
                  <StandingZoneLegend zones={leagueZones} />
                </>
              )}
            </div>
            <div className="league-phases-matches">
              {fixturesPending ? (
                <p className="empty">{t("desktop.fixtureGrid.loading")}</p>
              ) : (
                <HistoryResultsCarousel
                  key={`${current.key}:${selectedGroupFilter}`}
                  season={season}
                  competitionId={competition.id}
                  fixtures={phaseCarouselFixtures}
                  focusCurrent
                  splitGroupRounds={current.kind === "groups"}
                  emptyMessage={
                    campaignEnded
                      ? t("desktop.league.seasonFinishedFixtures")
                      : t("desktop.fixtureGrid.empty")
                  }
                  onOpenClub={onOpenClub}
                  {...(onWatchCupDraw ? { onWatchCupDraw } : {})}
                />
              )}
            </div>
          </>
        ) : null}

        {!splitStandings && (current.kind === "groups" || current.kind === "table") ? (
          <p className="empty">{emptyPhaseMessage}</p>
        ) : null}

        {current.kind === "knockout" ? (
          fixturesPending ? (
            <p className="empty">{t("desktop.fixtureGrid.loading")}</p>
          ) : knockoutFixtures.length === 0 ? (
            <p className="empty">{emptyPhaseMessage}</p>
          ) : (
            <HistoryResultsCarousel
              season={season}
              competitionId={competition.id}
              fixtures={knockoutFixtures}
              hideNav
              emptyMessage={emptyPhaseMessage}
              onOpenClub={onOpenClub}
              {...(onWatchCupDraw ? { onWatchCupDraw } : {})}
            />
          )
        ) : null}
      </div>
    </div>
  );
}

function toCarouselFixtures(fixtures: readonly FixtureView[]): CarouselFixture[] {
  return fixtures.map((fixture) => ({
    competitionId: fixture.competitionId,
    competitionName: fixture.competitionName,
    round: fixture.round,
    date: fixture.scheduledOn ?? "",
    homeId: fixture.homeId,
    homeName: fixture.homeName,
    awayId: fixture.awayId,
    awayName: fixture.awayName,
    homeScore: fixture.homeScore,
    awayScore: fixture.awayScore,
    homePens: fixture.homePens ?? null,
    awayPens: fixture.awayPens ?? null,
  }));
}

function GroupPhaseToolbar({
  groups,
  selectedGroupFilter,
  jumpedGroup,
  managedGroupNumber,
  groupLabelByNumber,
  onFilter,
  onJump,
}: {
  groups: CompetitionPhaseGroup[];
  selectedGroupFilter: string;
  jumpedGroup: string | null;
  managedGroupNumber: string | null;
  groupLabelByNumber: Map<string, string>;
  onFilter: (value: string) => void;
  onJump: (groupNumber: string) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="group-stage-toolbar">
      <div className="group-stage-filter">
        <span className="group-stage-toolbar-label muted">{t("desktop.league.filterGroup")}</span>
        <Select
          id="league-phase-group-filter"
          className="group-stage-filter-select"
          value={selectedGroupFilter}
          onChange={onFilter}
          aria-label={t("desktop.league.filterGroup")}
          options={[
            { value: "all", label: t("desktop.league.allGroups") },
            ...groups.map((entry) => ({
              value: entry.number,
              label:
                groupLabelByNumber.get(entry.number) ??
                t("desktop.league.groupLabel", { group: entry.number }),
            })),
          ]}
        />
        {managedGroupNumber ? (
          <button
            type="button"
            className={`group-pill group-pill--mine${selectedGroupFilter === managedGroupNumber ? " is-active" : ""}`}
            onClick={() =>
              onFilter(selectedGroupFilter === managedGroupNumber ? "all" : managedGroupNumber)
            }
            title={
              groupLabelByNumber.get(managedGroupNumber) ??
              t("desktop.league.groupLabel", { group: managedGroupNumber })
            }
          >
            {t("desktop.league.myGroup")} (
            {groupLabelByNumber.get(managedGroupNumber) ??
              t("desktop.league.groupShort", { group: managedGroupNumber })}
            )
          </button>
        ) : null}
        {selectedGroupFilter !== "all" ? (
          <button
            type="button"
            className="group-pill group-pill--reset"
            onClick={() => onFilter("all")}
          >
            {t("desktop.league.showAllGroups")}
          </button>
        ) : null}
      </div>
      <div
        className="group-jump-bar"
        role="navigation"
        aria-label={t("desktop.league.jumpToGroup")}
      >
        <span className="group-stage-toolbar-label muted">
          {selectedGroupFilter === "all"
            ? t("desktop.league.jumpToGroup")
            : (groupLabelByNumber.get(selectedGroupFilter) ??
              t("desktop.league.groupLabel", { group: selectedGroupFilter }))}
        </span>
        <div className="group-jump-pills">
          {groups.map((entry) => {
            const isFiltered = selectedGroupFilter === entry.number;
            const isJumped = selectedGroupFilter === "all" && jumpedGroup === entry.number;
            const isMine = managedGroupNumber === entry.number;
            const fullLabel =
              groupLabelByNumber.get(entry.number) ??
              t("desktop.league.groupLabel", { group: entry.number });
            const shortLabel = entry.label
              ? entry.label.replace(/^Grupo\s+|^Group\s+/i, "")
              : t("desktop.league.groupShort", { group: entry.number });
            return (
              <button
                key={entry.id}
                type="button"
                className={`group-pill${isFiltered ? " is-active" : ""}${isJumped ? " is-jumped" : ""}${isMine ? " is-mine" : ""}`}
                onClick={() => onJump(entry.number)}
                title={fullLabel}
                aria-label={fullLabel}
                aria-pressed={isFiltered}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
