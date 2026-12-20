// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { baseCompetitionIdOf, FOOTBALL_BENCH_SIZE } from "@stadion-engine/football";
import { ClubColorChips } from "../components/ClubCrest";
import { CupDrawPanel } from "../components/CupDrawPanel";
import { FixtureDateStack } from "../components/FixtureDateStack";
import { MatchFixtureDetail } from "../components/MatchFixtureDetail";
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
import {
  buildCalendarDays,
  mergeCalendarMatchDays,
  resolveLastPlayedCalendarDate,
  resolveSelectedCalendarDate,
} from "../fixtures/calendarDays";
import { matchDaysForCompetition } from "../fixtures/matchDaysForCompetition";
import {
  canLoadPreviousRound,
  fixtureDateAtScroll,
  loadedFixtureDates,
  matchCalendarIsos,
  mergeFixturesById,
  nextRoundQueryDate,
  roundScrollLoadIntent,
  userDidScrollUp,
} from "../fixtures/roundWindow";
import { useLocale } from "../i18n/LocaleProvider";
import { competitionFieldSizes } from "../fixtures/cupPhaseLabel";
import { clubDivisionById } from "../league/clubDivision";
import { rustQueryFixturesRound } from "../sim/rustSimBridge";
import { formatFixtureDate } from "../state/types";
import { MatchDateRail } from "../widgets/MatchDateRail";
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
  onWatchCupDraw?: () => void;
}

