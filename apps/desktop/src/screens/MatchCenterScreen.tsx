// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState, type CSSProperties } from "react";
import {
  baseCompetitionIdOf,
  FOOTBALL_BENCH_SIZE,
  isFixtureOfCompetition,
} from "@stadion-engine/football";
import { ClubColorChips } from "../components/ClubCrest";
import { FixtureDateStack } from "../components/FixtureDateStack";
import { HeroTacticsMark } from "../components/HeroTacticsMark";
import { OpponentScoutPanel } from "../components/OpponentScoutPanel";
import { ReputationStars } from "../components/ReputationStars";
import { ScreenHelp } from "../components/ScreenHelp";
import {
  SquadRoleDialog,
  type SquadRole,
  type SquadRoleEditTarget,
} from "../components/SquadRoleDialog";
import { TacticsBoard } from "../components/TacticsBoard";
import { estimateKnockoutPhaseDates } from "../fixtures/estimateKnockoutPhaseDates";
import { useLocale } from "../i18n/LocaleProvider";
import { CalendarStrip } from "../widgets/CalendarStrip";
import { FixtureGrid } from "../widgets/FixtureGrid";
import type {
  ClubView,
  CompetitionView,
  FixtureView,
  LineupSlotView,
  SeasonView,
  SquadPlayerView,
} from "../worker/messages";

type MatchTabId = "fixtures" | "prep" | "scout";

const MATCH_TABS: { id: MatchTabId; key: string }[] = [
  { id: "fixtures", key: "desktop.match.fixtures" },
  { id: "prep", key: "desktop.match.prep" },
  { id: "scout", key: "desktop.match.prepViewOpponent" },
];

type SquadRow = SquadPlayerView & { role: SquadRole; slotPosition?: string };

interface MatchCenterScreenProps {
  season: SeasonView;
  nextFixtures: FixtureView[];
  selectedFixtureId: string | null;
  onSelectFixture: (id: string) => void;
  strategyByClubId: Record<string, string>;
  managedClubId?: string | null;
  focusedClub: ClubView | null;
  busy: boolean;
  onSetTactics: (
    clubId: string,
    strategyId: string,
    tactics: {
      mentality: number;
      pressing: number;
      defensiveLine: number;
      width: number;
      verticalSpread: number;
    },
  ) => void;
  onSetMatchdaySquad: (clubId: string, slots: LineupSlotView[], benchAthleteIds: string[]) => void;
  strategyId: string;
  onOpenClub: (clubId: string) => void;
  onBrowseDate?: (iso: string) => void;
}

