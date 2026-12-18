// SPDX-License-Identifier: AGPL-3.0-or-later
import { isFixtureOfCompetition } from "@stadion-engine/football";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ClubColorChips } from "../components/ClubCrest";
import { ClubNameCell } from "../components/ClubNameCell";
import { ReputationStars } from "../components/ReputationStars";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { clubDivisionById } from "../league/clubDivision";
import { competitionIdentity } from "../league/competitionIdentity";
import type { LeagueSubId } from "../state/types";
import { formatFixtureDate } from "../state/types";
import { CalendarStrip } from "../widgets/CalendarStrip";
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
}

const ALL_SUB_KEYS: { id: LeagueSubId; key: string }[] = [
  { id: "table", key: "desktop.league.table" },
  { id: "matches", key: "desktop.league.matches" },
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
}: LeagueScreenProps) {
  const { t, locale } = useLocale();
  const matchesListRef = useRef<HTMLDivElement | null>(null);
  const groupTablesRef = useRef<HTMLDivElement | null>(null);
  const [selectedMatchDate, setSelectedMatchDate] = useState<string | null>(null);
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

  // Detect if the active competition has a group stage phase
  const hasGroupStage = useMemo(() => {
    if (!activeCompetition?.calendar?.phases) return false;
    return activeCompetition.calendar.phases.some(
      (phase) => phase.format === "groups" && phase.groupStage,
    );
  }, [activeCompetition]);

  // Find all group-specific entries for the active competition's group stage
  const groupEntries = useMemo(() => {
    if (!hasGroupStage || !activeCompetition) return [];
    return getCompetitionGroupEntries(season, activeCompetition.id);
  }, [hasGroupStage, activeCompetition, season]);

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
  const divisionByClubId = useMemo(() => clubDivisionById(season), [season]);
  const showDivisionBadges = activeCompetition?.kind === "knockout";
  const competitionIndex = activeCompetition
    ? season.competitions.findIndex((competition) => competition.id === activeCompetition.id)
    : -1;

  function stepCompetition(delta: number) {
    if (season.competitions.length < 2 || competitionIndex < 0) return;
    const next = season.competitions[competitionIndex + delta];
    if (next) onSelectCompetition(next.id);
  }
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

  const nextMatchDate =
    sortedFixtures.find(
      (fixture) =>
        fixture.homeScore === null &&
        fixture.scheduledOn !== undefined &&
        fixture.scheduledOn >= season.currentDate,
    )?.scheduledOn ?? season.currentDate;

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
    // Prefer the active/visible matchday's subgroup first; fallback to the first occurrence.
    const activeDayEl = selectedMatchDate
      ? listEl.querySelector<HTMLElement>(`[data-fixture-date="${selectedMatchDate}"]`)
      : null;
    const target =
      activeDayEl?.querySelector<HTMLElement>(`[data-fixture-group="${groupNumber}"]`) ??
      listEl.querySelector<HTMLElement>(`[data-fixture-group="${groupNumber}"]`);
    if (!target) return;
    const top =
      target.getBoundingClientRect().top - listEl.getBoundingClientRect().top + listEl.scrollTop;
    listEl.scrollTo({ top, behavior: "smooth" });
  }

  function applyGroupFilter(value: string) {
    setSelectedGroupFilter(value);
    setJumpedGroup(value === "all" ? null : value);
  }

  function scrollMatchesToDate(iso: string, behavior: ScrollBehavior = "smooth") {
    setSelectedMatchDate(iso);
    const root = matchesListRef.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>(`[data-fixture-date="${iso}"]`);
    if (!target) return;
    const top =
      target.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
    root.scrollTo({ top, behavior });
  }

  /** Last played round's matchday; if none yet, today or the next scheduled date. */
  function focusDateForMatches(): string | null {
    let lastPlayedRound = 0;
    for (const fixture of sortedFixtures) {
      if (fixture.homeScore !== null && fixture.round > lastPlayedRound) {
        lastPlayedRound = fixture.round;
      }
    }

    if (lastPlayedRound > 0) {
      const roundDates = [
        ...new Set(
          sortedFixtures
            .filter(
              (fixture) =>
                fixture.round === lastPlayedRound &&
                fixture.homeScore !== null &&
                typeof fixture.scheduledOn === "string",
            )
            .map((fixture) => fixture.scheduledOn!),
        ),
      ].sort();
      if (roundDates.length > 0) return roundDates[roundDates.length - 1]!;
    }

    const today = season.currentDate;
    if (sortedFixtures.some((fixture) => fixture.scheduledOn === today)) return today;

    const nextDates = [
      ...new Set(
        sortedFixtures
          .map((fixture) => fixture.scheduledOn)
          .filter((iso): iso is string => typeof iso === "string" && iso >= today),
      ),
    ].sort();
    return nextDates[0] ?? null;
  }

  // On matches open / competition switch, jump to the last completed round.
  useEffect(() => {
    if (sub !== "matches") return;
    const focus = focusDateForMatches();
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      scrollMatchesToDate(focus, "auto");
    });
    return () => cancelAnimationFrame(frame);
  }, [sub, activeCompetition?.id, sortedFixtures]);

  // Keep the calendar active day in sync with whichever date group is at the top of the list.
  useEffect(() => {
    if (sub !== "matches") return;
    const listEl = matchesListRef.current;
    if (!listEl) return;

    function syncActiveFromScroll() {
      const el = matchesListRef.current;
      if (!el) return;
      const groups = [...el.querySelectorAll<HTMLElement>("[data-fixture-date]")];
      if (groups.length === 0) return;
      const rootTop = el.getBoundingClientRect().top;
      let active = groups[0]!.dataset.fixtureDate ?? null;
      for (const group of groups) {
        const top = group.getBoundingClientRect().top - rootTop;
        if (top <= 12) {
          active = group.dataset.fixtureDate ?? active;
        } else {
          break;
        }
      }
      if (!active) return;
      setSelectedMatchDate((prev) => (prev === active ? prev : active));
    }

    listEl.addEventListener("scroll", syncActiveFromScroll, { passive: true });
    syncActiveFromScroll();
    return () => listEl.removeEventListener("scroll", syncActiveFromScroll);
  }, [sub, activeCompetition?.id, sortedFixtures]);

  // Pad the list so the last date can reach the top without overshooting into empty space.
  useEffect(() => {
    if (sub !== "matches") return;
    const listEl = matchesListRef.current;
    if (!listEl) return;

    function updateEndPad() {
      const el = matchesListRef.current;
      if (!el) return;
      const groups = el.querySelectorAll<HTMLElement>("[data-fixture-date]");
      const last = groups[groups.length - 1];
      if (!last) {
        el.style.setProperty("--league-matches-end-pad", "0px");
        return;
      }
      const pad = Math.max(0, el.clientHeight - last.offsetHeight);
      el.style.setProperty("--league-matches-end-pad", `${pad}px`);
    }

    updateEndPad();
    const observer = new ResizeObserver(updateEndPad);
    observer.observe(listEl);
    const grid = listEl.querySelector(".fixture-grid");
    if (grid) observer.observe(grid);
    return () => {
      observer.disconnect();
      listEl.style.removeProperty("--league-matches-end-pad");
    };
  }, [sub, activeCompetition?.id, sortedFixtures]);

  return (
    <div
      className={`screen league-screen${identity ? " league-screen--themed" : ""}`}
      style={themeStyle}
    >
      {activeCompetition && identity ? (
        <header className="league-hero">
          <div className="league-hero-top">
            <div className="league-hero-main">
              <span
                className="club-crest club-crest--lg league-hero-mark"
                role="img"
                aria-label={activeCompetition.name}
                dangerouslySetInnerHTML={{ __html: identity.crestMarkup }}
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
            {season.competitions.length > 1 ? (
              <div className="competition-picker league-hero-picker">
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
                      onClick={() => stepCompetition(-1)}
                      title={t("desktop.league.prevCompetition")}
                      aria-label={t("desktop.league.prevCompetition")}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className="league-competition-step-btn"
                      disabled={
                        competitionIndex < 0 || competitionIndex >= season.competitions.length - 1
                      }
                      onClick={() => stepCompetition(1)}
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
                    onChange={onSelectCompetition}
                    aria-label={t("desktop.league.competition")}
                    options={season.competitions.map((competition) => ({
                      value: competition.id,
                      label: competition.name,
                    }))}
                  />
                </div>
              </div>
            ) : null}
          </div>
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

      <div className="view-body" key={`${sub}-${activeCompetition?.id ?? "all"}`}>
        {hasGroupStage && groupEntries.length > 1 ? (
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
                                  <td>{index + 1}</td>
                                  <td>
                                    <ClubNameCell
                                      name={row.name}
                                      crest={club?.graphics?.crest}
                                      clubId={row.participantId}
                                      onOpenClub={onOpenClub}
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
            ) : (
              // Regular league: single table (existing behavior)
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
                          <td>{index + 1}</td>
                          <td>
                            <ClubNameCell
                              name={row.name}
                              crest={club?.graphics?.crest}
                              clubId={row.participantId}
                              onOpenClub={onOpenClub}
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
            )}
          </>
        ) : null}

        {sub === "matches" ? (
          <Widget
            id="league.matches"
            className="league-matches-widget"
            title={t("desktop.league.matches")}
            state={sortedFixtures.length === 0 ? "empty" : "normal"}
            emptyMessage={
              campaignEnded
                ? t("desktop.league.seasonFinishedFixtures")
                : t("desktop.fixtureGrid.empty")
            }
          >
            <p className="meta">
              {t("desktop.todayFixtures", { date: season.currentDate })}
              {" · "}
              {t("desktop.upcomingFixtures", {
                date: formatFixtureDate(nextMatchDate, locale),
              })}
            </p>
            <CalendarStrip
              fixtures={sortedFixtures}
              matchDays={season.fixtureDays
                ?.filter(
                  (day) =>
                    !activeCompetition ||
                    day.competitionIds.some((id) =>
                      isFixtureOfCompetition(id, activeCompetition.id),
                    ),
                )
                .map((day) => ({
                  iso: day.date,
                  count: day.count,
                  competitions: day.competitionNames,
                }))}
              currentDate={season.currentDate}
              selectedDate={selectedMatchDate}
              onSelectDate={(iso) => {
                scrollMatchesToDate(iso);
                onBrowseDate?.(iso);
              }}
              maxDays={12}
            />
            <div className="league-matches-list" ref={matchesListRef}>
              <FixtureGrid
                fixtures={sortedFixtures}
                clubs={season.clubs}
                groupBy="date"
                showScores
                showRoundWithDate
                competitionKindById={
                  activeCompetition
                    ? { [activeCompetition.id]: activeCompetition.kind }
                    : Object.fromEntries(season.competitions.map((c) => [c.id, c.kind]))
                }
                onOpenClub={onOpenClub}
                {...(showDivisionBadges ? { divisionByClubId } : {})}
              />
            </div>
          </Widget>
        ) : null}
      </div>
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
