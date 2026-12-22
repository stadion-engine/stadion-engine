// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ClubColorChips } from "../components/ClubCrest";
import { CompetitionMark } from "../components/CompetitionMark";
import { ClubNameCell } from "../components/ClubNameCell";
import { ReputationStars } from "../components/ReputationStars";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { clubDivisionById } from "../league/clubDivision";
import { LeagueScopePicker } from "../league/LeagueScopeBrowser";
import {
  competitionBelongsToScope,
  competitionsForScope,
  defaultCompetitionForScope,
  scopeForCompetition,
  type LeagueScope,
} from "../league/competitionScope";
import { competitionFieldSizes } from "../fixtures/cupPhaseLabel";
import { competitionIdentity } from "../league/competitionIdentity";
import type { LeagueSubId } from "../state/types";
import { formatFixtureDate } from "../state/types";
import {
  buildCalendarDays,
  resolveLastPlayedCalendarDate,
  resolveSelectedCalendarDate,
} from "../fixtures/calendarDays";
import { fixturesReadyForDate } from "../fixtures/fixturesReady";
import { provisionalKnockoutDates } from "../fixtures/estimateKnockoutPhaseDates";
import { matchDaysForCompetition } from "../fixtures/matchDaysForCompetition";
import { CupDrawPanel } from "../components/CupDrawPanel";
import { HistoryScreen } from "./HistoryScreen";
import { ContinentScreen, continentTitle, type ContinentTab } from "./ContinentScreen";
import { StandingZoneLegend, StandingZoneMarker } from "../components/StandingZoneLegend";
import { standingZones } from "../league/standingZones";
import type { RankingView } from "./ContinentalRankingScreen";
import { countryNameForCode } from "../components/ClubCountryFlag";
import type { LeagueContinentKey } from "../league/competitionScope";
import { LeagueRulesPanel } from "./LeagueRulesPanel";
import { MatchDateRail } from "../widgets/MatchDateRail";
import { getCompetitionGroupEntries } from "../widgets/catalog/GroupSelector";
import { FixtureGrid } from "../widgets/FixtureGrid";
import { Widget } from "../widgets/Widget";
import type { CompetitionView, FixtureView, SeasonView, StandingView } from "../worker/messages";

interface LeagueScreenProps {
  season: SeasonView;
  sub: LeagueSubId;
  onSub: (id: LeagueSubId) => void;
  selectedCompetitionId: string | null;
  onSelectCompetition: (id: string) => void;
  /** All fixtures for the active competition (played + upcoming). */
  competitionFixtures: FixtureView[];
  campaignEnded: boolean;
  onOpenClub: (clubId: string) => void;
  onBrowseDate?: (iso: string) => void;
  onWatchCupDraw?: () => void;
}

const ALL_SUB_KEYS: { id: LeagueSubId; key: string }[] = [
  { id: "table", key: "desktop.league.table" },
  { id: "matches", key: "desktop.league.matches" },
  { id: "history", key: "desktop.league.history" },
  { id: "rules", key: "desktop.league.rules" },
];