export function MatchCenterScreen({
  season,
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
  onWatchCupDraw,
}: MatchCenterScreenProps) {
  const { t, locale } = useLocale();
  const [tab, setTab] = useState<MatchTabId>("fixtures");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [pinnedFixtureId, setPinnedFixtureId] = useState<string | null>(null);
  const [dateAnchor, setDateAnchor] = useState(season.currentDate);
  const [roundFixtures, setRoundFixtures] = useState<FixtureView[]>([]);
  const [roundDate, setRoundDate] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [roleEdit, setRoleEdit] = useState<SquadRoleEditTarget | null>(null);
  const fixturesListRef = useRef<HTMLDivElement | null>(null);
  const roundFixturesRef = useRef<FixtureView[]>([]);
  const roundSeasonRef = useRef<string | null>(null);
  const queriedDatesRef = useRef(new Set<string>());
  const loadGenRef = useRef(0);
  const inflightRef = useRef(0);
  const skipListScrollRef = useRef(false);
  const dateFromListRef = useRef(false);
  const programmaticScrollRef = useRef(false);
  const pendingPrependRef = useRef<{ height: number; top: number } | null>(null);
  const calendarIsosRef = useRef<string[]>([]);
  const dayRef = useRef<string>("");
  const pinPlayedRoundRef = useRef(false);
  const navigatingRef = useRef(false);
  const userMovedListRef = useRef(false);
  const userScrolledUpRef = useRef(false);
  const lastScrollTopRef = useRef(0);
  const anchorDateRef = useRef<string | null>(null);
  const pointerOnListRef = useRef(false);
  const programmaticTimerRef = useRef<number | null>(null);
  const scrollFinishRef = useRef<(() => void) | null>(null);
  const scrollGenRef = useRef(0);
  const maybeLoadNeighborsRef = useRef<(mode: "prefetch" | "scroll") => void>(() => {});
  roundFixturesRef.current = roundFixtures;

  const competitionKindById = useMemo(() => {
    const map: Record<string, (typeof season.competitions)[number]["kind"]> = {};
    for (const competition of season.competitions) {
      map[competition.id] = competition.kind;
    }
    return map;
  }, [season.competitions]);
  const competitionById = useMemo(
    () =>
      Object.fromEntries(season.competitions.map((competition) => [competition.id, competition])),
    [season.competitions],
  );

  const divisionByClubId = useMemo(() => clubDivisionById(season), [season]);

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

  const calendarDays = useMemo(() => {
    const matchDays = mergeCalendarMatchDays(
      clubCompetitions.map((competition) =>
        matchDaysForCompetition(season.fixtureDays, competition.id),
      ),
    ).filter((day) => day.count > 0);
    return buildCalendarDays({
      fixtures: season.fixtures,
      matchDays,
      currentDate: season.currentDate,
      drawDates: (season.drawDays ?? [])
        .filter((draw) =>
          clubCompetitions.some(
            (competition) =>
              draw.competitionId === competition.id ||
              draw.competitionId.startsWith(`${competition.id}__`),
          ),
        )
        .map((draw) => draw.date),
    });
  }, [clubCompetitions, season.currentDate, season.drawDays, season.fixtureDays, season.fixtures]);

  const focusDate =
    resolveLastPlayedCalendarDate(calendarDays, season.lastPlayedDate, season.currentDate) ??
    season.currentDate;

  if (season.currentDate !== dateAnchor) {
    setDateAnchor(season.currentDate);
    setSelectedDate(focusDate);
    setPinnedFixtureId(null);
    pinPlayedRoundRef.current = true;
    navigatingRef.current = true;
    userMovedListRef.current = false;
    userScrolledUpRef.current = false;
    lastScrollTopRef.current = 0;
    anchorDateRef.current = focusDate;
    skipListScrollRef.current = false;
    dateFromListRef.current = false;
  }

  const day = resolveSelectedCalendarDate(calendarDays, selectedDate, focusDate) ?? focusDate;
  dayRef.current = day;
  calendarIsosRef.current = matchCalendarIsos(calendarDays);
  const seasonKey = `${season.currentDate}|${season.lastPlayedDate ?? ""}`;

  const loadRound = useCallback(
    async (date: string, mode: "replace" | "merge", prepend: boolean) => {
      const gen = loadGenRef.current;
      if (mode === "merge" && queriedDatesRef.current.has(date)) return;
      queriedDatesRef.current.add(date);
      inflightRef.current += 1;
      if (mode === "merge") setLoadingMore(true);
      try {
        const rows = await rustQueryFixturesRound(date);
        if (gen !== loadGenRef.current) return;
        if (prepend) {
          const list = fixturesListRef.current;
          if (list) {
            pendingPrependRef.current = { height: list.scrollHeight, top: list.scrollTop };
          }
        }
        setRoundFixtures((current) =>
          mode === "replace" ? mergeFixturesById([], rows) : mergeFixturesById(current, rows),
        );
      } catch {
        if (gen !== loadGenRef.current) return;
        if (mode === "replace") setRoundFixtures([]);
      } finally {
        if (gen === loadGenRef.current) {
          inflightRef.current = Math.max(0, inflightRef.current - 1);
          if (inflightRef.current === 0) setLoadingMore(false);
        }
      }
    },
    [],
  );

  const maybeLoadNeighbors = useCallback(
    (mode: "prefetch" | "scroll") => {
      const fixtures = roundFixturesRef.current;
      if (fixtures.length === 0) return;
      const list = fixturesListRef.current;
      const intent = list
        ? roundScrollLoadIntent({
            scrollTop: list.scrollTop,
            clientHeight: list.clientHeight,
            scrollHeight: list.scrollHeight,
          })
        : { next: true, previous: false };
      const loaded = loadedFixtureDates(fixtures);
      const wantNext = mode === "prefetch" || intent.next;
      const wantPrev = canLoadPreviousRound({
        navigating: navigatingRef.current,
        userMovedList: userMovedListRef.current,
        userScrolledUp: userScrolledUpRef.current,
        previousIntent: intent.previous,
      });
      if (wantNext) {
        const next = nextRoundQueryDate(
          calendarIsosRef.current,
          loaded,
          queriedDatesRef.current,
          1,
        );
        if (next) void loadRound(next, "merge", false);
      }
      if (wantPrev) {
        const prev = nextRoundQueryDate(
          calendarIsosRef.current,
          loaded,
          queriedDatesRef.current,
          -1,
        );
        if (prev) void loadRound(prev, "merge", true);
      }
    },
    [loadRound],
  );
  maybeLoadNeighborsRef.current = maybeLoadNeighbors;
  const setListScrollTop = useCallback((top: number) => {
    const list = fixturesListRef.current;
    if (!list) return;
    const previousBehavior = list.style.scrollBehavior;
    list.style.scrollBehavior = "auto";
    list.scrollTop = Math.max(0, top);
    list.style.scrollBehavior = previousBehavior;
  }, []);

  const clearScrollWait = useCallback(() => {
    const list = fixturesListRef.current;
    if (scrollFinishRef.current && list) {
      list.removeEventListener("scrollend", scrollFinishRef.current);
    }
    scrollFinishRef.current = null;
    if (programmaticTimerRef.current != null) {
      window.clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
  }, []);

  const finishNavigate = useCallback(() => {
    clearScrollWait();
    navigatingRef.current = false;
    programmaticScrollRef.current = false;
    const list = fixturesListRef.current;
    if (list) lastScrollTopRef.current = list.scrollTop;
    maybeLoadNeighborsRef.current("prefetch");
  }, [clearScrollWait]);

  const scrollListToDate = useCallback(
    (iso: string, animate = false) => {
      const list = fixturesListRef.current;
      if (!list) return false;
      const target =
        list.querySelector<HTMLElement>(`[data-fixture-date="${iso}"]`) ??
        list.querySelector<HTMLElement>(`[data-scheduled-on="${iso}"]`);
      if (!target) return false;
      const top = Math.max(
        0,
        target.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop,
      );
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const smooth = animate && !reduceMotion && Math.abs(list.scrollTop - top) > 2;
      const gen = scrollGenRef.current + 1;
      scrollGenRef.current = gen;
      clearScrollWait();
      navigatingRef.current = true;
      programmaticScrollRef.current = true;
      userMovedListRef.current = false;
      userScrolledUpRef.current = false;
      anchorDateRef.current = iso;
      let settled = false;
      const finish = () => {
        if (settled || gen !== scrollGenRef.current) return;
        settled = true;
        finishNavigate();
      };
      scrollFinishRef.current = finish;
      if (smooth) {
        list.scrollTo({ top, behavior: "smooth" });
        list.addEventListener("scrollend", finish, { once: true });
        const started = performance.now();
        const tick = () => {
          if (settled || gen !== scrollGenRef.current) return;
          if (Math.abs(list.scrollTop - top) <= 2 || performance.now() - started > 1200) {
            finish();
            return;
          }
          programmaticTimerRef.current = window.setTimeout(tick, 40);
        };
        programmaticTimerRef.current = window.setTimeout(tick, 40);
      } else {
        setListScrollTop(top);
        programmaticTimerRef.current = window.setTimeout(finish, 40);
      }
      return true;
    },
    [clearScrollWait, finishNavigate, setListScrollTop],
  );

  useEffect(() => {
    return () => {
      clearScrollWait();
    };
  }, [clearScrollWait]);

  useEffect(() => {
    if (tab !== "fixtures") return;
    if (selectedDate !== day) setSelectedDate(day);
    if (dateFromListRef.current) {
      dateFromListRef.current = false;
      return;
    }
    onBrowseDate?.(day);
  }, [tab, day, selectedDate, onBrowseDate]);

  useEffect(() => {
    if (tab !== "fixtures") return;
    if (
      roundSeasonRef.current === seasonKey &&
      roundFixturesRef.current.some((fixture) => fixture.scheduledOn === day)
    ) {
      setRoundDate(day);
      return;
    }
    let cancelled = false;
    loadGenRef.current += 1;
    queriedDatesRef.current = new Set();
    pendingPrependRef.current = null;
    inflightRef.current = 0;
    setLoadingMore(false);
    setRoundDate(null);
    setRoundFixtures([]);
    lastScrollTopRef.current = 0;
    setListScrollTop(0);
    const gen = loadGenRef.current;
    void loadRound(day, "replace", false).then(() => {
      if (cancelled || gen !== loadGenRef.current) return;
      setRoundDate(day);
      roundSeasonRef.current = seasonKey;
    });
    return () => {
      cancelled = true;
    };
  }, [tab, day, seasonKey, loadRound, setListScrollTop]);

  const filtered = useMemo(
    () =>
      roundFixtures.filter((fixture) =>
        clubCompetitionIds.has(baseCompetitionIdOf(fixture.competitionId)),
      ),
    [roundFixtures, clubCompetitionIds],
  );

  const hasSelectedDay = filtered.some((fixture) => fixture.scheduledOn === day);
  const fixturesPending = !hasSelectedDay && roundDate !== day;

  const selected =
    filtered.find((fixture) => fixture.id === pinnedFixtureId) ??
    filtered.find((fixture) => fixture.id === selectedFixtureId) ??
    filtered.find((fixture) => fixture.scheduledOn === day) ??
    filtered[0] ??
    null;

  if (tab === "fixtures" && !fixturesPending && selected && pinnedFixtureId !== selected.id) {
    setPinnedFixtureId(selected.id);
  }
  const fieldSizeByCompetitionId = competitionFieldSizes(season.competitions);
  const selectedCompetition = selected
    ? (competitionById[baseCompetitionIdOf(selected.competitionId)] ??
      season.competitions.find(
        (competition) => competition.id === baseCompetitionIdOf(selected.competitionId),
      ) ??
      null)
    : null;

  useLayoutEffect(() => {
    if (tab !== "fixtures" || roundDate !== day) return;
    const pinning = pinPlayedRoundRef.current;
    if (!pinning && skipListScrollRef.current) {
      skipListScrollRef.current = false;
      navigatingRef.current = false;
      programmaticScrollRef.current = false;
      return;
    }
    skipListScrollRef.current = false;
    const pinned = scrollListToDate(day, true);
    if (pinned) {
      if (pinning) pinPlayedRoundRef.current = false;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const retried = scrollListToDate(dayRef.current, false);
      if (pinning) pinPlayedRoundRef.current = false;
      if (!retried) {
        navigatingRef.current = false;
        programmaticScrollRef.current = false;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tab, day, roundDate, scrollListToDate]);

  useEffect(() => {
    if (tab !== "fixtures" || roundDate !== day) return;
    if (navigatingRef.current) return;
    maybeLoadNeighbors("prefetch");
  }, [tab, day, roundDate, maybeLoadNeighbors, filtered.length]);

  useLayoutEffect(() => {
    const pending = pendingPrependRef.current;
    const list = fixturesListRef.current;
    if (!pending || !list) return;
    pendingPrependRef.current = null;
    const delta = list.scrollHeight - pending.height;
    if (delta <= 0) return;
    setListScrollTop(pending.top + delta);
    lastScrollTopRef.current = pending.top + delta;
    const anchor = anchorDateRef.current;
    if (anchor && !userMovedListRef.current) scrollListToDate(anchor, false);
  }, [filtered, scrollListToDate, setListScrollTop]);

  useLayoutEffect(() => {
    if (tab !== "fixtures" || roundDate == null) return;
    if (navigatingRef.current) return;
    maybeLoadNeighbors("scroll");
  }, [tab, roundDate, filtered.length, maybeLoadNeighbors]);

  useLayoutEffect(() => {
    const anchor = anchorDateRef.current;
    if (!anchor || userMovedListRef.current || navigatingRef.current) return;
    if (tab !== "fixtures" || roundDate == null) return;
    scrollListToDate(anchor, false);
  }, [filtered, tab, roundDate, scrollListToDate]);

  function markUserMovedList(scrolledUp: boolean) {
    userMovedListRef.current = true;
    anchorDateRef.current = null;
    if (scrolledUp) userScrolledUpRef.current = true;
  }

  function syncDateFromList() {
    if (
      programmaticScrollRef.current ||
      navigatingRef.current ||
      pinPlayedRoundRef.current ||
      !userMovedListRef.current
    ) {
      return;
    }
    const list = fixturesListRef.current;
    if (!list) return;
    const listTop = list.getBoundingClientRect().top;
    const groups = [...list.querySelectorAll<HTMLElement>("[data-fixture-date]")]
      .map((group) => ({
        iso: group.dataset.fixtureDate ?? "",
        top: group.getBoundingClientRect().top - listTop,
      }))
      .filter((group) => group.iso.length > 0);
    const visible = fixtureDateAtScroll(groups);
    if (!visible || visible === dayRef.current) return;
    skipListScrollRef.current = true;
    dateFromListRef.current = true;
    setSelectedDate(visible);
  }

  function onFixturesScroll() {
    const list = fixturesListRef.current;
    const nextTop = list?.scrollTop ?? 0;
    if (navigatingRef.current || programmaticScrollRef.current) {
      lastScrollTopRef.current = nextTop;
      return;
    }
    if (pointerOnListRef.current) {
      markUserMovedList(userDidScrollUp(lastScrollTopRef.current, nextTop));
    }
    if (userMovedListRef.current && userDidScrollUp(lastScrollTopRef.current, nextTop)) {
      userScrolledUpRef.current = true;
    }
    lastScrollTopRef.current = nextTop;
    maybeLoadNeighbors("scroll");
    syncDateFromList();
  }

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

  const emptyMessage =
    roundFixtures.length === 0
      ? t("desktop.match.noFixtures")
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
            <div className="match-calendar-layout">
              <MatchDateRail
                days={calendarDays}
                selectedDate={day}
                onSelectDate={(iso) => {
                  skipListScrollRef.current = false;
                  dateFromListRef.current = false;
                  pinPlayedRoundRef.current = false;
                  navigatingRef.current = true;
                  userMovedListRef.current = false;
                  userScrolledUpRef.current = false;
                  anchorDateRef.current = iso;
                  setSelectedDate(iso);
                  onBrowseDate?.(iso);
                  if (iso === day) scrollListToDate(iso, true);
                }}
              />
              <div className="match-calendar-main">
                <header className="match-calendar-heading">
                  <h3 className="widget-title">{t("desktop.match.fixtures")}</h3>
                  <p className="meta">
                    {day === season.currentDate
                      ? t("desktop.todayFixtures", { date: formatFixtureDate(day, locale) })
                      : t("desktop.fixturesOnDate", { date: formatFixtureDate(day, locale) })}
                  </p>
                </header>
                <div
                  className="match-calendar-fixtures"
                  ref={fixturesListRef}
                  aria-busy={fixturesPending || loadingMore}
                  onScroll={onFixturesScroll}
                  onWheel={(event) => markUserMovedList(event.deltaY < 0)}
                  onTouchMove={() => markUserMovedList(true)}
                  onPointerDown={() => {
                    pointerOnListRef.current = true;
                  }}
                  onPointerUp={() => {
                    pointerOnListRef.current = false;
                  }}
                  onPointerLeave={() => {
                    pointerOnListRef.current = false;
                  }}
                >
                  {fixturesPending ? (
                    <p className="empty">{t("desktop.fixtureGrid.loading")}</p>
                  ) : filtered.length === 0 &&
                    (season.drawDays ?? []).some((draw) => draw.date === day) ? (
                    <CupDrawPanel
                      draws={(season.drawDays ?? []).filter((draw) => draw.date === day)}
                      onWatch={onWatchCupDraw}
                    />
                  ) : filtered.length === 0 ? (
                    <p className="empty">{emptyMessage}</p>
                  ) : (
                    <>
                      <FixtureGrid
                        fixtures={filtered}
                        clubs={season.clubs}
                        selectedId={selected?.id ?? null}
                        onSelect={(id) => {
                          setPinnedFixtureId(id);
                          onSelectFixture(id);
                        }}
                        groupBy="date"
                        showScores
                        splitDateByCompetition
                        competitionKindById={competitionKindById}
                        competitionById={competitionById}
                        competitionMarkLayout="row"
                        fieldSizeByCompetitionId={fieldSizeByCompetitionId}
                        divisionByClubId={divisionByClubId}
                        onOpenClub={onOpenClub}
                      />
                      {loadingMore ? (
                        <p className="empty match-calendar-fixtures-more">
                          {t("desktop.fixtureGrid.loading")}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
              </div>
              <MatchFixtureDetail
                fixture={selected}
                clubs={season.clubs}
                competition={selectedCompetition}
                fieldSize={
                  selected
                    ? fieldSizeByCompetitionId[baseCompetitionIdOf(selected.competitionId)]
                    : undefined
                }
                divisionByClubId={divisionByClubId}
                managedClubId={managedClubId}
                onOpenClub={onOpenClub}
              />
            </div>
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