export function MatchCenterScreen({
  season,
  nextFixtures,
  selectedFixtureId,
  onSelectFixture,
  strategyByClubId,
  managedClubId,
  focusedClub,
  busy,
  onSetTactics,
  onSetMatchdaySquad,
  strategyId,
  onOpenClub,
  onBrowseDate,
}: MatchCenterScreenProps) {
  const { t, locale } = useLocale();
  const [tab, setTab] = useState<MatchTabId>("fixtures");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [roleEdit, setRoleEdit] = useState<SquadRoleEditTarget | null>(null);

  const day = selectedDate ?? season.currentDate;

  const competitionKindById = useMemo(() => {
    const map: Record<string, (typeof season.competitions)[number]["kind"]> = {};
    for (const competition of season.competitions) {
      map[competition.id] = competition.kind;
    }
    return map;
  }, [season.competitions]);

  /** Competitions the managed club is entered in (includes cup byes with no fixture yet). */
  const clubCompetitions = useMemo((): CompetitionView[] => {
    if (!managedClubId) return season.competitions;
    const listed = season.competitions.filter((competition) =>
      competition.participantIds.includes(managedClubId),
    );
    return listed.length > 0 ? listed : season.competitions;
  }, [managedClubId, season.competitions]);

  const clubCompetitionIds = useMemo(
    () => new Set(clubCompetitions.map((competition) => competition.id)),
    [clubCompetitions],
  );

  const calendarBlocks = useMemo(() => {
    return clubCompetitions.map((competition) => {
      const fixtures = season.fixtures.filter((fixture) =>
        isFixtureOfCompetition(fixture.competitionId, competition.id),
      );
      const configuredRounds = competition.calendar?.phases?.length;
      const provisionalDates =
        competition.kind === "knockout"
          ? estimateKnockoutPhaseDates(
              fixtures,
              season.currentDate,
              configuredRounds && configuredRounds > 0
                ? Math.pow(2, configuredRounds)
                : competition.participantIds.length,
            )
          : [];
      return { competition, fixtures, provisionalDates };
    });
  }, [clubCompetitions, season.currentDate, season.fixtures]);

  const filtered = useMemo(
    () =>
      season.fixtures.filter(
        (fixture) =>
          fixture.scheduledOn === day &&
          clubCompetitionIds.has(baseCompetitionIdOf(fixture.competitionId)),
      ),
    [season.fixtures, day, clubCompetitionIds],
  );

  const selected =
    filtered.find((fixture) => fixture.id === selectedFixtureId) ??
    filtered[0] ??
    nextFixtures[0] ??
    null;

  const prepClub = managedClubId
    ? (season.clubs.find((club) => club.id === managedClubId) ?? null)
    : null;
  const themeClub =
    (managedClubId ? season.clubs.find((club) => club.id === managedClubId) : null) ?? focusedClub;
  const prepStrategyId = managedClubId
    ? (strategyByClubId[managedClubId] ?? prepClub?.strategyId ?? strategyId)
    : strategyId;

  const prepFixture = useMemo(() => {
    if (!managedClubId) return null;
    const upcoming = season.fixtures
      .filter(
        (fixture) =>
          fixture.homeScore === null &&
          (fixture.homeId === managedClubId || fixture.awayId === managedClubId) &&
          (fixture.scheduledOn === undefined || fixture.scheduledOn >= season.currentDate),
      )
      .sort(
        (a, b) => (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") || a.round - b.round,
      );
    return upcoming[0] ?? null;
  }, [managedClubId, season.currentDate, season.fixtures]);

  const prepHomeClub = prepFixture
    ? (season.clubs.find((club) => club.id === prepFixture.homeId) ?? null)
    : null;
  const prepAwayClub = prepFixture
    ? (season.clubs.find((club) => club.id === prepFixture.awayId) ?? null)
    : null;
  const opponentClub =
    prepFixture && managedClubId
      ? prepFixture.homeId === managedClubId
        ? prepAwayClub
        : prepHomeClub
      : null;
  const managedIsHome = Boolean(
    prepFixture && managedClubId && prepFixture.homeId === managedClubId,
  );

  const squadRows = useMemo((): SquadRow[] => {
    if (!prepClub) return [];
    const byId = new Map(prepClub.squad.map((player) => [player.athleteId, player]));
    const startingIds = new Set(
      prepClub.preferredLineup.map((slot) => slot.athleteId).filter((id) => Boolean(id)),
    );
    const benchIds = new Set(prepClub.preferredBench);
    const starters: SquadRow[] = prepClub.preferredLineup.flatMap((slot) => {
      const player = byId.get(slot.athleteId);
      if (!player) return [];
      return [{ ...player, role: "starter" as const, slotPosition: slot.position }];
    });
    const bench: SquadRow[] = prepClub.preferredBench.flatMap((athleteId) => {
      if (startingIds.has(athleteId)) return [];
      const player = byId.get(athleteId);
      if (!player) return [];
      return [{ ...player, role: "bench" as const }];
    });
    const reserves: SquadRow[] = prepClub.squad
      .filter((player) => !startingIds.has(player.athleteId) && !benchIds.has(player.athleteId))
      .sort(
        (a, b) =>
          b.currentAbility - a.currentAbility ||
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      )
      .map((player) => ({ ...player, role: "reserve" as const }));
    return [...starters, ...bench, ...reserves];
  }, [prepClub]);

  const starterPlayers = useMemo(
    () => squadRows.filter((row) => row.role === "starter"),
    [squadRows],
  );
  const benchPlayers = useMemo(() => squadRows.filter((row) => row.role === "bench"), [squadRows]);
  const fillXiCandidates = useMemo(
    () => squadRows.filter((row) => row.role !== "starter"),
    [squadRows],
  );

  function applyRoleChange(result: { role: SquadRole; replaceAthleteId?: string }) {
    if (!prepClub || !managedClubId || !roleEdit) return;

    const playerId = roleEdit.athleteId;
    const fromRole = roleEdit.role;
    const toRole = result.role;
    if (fromRole === toRole) {
      setRoleEdit(null);
      return;
    }

    const lineup: LineupSlotView[] = prepClub.preferredLineup.map((slot) => ({ ...slot }));
    let bench = prepClub.preferredBench.filter(
      (id) => !lineup.some((slot) => slot.athleteId === id),
    );

    const removeFromBench = (id: string) => {
      bench = bench.filter((athleteId) => athleteId !== id);
    };

    if (toRole === "starter") {
      const outId = result.replaceAthleteId;
      if (!outId) return;
      const slotIndex = lineup.findIndex((slot) => slot.athleteId === outId);
      if (slotIndex < 0) return;
      const slot = lineup[slotIndex]!;
      lineup[slotIndex] = { athleteId: playerId, position: slot.position };
      removeFromBench(playerId);
      if (fromRole === "bench") {
        removeFromBench(outId);
        bench.push(outId);
      }
    } else if (toRole === "bench") {
      if (fromRole === "starter") {
        const promoteId = result.replaceAthleteId;
        if (!promoteId) return;
        const slotIndex = lineup.findIndex((slot) => slot.athleteId === playerId);
        if (slotIndex < 0) return;
        const slot = lineup[slotIndex]!;
        lineup[slotIndex] = { athleteId: promoteId, position: slot.position };
        removeFromBench(promoteId);
      } else if (bench.length >= FOOTBALL_BENCH_SIZE) {
        const outBench = result.replaceAthleteId;
        if (!outBench) return;
        removeFromBench(outBench);
      }
      removeFromBench(playerId);
      if (bench.length < FOOTBALL_BENCH_SIZE) bench.push(playerId);
    } else if (fromRole === "starter") {
      const promoteId = result.replaceAthleteId;
      if (!promoteId) return;
      const slotIndex = lineup.findIndex((slot) => slot.athleteId === playerId);
      if (slotIndex < 0) return;
      const slot = lineup[slotIndex]!;
      lineup[slotIndex] = { athleteId: promoteId, position: slot.position };
      removeFromBench(promoteId);
      removeFromBench(playerId);
    } else {
      removeFromBench(playerId);
    }

    const startingIds = new Set(lineup.map((slot) => slot.athleteId).filter((id) => Boolean(id)));
    bench = bench.filter((id) => !startingIds.has(id)).slice(0, FOOTBALL_BENCH_SIZE);

    setRoleEdit(null);
    onSetMatchdaySquad(managedClubId, lineup, bench);
  }

  const dayIsProvisional = calendarBlocks.some((block) => block.provisionalDates.includes(day));
  const emptyMessage =
    season.fixtures.length === 0
      ? t("desktop.match.noFixtures")
      : dayIsProvisional
        ? t("desktop.calendar.provisionalEmpty")
        : t("desktop.match.noFixturesOnDay", { date: day });
  const dayMeta =
    day === season.currentDate
      ? t("desktop.todayFixtures", { date: day })
      : t("desktop.fixturesOnDate", { date: day });

  const themeStyle = themeClub
    ? ({
        "--club-primary": themeClub.graphics.primary,
        "--club-secondary": themeClub.graphics.secondary,
        "--club-accent": themeClub.graphics.accent,
      } as CSSProperties)
    : undefined;

  const helpTips =
    tab === "prep"
      ? [t("desktop.match.prepHint"), t("desktop.club.tacticsPickHint")]
      : tab === "scout"
        ? [
            t("desktop.match.scoutHint"),
            t("desktop.match.tacticsEstimateHint"),
            `${t("desktop.match.possibleLineup")} · ${t("desktop.match.probableFormationLabel")} · ${t("desktop.match.probableApproachLabel")}`,
          ]
        : [t("desktop.help.match"), t("desktop.match.prepHint")];

  const prepFixtureMeta =
    prepFixture && prepHomeClub && prepAwayClub ? (
      <div className="match-prep-tabs-meta">
        {prepFixture.scheduledOn ? (
          <FixtureDateStack iso={prepFixture.scheduledOn} locale={locale} />
        ) : null}
        <p className="meta match-prep-tabs-meta-text">
          <span className="muted">{t("desktop.match.preparingFor")}</span>
          {" · "}
          <button type="button" className="linkish" onClick={() => onOpenClub(prepHomeClub.id)}>
            {prepHomeClub.name}
          </button>
          {" vs "}
          <button type="button" className="linkish" onClick={() => onOpenClub(prepAwayClub.id)}>
            {prepAwayClub.name}
          </button>
          {" · "}
          {managedIsHome ? t("desktop.match.venueHome") : t("desktop.match.venueAway")}
        </p>
      </div>
    ) : null;

  return (
    <div
      className={`screen match-screen${themeClub ? " match-screen--themed" : ""}`}
      style={themeStyle}
    >
      <header className="match-hero">
        <ScreenHelp className="hero-help-btn" title={t("desktop.match.title")} tips={helpTips} />
        <div className="match-hero-top">
          <div className="match-hero-main">
            {themeClub ? (
              <HeroTacticsMark
                lineup={themeClub.preferredLineup}
                tactics={themeClub.tacticsAxes}
                label={t("desktop.club.tactics")}
              />
            ) : null}
            <div className="match-hero-meta">
              <p className="match-hero-eyebrow muted">
                {themeClub?.name ?? t("desktop.nav.match")}
              </p>
              <h2 className="match-hero-name">{t("desktop.match.title")}</h2>
              {themeClub ? <ReputationStars reputation={themeClub.reputation} /> : null}
              <div className="match-hero-extras">
                {themeClub ? (
                  <ClubColorChips
                    primary={themeClub.graphics.primary}
                    secondary={themeClub.graphics.secondary}
                    accent={themeClub.graphics.accent}
                  />
                ) : null}
                <p className="meta match-hero-status">
                  {dayMeta}
                  {" · "}
                  {t("desktop.match.preview", {
                    round: season.nextRound,
                    total: season.totalRounds,
                  })}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div className="match-hero-bottom">
          <div
            className="sub-nav hero-sub-nav match-sub-nav"
            role="tablist"
            aria-label={t("desktop.match.title")}
          >
            {MATCH_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="tab"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
              >
                {t(item.key)}
              </button>
            ))}
          </div>
          {prepFixtureMeta}
        </div>
      </header>

      <div className="match-view-body">
        {tab === "fixtures" ? (
          <section className="match-fixtures-panel" aria-label={t("desktop.match.fixtures")}>
            <div className="match-calendars" aria-label={t("desktop.calendar.clubTournaments")}>
              {calendarBlocks.map(({ competition, fixtures, provisionalDates }) => (
                <div key={competition.id} className="match-calendar-block">
                  <h3 className="match-calendar-title">{competition.name}</h3>
                  <CalendarStrip
                    fixtures={fixtures}
                    matchDays={season.fixtureDays
                      ?.filter((day) =>
                        day.competitionIds.some((id) => isFixtureOfCompetition(id, competition.id)),
                      )
                      .map((day) => ({
                        iso: day.date,
                        count: day.count,
                        competitions: day.competitionNames,
                      }))}
                    provisionalDates={provisionalDates}
                    currentDate={season.currentDate}
                    selectedDate={day}
                    onSelectDate={(iso) => {
                      setSelectedDate(iso);
                      onBrowseDate?.(iso);
                    }}
                    showAllDays
                    ariaLabel={competition.name}
                  />
                </div>
              ))}
            </div>
            {filtered.length === 0 ? (
              <p className="empty">{emptyMessage}</p>
            ) : (
              <FixtureGrid
                fixtures={filtered}
                clubs={season.clubs}
                selectedId={selected?.id ?? null}
                onSelect={onSelectFixture}
                groupBy="round"
                showScores
                competitionKindById={competitionKindById}
                onOpenClub={onOpenClub}
              />
            )}
          </section>
        ) : null}

        {tab === "prep" ? (
          <section className="match-prep-panel" aria-label={t("desktop.match.prep")}>
            {!prepClub || !managedClubId ? (
              <p className="empty">{t("desktop.match.prepUnavailable")}</p>
            ) : !prepFixture ? (
              <p className="empty">{t("desktop.match.noPrepFixture")}</p>
            ) : (
              <div className="match-prep-board">
                <TacticsBoard
                  lineup={prepClub.preferredLineup}
                  squad={prepClub.squad}
                  benchIds={prepClub.preferredBench}
                  strategyId={prepStrategyId}
                  editable={!busy}
                  busy={busy}
                  onSetTactics={(nextStrategy, tactics) =>
                    onSetTactics(managedClubId, nextStrategy, tactics)
                  }
                  tacticsAxes={prepClub.tacticsAxes}
                  onSetMatchdaySquad={(slots, nextBench) =>
                    onSetMatchdaySquad(managedClubId, slots, nextBench)
                  }
                  onOpenRole={setRoleEdit}
                />
              </div>
            )}
          </section>
        ) : null}

        {tab === "scout" ? (
          <section className="match-prep-panel" aria-label={t("desktop.match.prepViewOpponent")}>
            {!prepClub || !managedClubId ? (
              <p className="empty">{t("desktop.match.prepUnavailable")}</p>
            ) : !prepFixture || !opponentClub ? (
              <p className="empty">{t("desktop.match.scoutUnavailable")}</p>
            ) : (
              <OpponentScoutPanel opponent={opponentClub} fixture={prepFixture} />
            )}
          </section>
        ) : null}
      </div>

      <SquadRoleDialog
        open={Boolean(roleEdit)}
        player={roleEdit}
        starters={starterPlayers}
        bench={benchPlayers}
        fillXiCandidates={fillXiCandidates}
        onClose={() => setRoleEdit(null)}
        onApply={applyRoleChange}
      />
    </div>
  );
}