export function LeagueScreen({
  season,
  sub,
  onSub,
  selectedCompetitionId,
  onSelectCompetition,
  competitionFixtures,
  campaignEnded,
  onOpenClub,
  onBrowseDate,
  onWatchCupDraw,
}: LeagueScreenProps) {
  const { t, locale } = useLocale();
  const matchesListRef = useRef<HTMLDivElement | null>(null);
  const groupTablesRef = useRef<HTMLDivElement | null>(null);
  const [selectedMatchDate, setSelectedMatchDate] = useState<string | null>(null);
  const [dateAnchor, setDateAnchor] = useState(season.currentDate);

  if (season.currentDate !== dateAnchor) {
    setDateAnchor(season.currentDate);
    setSelectedMatchDate(null);
  }
  /** `"all"` shows every group; otherwise a group number string (`"1"`, `"2"`, …). */
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>("all");
  /** Last group jumped to while in `"all"` view (subtle highlight on the pill bar). */
  const [jumpedGroup, setJumpedGroup] = useState<string | null>(null);
  /** Last tab the user explicitly chose — survives forced switches on cups without a table. */
  const preferredSubRef = useRef<LeagueSubId>(sub);

  const activeCompetition =
    season.competitions.find((competition) => competition.id === selectedCompetitionId) ??
    season.competitions[0] ??
    null;

  // Group rows are stored under the parent competition, including when phase metadata is absent.
  const groupEntries = useMemo(() => {
    if (!activeCompetition) return [];
    return getCompetitionGroupEntries(season, activeCompetition.id);
  }, [activeCompetition, season]);

  const hasGroupStage = groupEntries.length > 0;

  const groupCompetitionIds = useMemo(() => groupEntries.map((entry) => entry.id), [groupEntries]);

  const groupLabelByNumber = useMemo(
    () =>
      new Map(
        groupEntries.map((entry) => [
          entry.number,
          entry.label ?? t("desktop.league.groupLabel", { group: entry.number }),
        ]),
      ),
    [groupEntries, t],
  );

  // Managed club's group number in this competition (if any), for a quick "My group" shortcut.
  const managedGroupNumber = useMemo(() => {
    const clubId = season.managedClubId;
    if (!clubId || groupEntries.length === 0) return null;
    for (const entry of groupEntries) {
      const rows = season.standingsByCompetitionId[entry.id] ?? [];
      if (rows.some((row) => row.participantId === clubId)) return entry.number;
    }
    return null;
  }, [groupEntries, season.managedClubId, season.standingsByCompetitionId]);

  const visibleGroupEntries = useMemo(() => {
    if (selectedGroupFilter === "all") return groupEntries;
    const filtered = groupEntries.filter((entry) => entry.number === selectedGroupFilter);
    return filtered.length > 0 ? filtered : groupEntries;
  }, [groupEntries, selectedGroupFilter]);

  // For group stage: use first group's standings as fallback for tableRows
  // For regular leagues: use base competition standings
  const tableRows = useMemo(() => {
    if (hasGroupStage && groupCompetitionIds.length > 0) {
      const firstGroupId = groupCompetitionIds[0];
      if (firstGroupId) {
        return season.standingsByCompetitionId[firstGroupId] ?? [];
      }
    }
    if (activeCompetition) {
      const baseRows = season.standingsByCompetitionId[activeCompetition.id];
      if (baseRows && baseRows.some((r) => r.played > 0)) {
        return baseRows;
      }
      const firstPhase = activeCompetition.calendar?.phases
        ? [...activeCompetition.calendar.phases].sort((a, b) => a.order - b.order)[0]
        : undefined;
      if (firstPhase && firstPhase.format !== "groups") {
        const phaseRows =
          season.standingsByCompetitionId[`${activeCompetition.id}__PHASE__${firstPhase.name}`];
        if (phaseRows) return phaseRows;
      }
      return baseRows ?? [];
    }
    return season.standings;
  }, [
    hasGroupStage,
    groupCompetitionIds,
    activeCompetition?.id,
    season.standingsByCompetitionId,
    season.standings,
  ]);

  const showTable = activeCompetition?.kind === "roundRobin" || hasGroupStage;
  const subKeys = showTable ? ALL_SUB_KEYS : ALL_SUB_KEYS.filter((item) => item.id !== "table");
  const identity = useMemo(
    () => (activeCompetition ? competitionIdentity(activeCompetition) : null),
    [activeCompetition],
  );
  const scopedCompetitions = useMemo(() => {
    if (!activeCompetition) return season.competitions;
    return competitionsForScope(season.competitions, scopeForCompetition(activeCompetition));
  }, [activeCompetition, season.competitions]);
  const [viewScope, setViewScope] = useState<LeagueScope | null>(null);
  const [continentOverview, setContinentOverview] = useState<LeagueContinentKey | null>(null);
  const [continentTab, setContinentTab] = useState<ContinentTab>("structure");
  const [rankingView, setRankingView] = useState<RankingView>("nations");
  const [rankingNationFilter, setRankingNationFilter] = useState("all");
  const continentRankingAvailable = continentOverview === "SA";
  const activeContinentTab = continentRankingAvailable ? continentTab : "structure";
  const showRankingNationFilter =
    continentOverview !== null &&
    activeContinentTab === "ranking" &&
    rankingView === "clubs" &&
    Boolean(season.coefficientRanking);

  function selectCompetition(id: string) {
    setContinentOverview(null);
    onSelectCompetition(id);
  }

  const selectedCompetitionRef = useRef(selectedCompetitionId);
  useEffect(() => {
    if (selectedCompetitionRef.current !== selectedCompetitionId) {
      selectedCompetitionRef.current = selectedCompetitionId;
      setContinentOverview(null);
    }
  }, [selectedCompetitionId]);
  const resolvedViewScope = useMemo(() => {
    if (!activeCompetition) return null;
    if (viewScope && competitionBelongsToScope(activeCompetition, viewScope)) return viewScope;
    return scopeForCompetition(activeCompetition);
  }, [activeCompetition, viewScope]);
  const competitionIndex = activeCompetition
    ? scopedCompetitions.findIndex((competition) => competition.id === activeCompetition.id)
    : -1;
  const divisionByClubId = useMemo(() => clubDivisionById(season), [season]);
  const showDivisionBadges = activeCompetition?.kind === "knockout";
  const groupZones = useMemo(
    () =>
      standingZones(
        season,
        activeCompetition,
        Math.max(
          0,
          ...groupCompetitionIds.map((id) => season.standingsByCompetitionId[id]?.length ?? 0),
        ),
        { groupStage: true },
      ),
    [season, activeCompetition, groupCompetitionIds],
  );
  const leagueZones = useMemo(
    () => standingZones(season, activeCompetition, tableRows.length),
    [season, activeCompetition, tableRows.length],
  );
  const continentalCompetition = Boolean(
    activeCompetition?.pyramidId?.trim().toLowerCase().startsWith("continental:"),
  );
  const themeStyle = identity
    ? ({
        "--league-primary": identity.primary,
        "--league-secondary": identity.secondary,
        "--league-accent": identity.accent,
      } as CSSProperties)
    : undefined;

  const filteredCompetitionFixtures = useMemo(() => {
    if (!hasGroupStage || selectedGroupFilter === "all") return competitionFixtures;
    const suffix = `__GROUP__${selectedGroupFilter}`;
    return competitionFixtures.filter((fixture) => fixture.competitionId.endsWith(suffix));
  }, [competitionFixtures, hasGroupStage, selectedGroupFilter]);

  const sortedFixtures = useMemo(
    () =>
      [...filteredCompetitionFixtures].sort(
        (a, b) =>
          (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") ||
          a.round - b.round ||
          a.id.localeCompare(b.id),
      ),
    [filteredCompetitionFixtures],
  );

  const calendarDays = useMemo(
    () =>
      buildCalendarDays({
        fixtures: sortedFixtures,
        matchDays: matchDaysForCompetition(season.fixtureDays, activeCompetition?.id ?? null),
        currentDate: season.currentDate,
        provisionalDates: activeCompetition
          ? provisionalKnockoutDates(activeCompetition, season.currentDate)
          : [],
        drawDates: (season.drawDays ?? [])
          .filter((draw) => !activeCompetition || draw.competitionId === activeCompetition.id)
          .map((draw) => draw.date),
      }),
    [activeCompetition, season.currentDate, season.drawDays, season.fixtureDays, sortedFixtures],
  );

  const selectedDate = resolveSelectedCalendarDate(
    calendarDays,
    selectedMatchDate,
    season.currentDate,
  );

  const dayFixtures = useMemo(
    () =>
      selectedDate ? sortedFixtures.filter((fixture) => fixture.scheduledOn === selectedDate) : [],
    [selectedDate, sortedFixtures],
  );
  const dayDraws = useMemo(
    () =>
      (season.drawDays ?? []).filter(
        (draw) =>
          draw.date === selectedDate &&
          (!activeCompetition || draw.competitionId === activeCompetition.id),
      ),
    [activeCompetition, season.drawDays, selectedDate],
  );

  const selectedDay = calendarDays.find((day) => day.iso === selectedDate) ?? null;
  const fixturesPending = Boolean(
    selectedDate &&
    selectedDay &&
    !selectedDay.provisional &&
    selectedDay.count > 0 &&
    !fixturesReadyForDate(season, selectedDate),
  );

  function selectSub(id: LeagueSubId) {
    preferredSubRef.current = id;
    onSub(id);
  }

  // On competition change: restore the user's preferred tab when possible.
  // Auto-switching away from "table" on a cup does not overwrite that preference.
  useEffect(() => {
    setSelectedMatchDate(null);
    setSelectedGroupFilter("all");
    setJumpedGroup(null);
    if (!showTable) {
      if (sub === "table") onSub("matches");
      return;
    }
    const preferred = preferredSubRef.current;
    if (preferred !== sub) onSub(preferred);
  }, [activeCompetition?.id]);

  function jumpToGroup(groupNumber: string) {
    setJumpedGroup(groupNumber);
    if (selectedGroupFilter !== "all") {
      setSelectedGroupFilter(groupNumber);
      return;
    }
    if (sub === "table") {
      const container = groupTablesRef.current;
      if (!container) return;
      const target = container.querySelector<HTMLElement>(`[data-group-section="${groupNumber}"]`);
      if (!target) return;
      const top =
        target.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop;
      container.scrollTo({ top, behavior: "smooth" });
      return;
    }
    const listEl = matchesListRef.current;
    if (!listEl) return;
    const target = listEl.querySelector<HTMLElement>(`[data-fixture-group="${groupNumber}"]`);
    if (!target) return;
    const top =
      target.getBoundingClientRect().top - listEl.getBoundingClientRect().top + listEl.scrollTop;
    listEl.scrollTo({ top, behavior: "smooth" });
  }

  function applyGroupFilter(value: string) {
    setSelectedGroupFilter(value);
    setJumpedGroup(value === "all" ? null : value);
  }

  function selectMatchDate(iso: string) {
    setSelectedMatchDate(iso);
    onBrowseDate?.(iso);
  }

  /** Last completed matchday for this competition; otherwise today or the next date. */
  function focusDateForMatches(): string | null {
    return resolveLastPlayedCalendarDate(calendarDays, season.lastPlayedDate, season.currentDate);
  }

  // On matches open / competition switch, jump to the last completed round.
  useEffect(() => {
    if (sub !== "matches" || selectedMatchDate) return;
    const focus = focusDateForMatches();
    if (!focus) return;
    setSelectedMatchDate(focus);
    onBrowseDate?.(focus);
  }, [sub, activeCompetition?.id, calendarDays, selectedMatchDate]);

  return (
    <div
      className={`screen league-screen${identity ? " league-screen--themed" : ""}`}
      style={themeStyle}
    >
      {activeCompetition && identity ? (
        <header className="league-hero">
          <LeagueScopePicker
            season={season}
            activeCompetition={activeCompetition}
            viewScope={
              continentOverview
                ? { kind: "continent", continent: continentOverview }
                : (resolvedViewScope ?? scopeForCompetition(activeCompetition))
            }
            onSelectScope={(scope) => {
              setViewScope(scope);
              if (scope.kind !== "continent") setContinentOverview(null);
            }}
            onSelectCompetition={selectCompetition}
            onOpenContinent={setContinentOverview}
          />
          {continentOverview ? (
            <>
              <div className="league-hero-top">
                <div className="league-hero-main">
                  <div className="league-hero-meta">
                    <p className="league-hero-eyebrow muted">
                      {t("desktop.league.scopeContinent")}
                    </p>
                    <h2 className="league-hero-name">{continentTitle(continentOverview, t)}</h2>
                  </div>
                </div>
              </div>
              <div className="league-hero-bottom">
                <div
                  className="sub-nav hero-sub-nav league-sub-nav"
                  role="tablist"
                  aria-label={continentTitle(continentOverview, t)}
                >
                  <button
                    type="button"
                    className="tab"
                    role="tab"
                    aria-selected={activeContinentTab === "structure"}
                    onClick={() => setContinentTab("structure")}
                  >
                    {t("desktop.league.structure")}
                  </button>
                  {continentRankingAvailable ? (
                    <button
                      type="button"
                      className="tab"
                      role="tab"
                      aria-selected={activeContinentTab === "ranking"}
                      onClick={() => setContinentTab("ranking")}
                    >
                      {t("desktop.league.ranking")}
                    </button>
                  ) : null}
                </div>
                {showRankingNationFilter && season.coefficientRanking ? (
                  <div className="league-hero-picker">
                    <span className="league-hero-picker-label muted">
                      {t("desktop.history.nation")}
                    </span>
                    <Select
                      id="continent-ranking-nation"
                      className="league-competition-select"
                      value={rankingNationFilter}
                      options={[
                        { value: "all", label: t("desktop.history.allNations") },
                        ...season.coefficientRanking.nations.map((row) => ({
                          value: row.nation,
                          label: countryNameForCode(row.nation),
                        })),
                      ]}
                      onChange={setRankingNationFilter}
                      aria-label={t("desktop.history.nation")}
                    />
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div className="league-hero-top">
                <div className="league-hero-main">
                  <CompetitionMark
                    competition={activeCompetition}
                    size="lg"
                    className="league-hero-mark"
                  />
                  <div className="league-hero-meta">
                    <p className="league-hero-eyebrow muted">
                      {competitionEyebrow(activeCompetition, t)}
                    </p>
                    <h2 className="league-hero-name">{activeCompetition.name}</h2>
                    <ReputationStars reputation={activeCompetition.reputation} />
                    <div className="league-hero-extras">
                      <ClubColorChips
                        primary={identity.primary}
                        secondary={identity.secondary}
                        accent={identity.accent}
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="league-hero-bottom">
                <div
                  className="sub-nav hero-sub-nav league-sub-nav"
                  role="tablist"
                  aria-label={t("desktop.league.title")}
                >
                  {subKeys.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="tab"
                      role="tab"
                      aria-selected={sub === item.id}
                      onClick={() => selectSub(item.id)}
                    >
                      {t(item.key)}
                    </button>
                  ))}
                </div>
                {scopedCompetitions.length > 1 ? (
                  <div className="league-hero-picker">
                    <span className="league-hero-picker-label muted">
                      {t("desktop.league.competition")}
                    </span>
                    <div className="league-competition-switcher">
                      <div
                        className="league-competition-step"
                        role="group"
                        aria-label={t("desktop.league.competition")}
                      >
                        <button
                          type="button"
                          className="league-competition-step-btn"
                          disabled={competitionIndex <= 0}
                          onClick={() => {
                            const previous = scopedCompetitions[competitionIndex - 1];
                            if (previous) selectCompetition(previous.id);
                          }}
                          title={t("desktop.league.prevCompetition")}
                          aria-label={t("desktop.league.prevCompetition")}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="league-competition-step-btn"
                          disabled={
                            competitionIndex < 0 ||
                            competitionIndex >= scopedCompetitions.length - 1
                          }
                          onClick={() => {
                            const next = scopedCompetitions[competitionIndex + 1];
                            if (next) selectCompetition(next.id);
                          }}
                          title={t("desktop.league.nextCompetition")}
                          aria-label={t("desktop.league.nextCompetition")}
                        >
                          ▼
                        </button>
                      </div>
                      <Select
                        id="league-competition"
                        className="league-competition-select"
                        value={activeCompetition.id}
                        options={scopedCompetitions.map((competition) => ({
                          value: competition.id,
                          label: competition.name,
                        }))}
                        onChange={selectCompetition}
                        aria-label={t("desktop.league.competition")}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </header>
      ) : (
        <>
          <h2 className="screen-title">{t("desktop.league.title")}</h2>
          <div
            className="sub-nav league-sub-nav"
            role="tablist"
            aria-label={t("desktop.league.title")}
          >
            {subKeys.map((item) => (
              <button
                key={item.id}
                type="button"
                className="tab"
                role="tab"
                aria-selected={sub === item.id}
                onClick={() => selectSub(item.id)}
              >
                {t(item.key)}
              </button>
            ))}
          </div>
        </>
      )}

      {continentOverview ? (
        <div className="view-body continent-view">
          <ContinentScreen
            season={season}
            continent={continentOverview}
            tab={activeContinentTab}
            rankingView={rankingView}
            nationFilter={rankingNationFilter}
            onRankingView={setRankingView}
            onSelectCompetition={selectCompetition}
            onSelectCountry={(countryCode) => {
              setContinentOverview(null);
              setViewScope({ kind: "country", countryCode });
              const competition = defaultCompetitionForScope(season, {
                kind: "country",
                countryCode,
              });
              if (competition) onSelectCompetition(competition.id);
            }}
            onOpenClub={onOpenClub}
          />
        </div>
      ) : (
        <div className="view-body" key={`${sub}-${activeCompetition?.id ?? "all"}`}>
          {sub !== "rules" && sub !== "history" && hasGroupStage && groupEntries.length > 1 ? (
            <div className="group-stage-toolbar">
              <div className="group-stage-filter">
                <span className="group-stage-toolbar-label muted">
                  {t("desktop.league.filterGroup")}
                </span>
                <Select
                  id="league-group-filter"
                  className="group-stage-filter-select"
                  value={selectedGroupFilter}
                  onChange={applyGroupFilter}
                  aria-label={t("desktop.league.filterGroup")}
                  options={[
                    { value: "all", label: t("desktop.league.allGroups") },
                    ...groupEntries.map((entry) => ({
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
                      applyGroupFilter(
                        selectedGroupFilter === managedGroupNumber ? "all" : managedGroupNumber,
                      )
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
                    onClick={() => applyGroupFilter("all")}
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
                  {groupEntries.map((entry) => {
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
                        onClick={() => jumpToGroup(entry.number)}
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
          ) : null}

          {sub === "table" && showTable ? (
            <>
              {hasGroupStage && groupCompetitionIds.length > 0 ? (
                // Group stage: render a separate table for each visible group
                <>
                  <div className="group-stage-tables" ref={groupTablesRef}>
                    {visibleGroupEntries.map((entry) => {
                      const groupCompId = entry.id;
                      const groupNumber = entry.number;
                      const groupRows = season.standingsByCompetitionId[groupCompId] ?? [];
                      const groupLabel =
                        groupLabelByNumber.get(groupNumber) ??
                        t("desktop.league.groupLabel", { group: groupNumber });
                      const isSolo = selectedGroupFilter === groupNumber;
                      return (
                        <section
                          key={groupCompId}
                          className="group-table-section"
                          data-group-section={groupNumber}
                        >
                          <div className="group-table-header">
                            <h3 className="group-table-title">{groupLabel}</h3>
                            {groupEntries.length > 1 ? (
                              <button
                                type="button"
                                className="group-solo-btn"
                                onClick={() => applyGroupFilter(isSolo ? "all" : groupNumber)}
                              >
                                {isSolo
                                  ? t("desktop.league.showAllGroups")
                                  : t("desktop.league.onlyThisGroup")}
                              </button>
                            ) : null}
                          </div>
                          <div className="table-wrap">
                            <table className="table standings-table">
                              <colgroup>
                                <col className="col-pos" />
                                <col className="col-club" />
                                <col className="col-stat" />
                                <col className="col-stat" />
                                <col className="col-stat" />
                                <col className="col-stat" />
                                <col className="col-stat" />
                                <col className="col-stat" />
                                <col className="col-stat" />
                                <col className="col-pts" />
                              </colgroup>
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
                                {groupRows.map((row, index) => {
                                  const gd = row.scoreFor - row.scoreAgainst;
                                  const club = season.clubs.find(
                                    (item) => item.id === row.participantId,
                                  );
                                  return (
                                    <tr key={row.participantId}>
                                      <td className="standing-position">
                                        <StandingZoneMarker zone={groupZones[index]} />
                                        {index + 1}
                                      </td>
                                      <td>
                                        <ClubNameCell
                                          name={row.name}
                                          crest={club?.graphics?.crest}
                                          clubId={row.participantId}
                                          onOpenClub={onOpenClub}
                                          countryCode={
                                            continentalCompetition ? club?.nationId : undefined
                                          }
                                        />
                                      </td>
                                      <td>{row.played}</td>
                                      <td>{row.won}</td>
                                      <td>{row.drawn}</td>
                                      <td>{row.lost}</td>
                                      <td>{row.scoreFor}</td>
                                      <td>{row.scoreAgainst}</td>
                                      <td>{gd}</td>
                                      <td className="pts">{row.points}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </section>
                      );
                    })}
                  </div>
                  <StandingZoneLegend zones={groupZones} />
                </>
              ) : (
                // Regular league: single table (existing behavior)
                <>
                  <div className="table-wrap">
                    <table className="table standings-table">
                      <colgroup>
                        <col className="col-pos" />
                        <col className="col-club" />
                        <col className="col-stat" />
                        <col className="col-stat" />
                        <col className="col-stat" />
                        <col className="col-stat" />
                        <col className="col-stat" />
                        <col className="col-stat" />
                        <col className="col-stat" />
                        <col className="col-pts" />
                      </colgroup>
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
                        {tableRows.map((row: StandingView, index: number) => {
                          const gd = row.scoreFor - row.scoreAgainst;
                          const club = season.clubs.find((item) => item.id === row.participantId);
                          return (
                            <tr key={row.participantId}>
                              <td className="standing-position">
                                <StandingZoneMarker zone={leagueZones[index]} />
                                {index + 1}
                              </td>
                              <td>
                                <ClubNameCell
                                  name={row.name}
                                  crest={club?.graphics?.crest}
                                  clubId={row.participantId}
                                  onOpenClub={onOpenClub}
                                  countryCode={continentalCompetition ? club?.nationId : undefined}
                                />
                              </td>
                              <td>{row.played}</td>
                              <td>{row.won}</td>
                              <td>{row.drawn}</td>
                              <td>{row.lost}</td>
                              <td>{row.scoreFor}</td>
                              <td>{row.scoreAgainst}</td>
                              <td>{gd}</td>
                              <td className="pts">{row.points}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <StandingZoneLegend zones={leagueZones} />
                </>
              )}
            </>
          ) : null}

          {sub === "rules" && activeCompetition ? (
            <LeagueRulesPanel competition={activeCompetition} />
          ) : null}

          {sub === "history" ? (
            <HistoryScreen
              season={season}
              competitionId={activeCompetition?.id ?? null}
              onOpenClub={onOpenClub}
            />
          ) : null}

          {sub === "matches" ? (
            <Widget
              id="league.matches"
              className="league-matches-widget"
              title={t("desktop.league.matches")}
              hideHeader
              state={calendarDays.length === 0 ? "empty" : "normal"}
              emptyMessage={
                campaignEnded
                  ? t("desktop.league.seasonFinishedFixtures")
                  : t("desktop.fixtureGrid.empty")
              }
            >
              <div className="match-calendar-layout">
                <MatchDateRail
                  days={calendarDays}
                  selectedDate={selectedDate}
                  onSelectDate={selectMatchDate}
                />
                <div className="match-calendar-main">
                  <header className="match-calendar-heading">
                    <h3 className="widget-title">{t("desktop.league.matches")}</h3>
                    <p className="meta">
                      {selectedDate === season.currentDate
                        ? t("desktop.todayFixtures", {
                            date: formatFixtureDate(selectedDate, locale),
                          })
                        : t("desktop.fixturesOnDate", {
                            date: formatFixtureDate(selectedDate ?? undefined, locale),
                          })}
                    </p>
                  </header>
                  <div
                    className="league-matches-list"
                    ref={matchesListRef}
                    aria-busy={fixturesPending}
                  >
                    {fixturesPending ? (
                      <p className="empty">{t("desktop.fixtureGrid.loading")}</p>
                    ) : dayDraws.length > 0 && dayFixtures.length === 0 ? (
                      <CupDrawPanel draws={dayDraws} onWatch={onWatchCupDraw} />
                    ) : dayFixtures.length === 0 ? (
                      <p className="empty">
                        {selectedDay?.provisional
                          ? t("desktop.calendar.provisionalEmpty")
                          : t("desktop.fixtureGrid.empty")}
                      </p>
                    ) : (
                      <FixtureGrid
                        fixtures={dayFixtures}
                        clubs={season.clubs}
                        groupBy="round"
                        showScores
                        competitionKindById={Object.fromEntries(
                          season.competitions.map((competition) => [
                            competition.id,
                            competition.kind,
                          ]),
                        )}
                        fieldSizeByCompetitionId={competitionFieldSizes(season.competitions)}
                        competitionById={Object.fromEntries(
                          season.competitions.map((competition) => [competition.id, competition]),
                        )}
                        onOpenClub={onOpenClub}
                        {...(showDivisionBadges ? { divisionByClubId } : {})}
                      />
                    )}
                  </div>
                </div>
              </div>
            </Widget>
          ) : null}
        </div>
      )}
    </div>
  );
}

function competitionEyebrow(
  competition: CompetitionView,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (competition.kind === "knockout") return t("desktop.league.kindCup");
  if (competition.tier !== undefined) {
    return `${t("desktop.league.kindLeague")} · ${t("desktop.league.tierLabel", {
      tier: competition.tier,
    })}`;
  }
  return t("desktop.league.kindLeague");
}
