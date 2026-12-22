// SPDX-License-Identifier: AGPL-3.0-or-later
import { isFixtureOfCompetition } from "@stadion-engine/football";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
const CommandPalette = lazy(() =>
  import("../commands/CommandPalette").then((module) => ({ default: module.CommandPalette })),
);
import { BrandWallpaper } from "../components/BrandWallpaper";
import type { CommandId } from "../commands/registry";
import {
  MatchDayModal,
  resolveMatchDayFixture,
  type MatchDayFlowState,
} from "../components/MatchDayModal";
const CreateScreenModal = lazy(() =>
  import("../customScreens/CreateScreenModal").then((module) => ({
    default: module.CreateScreenModal,
  })),
);
import { customScreensForCampaign, type DefaultScreenNames } from "../customScreens/storage";
import type { ScreenTemplateId } from "../customScreens/types";
import { useCustomScreens } from "../customScreens/useCustomScreens";
import { useLocale } from "../i18n/LocaleProvider";
import { defaultLeagueCompetitionId } from "../league/competitionScope";
import { deriveInbox } from "../news/deriveInbox";
import { rustQueryFixtures } from "../sim/rustSimBridge";
import type { SeasonSliceQuery } from "../sim/seasonSlices";
import { InboxScreen } from "../screens/InboxScreen";
const loadClubScreen = () => import("../screens/ClubScreen");
const loadCustomScreen = () => import("../screens/CustomScreenScreen");
const loadLeagueScreen = () => import("../screens/LeagueScreen");
const loadMarketScreen = () => import("../screens/MarketScreen");
const loadMatchCenterScreen = () => import("../screens/MatchCenterScreen");
const ClubScreen = lazy(() => loadClubScreen().then((module) => ({ default: module.ClubScreen })));
const CustomScreenScreen = lazy(() =>
  loadCustomScreen().then((module) => ({ default: module.CustomScreenScreen })),
);
const LeagueScreen = lazy(() =>
  loadLeagueScreen().then((module) => ({ default: module.LeagueScreen })),
);
const MarketScreen = lazy(() =>
  loadMarketScreen().then((module) => ({ default: module.MarketScreen })),
);
const MatchCenterScreen = lazy(() =>
  loadMatchCenterScreen().then((module) => ({ default: module.MatchCenterScreen })),
);
import type { BuiltinGameScreenId, ClubSubId, GameScreenId, LeagueSubId } from "../state/types";
import type { WidgetRenderContext } from "../widgets/registry";
import { followedClubId, pendingClubCupDraws } from "../sim/cupDraw";
import type { FixtureView, LineupSlotView, SeasonView } from "../worker/messages";
import {
  autoContinueDelayMs,
  canAutoContinue,
  readStoredAutoContinueSeconds,
  storeAutoContinueSeconds,
} from "./autoContinue";
import { ControlBar } from "./ControlBar";
import {
  createNavHistory,
  navHistoryLocation,
  navHistoryReducer,
  type NavLocation,
} from "./navHistory";
import { TitleBar } from "./TitleBar";
import { TopNav } from "./TopNav";

export interface GameShellProps {
  season: SeasonView;
  busy: boolean;
  error: string | null;
  status: string | null;
  focusedClubId: string | null;
  onFocusClub: (id: string) => void;
  strategyByClubId: Record<string, string>;
  selectedFixtureId: string | null;
  onSelectFixture: (id: string) => void;
  /** Temporal advance — one calendar day (also plays today's fixtures). */
  onContinue: () => void;
  /** True while the day-advance loading modal is covering the shell. */
  dayAdvanceOpen?: boolean;
  /** True while the cup-draw ceremony is covering the shell. */
  cupDrawOpen?: boolean;
  onWatchCupDraw?: () => void;
  /** Fixtures from the day that just finished, used by the match result modal. */
  playedFixtures?: FixtureView[] | null;
  /** After phase ended — promotion/relegation + new calendar. */
  onStartNextSeason: () => void;
  onSave: () => void;
  onExport: () => void;
  onLobby: () => void;
  onSetClubTactics: (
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
  onSetClubMatchdaySquad: (
    clubId: string,
    slots: LineupSlotView[],
    benchAthleteIds: string[],
  ) => void;
  onBuyAthlete: (athleteId: string) => void;
  onSellAthlete: (athleteId: string) => void;
  onPlayableNationsChange?: (slugs: string[]) => void;
  /** The open screen tells the sim which slice to load. */
  onSliceQuery?: (query: SeasonSliceQuery) => void;
  /** Loads the managed club and opponent before the match-day prep modal. */
  onEnsureMatchDayReady?: (fixture: FixtureView) => Promise<void>;
}

const NAV_BY_COMMAND: Partial<Record<CommandId, BuiltinGameScreenId>> = {
  "nav.inbox": "inbox",
  "nav.league": "league",
  "nav.club": "club",
  "nav.match": "match",
  "nav.market": "market",
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** Today has an unplayed fixture for the managed club. Observer mode never plays a match. */
export function isMatchDay(season: SeasonView): boolean {
  const managed = season.managedClubId;
  if (!managed) return false;
  if (season.matchDay !== undefined) return season.matchDay;
  const day = season.currentDate;
  return season.fixtures.some((fixture) => {
    if (fixture.scheduledOn !== day || fixture.homeScore !== null) return false;
    return fixture.homeId === managed || fixture.awayId === managed;
  });
}

export function GameShell({
  season,
  busy,
  error,
  status,
  focusedClubId,
  onFocusClub,
  strategyByClubId,
  selectedFixtureId,
  onSelectFixture,
  onContinue,
  dayAdvanceOpen = false,
  cupDrawOpen = false,
  onWatchCupDraw,
  playedFixtures = null,
  onStartNextSeason,
  onSave,
  onExport,
  onLobby,
  onSetClubTactics,
  onSetClubMatchdaySquad,
  onBuyAthlete,
  onSellAthlete,
  onPlayableNationsChange,
  onSliceQuery,
  onEnsureMatchDayReady,
}: GameShellProps) {
  const { t, locale, ready } = useLocale();
  const defaultScreenNames = useMemo<DefaultScreenNames | null>(
    () =>
      ready
        ? {
            myClub: t("desktop.customScreens.defaults.myClub"),
            myLeague: t("desktop.customScreens.defaults.myLeague"),
            cups: t("desktop.customScreens.defaults.cups"),
          }
        : null,
    [ready, t],
  );
  const customScreens = useCustomScreens(defaultScreenNames);
  const visibleCustomScreens = useMemo(
    () => customScreensForCampaign(customScreens.screens, season.managedClubId),
    [customScreens.screens, season.managedClubId],
  );
  const [gameScreen, setGameScreen] = useState<GameScreenId>("inbox");
  const [browseDate, setBrowseDate] = useState<string | null>(null);
  const [browseDateAnchor, setBrowseDateAnchor] = useState(season.currentDate);
  const [autoContinue, setAutoContinue] = useState(false);
  const [autoContinueSeconds, setAutoContinueSeconds] = useState(readStoredAutoContinueSeconds);

  if (season.currentDate !== browseDateAnchor) {
    setBrowseDateAnchor(season.currentDate);
    setBrowseDate(null);
  }
  const [activeCustomScreenId, setActiveCustomScreenId] = useState<string | null>(null);
  const [newlyCreatedScreenId, setNewlyCreatedScreenId] = useState<string | null>(null);
  const [createScreenOpen, setCreateScreenOpen] = useState(false);
  const [leagueSub, setLeagueSub] = useState<LeagueSubId>("table");
  const [clubSub, setClubSub] = useState<ClubSubId>("squad");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string | null>(null);
  const [matchDayFlow, setMatchDayFlow] = useState<MatchDayFlowState | null>(null);
  const [matchDayFixtures, setMatchDayFixtures] = useState<FixtureView[] | null>(null);
  const matchDayWasBusy = useRef(false);
  const [nav, dispatchNav] = useReducer(navHistoryReducer, undefined, () =>
    createNavHistory({
      screen: "inbox",
      customScreenId: null,
      focusedClubId,
      competitionId: null,
      leagueSub: "table",
      clubSub: "squad",
    }),
  );
  /** When true, location applies come from history (skip pushing). */
  const restoringRef = useRef(false);
  const navIndexRef = useRef(nav.index);

  const canContinue = season.phase === "playing";
  const campaignEnded = season.phase === "ended";
  const canStartNextSeason = campaignEnded && season.competitions.length > 0;
  const matchDay = useMemo(() => isMatchDay(season), [season]);
  const clubId = followedClubId(season, focusedClubId);
  const drawDay = useMemo(() => pendingClubCupDraws(season, clubId).length > 0, [season, clubId]);
  const inbox = useMemo(() => deriveInbox(season, t), [season, t, locale]);
  const canGoBack = nav.index > 0;
  const canGoForward = nav.index < nav.stack.length - 1;

  const activeCompetitionId =
    selectedCompetitionId && season.competitions.some((c) => c.id === selectedCompetitionId)
      ? selectedCompetitionId
      : defaultLeagueCompetitionId(season);

  const focusedClub = useMemo(
    () => season.clubs.find((club) => club.id === focusedClubId) ?? null,
    [season, focusedClubId],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadClubScreen();
      void loadCustomScreen();
      void loadLeagueScreen();
      void loadMarketScreen();
      void loadMatchCenterScreen();
      void import("../commands/CommandPalette");
      void import("../customScreens/CreateScreenModal");
    }, 3000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!onSliceQuery) return;
    const screen = gameScreen === "custom" ? "custom" : gameScreen;
    const date =
      (screen === "league" || screen === "match" || screen === "custom") && browseDate
        ? browseDate
        : screen === "inbox"
          ? (season.lastPlayedDate ?? season.currentDate)
          : season.currentDate;
    onSliceQuery({
      screen,
      competitionId: activeCompetitionId,
      clubId: focusedClubId,
      date,
      managedClubId: season.managedClubId ?? null,
      leagueSub: screen === "league" ? leagueSub : null,
    });
  }, [
    activeCompetitionId,
    browseDate,
    focusedClubId,
    gameScreen,
    leagueSub,
    onSliceQuery,
    season.currentDate,
    season.lastPlayedDate,
    season.managedClubId,
  ]);

  const strategyId = focusedClubId
    ? (strategyByClubId[focusedClubId] ?? focusedClub?.strategyId ?? "balanced")
    : "balanced";

  const competitionFixtures = useMemo(() => {
    if (!activeCompetitionId) return season.fixtures;
    return season.fixtures.filter((fixture) =>
      isFixtureOfCompetition(fixture.competitionId, activeCompetitionId),
    );
  }, [season.fixtures, activeCompetitionId]);

  const nextFixtures = useMemo(() => {
    if (season.phase !== "playing") return [];
    // Prefer today's unplayed card only — do not expand to the whole nextRound
    // (that pinned "round 2" when currentDate was stuck on day 0).
    const today = season.fixtures.filter(
      (fixture) => fixture.homeScore === null && fixture.scheduledOn === season.currentDate,
    );
    if (today.length > 0) return today;
    return season.fixtures
      .filter(
        (fixture) =>
          fixture.homeScore === null &&
          fixture.scheduledOn !== undefined &&
          fixture.scheduledOn >= season.currentDate,
      )
      .sort((a, b) => (a.scheduledOn ?? "").localeCompare(b.scheduledOn ?? "") || a.round - b.round)
      .slice(0, Math.max(season.teams / 2, 1));
  }, [season]);

  const currentLocation = useCallback((): NavLocation => {
    return {
      screen: gameScreen,
      customScreenId: activeCustomScreenId,
      focusedClubId,
      competitionId: activeCompetitionId,
      leagueSub,
      clubSub,
    };
  }, [activeCompetitionId, activeCustomScreenId, clubSub, focusedClubId, gameScreen, leagueSub]);

  const applyLocation = useCallback(
    (location: NavLocation) => {
      restoringRef.current = true;
      setGameScreen(location.screen);
      setActiveCustomScreenId(location.customScreenId ?? null);
      setLeagueSub(location.leagueSub);
      setClubSub(location.clubSub);
      setSelectedCompetitionId(location.competitionId);
      if (location.focusedClubId && location.focusedClubId !== focusedClubId) {
        onFocusClub(location.focusedClubId);
      }
      queueMicrotask(() => {
        restoringRef.current = false;
      });
    },
    [focusedClubId, onFocusClub],
  );

  const navigateTo = useCallback(
    (overrides: Partial<NavLocation>, mode: "push" | "replace" = "push") => {
      if (restoringRef.current) return;
      const next = { ...currentLocation(), ...overrides };
      dispatchNav({ type: mode, location: next });
      if (overrides.screen !== undefined) setGameScreen(overrides.screen);
      if (overrides.customScreenId !== undefined) {
        setActiveCustomScreenId(overrides.customScreenId ?? null);
      }
      if (overrides.leagueSub !== undefined) setLeagueSub(overrides.leagueSub);
      if (overrides.clubSub !== undefined) setClubSub(overrides.clubSub);
      if (overrides.competitionId !== undefined) setSelectedCompetitionId(overrides.competitionId);
      if (overrides.focusedClubId !== undefined && overrides.focusedClubId) {
        onFocusClub(overrides.focusedClubId);
      }
    },
    [currentLocation, onFocusClub],
  );

  const goBack = useCallback(() => {
    if (nav.index <= 0) return;
    dispatchNav({ type: "back" });
  }, [nav.index]);

  const goForward = useCallback(() => {
    if (nav.index >= nav.stack.length - 1) return;
    dispatchNav({ type: "forward" });
  }, [nav.index, nav.stack.length]);

  // Apply location when history index moves (back/forward).
  useEffect(() => {
    if (navIndexRef.current === nav.index) return;
    navIndexRef.current = nav.index;
    applyLocation(navHistoryLocation(nav));
  }, [applyLocation, nav]);

  // Keep the current history entry's club in sync when parent focus lands (season load).
  useEffect(() => {
    if (restoringRef.current) return;
    const current = navHistoryLocation(nav);
    if (current.focusedClubId === focusedClubId) return;
    dispatchNav({
      type: "replace",
      location: { ...current, focusedClubId },
    });
    // Only sync focus onto the active entry — do not grow the stack.
  }, [focusedClubId]);

  const openClub = useCallback(
    (clubId: string) => {
      navigateTo({ screen: "club", focusedClubId: clubId }, "push");
    },
    [navigateTo],
  );

  const focusClub = useCallback(
    (clubId: string) => {
      navigateTo(
        { focusedClubId: clubId, screen: gameScreen === "club" ? "club" : gameScreen },
        "push",
      );
    },
    [gameScreen, navigateTo],
  );

  const setScreen = useCallback(
    (screen: BuiltinGameScreenId) => {
      navigateTo({ screen, customScreenId: null }, "push");
    },
    [navigateTo],
  );

  const openCustomScreen = useCallback(
    (screenId: string) => {
      navigateTo({ screen: "custom", customScreenId: screenId }, "push");
    },
    [navigateTo],
  );

  const handleCreateCustomScreen = useCallback(
    (name: string, template: ScreenTemplateId) => {
      const created = customScreens.addScreen(name, template);
      setNewlyCreatedScreenId(created.id);
      openCustomScreen(created.id);
    },
    [customScreens, openCustomScreen],
  );

  const activeCustomScreen = useMemo(
    () =>
      activeCustomScreenId
        ? (visibleCustomScreens.find((s) => s.id === activeCustomScreenId) ?? null)
        : null,
    [activeCustomScreenId, visibleCustomScreens],
  );

  // If the active custom screen was deleted (e.g. via back history), return to inbox.
  useEffect(() => {
    if (gameScreen === "custom" && !activeCustomScreen) {
      navigateTo({ screen: "inbox", customScreenId: null }, "replace");
    }
  }, [activeCustomScreen, gameScreen, navigateTo]);

  const widgetRenderCtx = useMemo<WidgetRenderContext>(
    () => ({
      season,
      focusedClub,
      activeCompetitionId,
      inbox,
      onOpenClub: openClub,
      onNavigateBuiltin: setScreen,
    }),
    [activeCompetitionId, focusedClub, inbox, openClub, season, setScreen],
  );

  const openMatchDayPrep = useCallback(() => {
    if (busy || matchDayFlow || drawDay) return;
    void (async () => {
      try {
        const fixtures = await rustQueryFixtures(season.currentDate);
        const fixture = resolveMatchDayFixture(season, fixtures);
        if (!fixture) return;
        if (onEnsureMatchDayReady) await onEnsureMatchDayReady(fixture);
        setMatchDayFixtures(fixtures);
        setMatchDayFlow({
          phase: "prep",
          fixtureId: fixture.id,
          matchDate: fixture.scheduledOn ?? season.currentDate,
        });
      } catch {
        const fixture = resolveMatchDayFixture(season);
        if (!fixture) return;
        setMatchDayFixtures(season.fixtures);
        setMatchDayFlow({
          phase: "prep",
          fixtureId: fixture.id,
          matchDate: fixture.scheduledOn ?? season.currentDate,
        });
      }
    })();
  }, [busy, drawDay, matchDayFlow, onEnsureMatchDayReady, season]);

  const confirmMatchDay = useCallback(() => {
    if (!matchDayFlow || matchDayFlow.phase !== "prep" || busy) return;
    setMatchDayFlow({ ...matchDayFlow, phase: "playing" });
    onContinue();
  }, [busy, matchDayFlow, onContinue]);

  const closeMatchDayFlow = useCallback(() => {
    setMatchDayFlow(null);
    setMatchDayFixtures(null);
  }, []);

  useEffect(() => {
    if (matchDayFlow?.phase === "playing") {
      if (busy) {
        matchDayWasBusy.current = true;
        return;
      }
      if (matchDayWasBusy.current) {
        matchDayWasBusy.current = false;
        setMatchDayFlow((current) =>
          current && current.phase === "playing" ? { ...current, phase: "result" } : current,
        );
      }
      return;
    }
    matchDayWasBusy.current = false;
  }, [busy, matchDayFlow]);

  const runCommand = useCallback(
    (id: CommandId) => {
      switch (id) {
        case "continue":
          if (busy) return;
          if (matchDayFlow || cupDrawOpen) return;
          if (drawDay && canContinue) {
            onWatchCupDraw?.();
            return;
          }
          if (matchDay && canContinue) {
            openMatchDayPrep();
            return;
          }
          if (canContinue) onContinue();
          else if (canStartNextSeason) onStartNextSeason();
          return;
        case "save":
          if (!busy) onSave();
          return;
        case "export":
          if (!busy) onExport();
          return;
        case "palette.open":
          setPaletteOpen(true);
          return;
        case "lobby":
          if (!busy) onLobby();
          return;
        case "nav.history":
          navigateTo({ screen: "league", customScreenId: null, leagueSub: "history" }, "push");
          return;
        default: {
          const screen = NAV_BY_COMMAND[id];
          if (screen) setScreen(screen);
        }
      }
    },
    [
      busy,
      canContinue,
      canStartNextSeason,
      matchDay,
      cupDrawOpen,
      drawDay,
      matchDayFlow,
      onContinue,
      onStartNextSeason,
      onExport,
      onLobby,
      onSave,
      onWatchCupDraw,
      openMatchDayPrep,
      navigateTo,
      setScreen,
    ],
  );

  useEffect(() => {
    if (
      !canAutoContinue({
        enabled: autoContinue,
        busy,
        canContinue,
        isMatchDay: matchDay,
        isDrawDay: drawDay,
        dayAdvanceOpen,
        matchDayFlowOpen: Boolean(matchDayFlow),
        cupDrawOpen,
        blocked: paletteOpen || createScreenOpen,
        error,
      })
    ) {
      return;
    }
    const timer = window.setTimeout(() => onContinue(), autoContinueDelayMs(autoContinueSeconds));
    return () => window.clearTimeout(timer);
  }, [
    autoContinue,
    autoContinueSeconds,
    busy,
    canContinue,
    createScreenOpen,
    cupDrawOpen,
    dayAdvanceOpen,
    drawDay,
    error,
    matchDay,
    matchDayFlow,
    onContinue,
    paletteOpen,
    season.currentDate,
  ]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const meta = event.ctrlKey || event.metaKey;
      if (meta && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if (meta && !event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        runCommand("save");
        return;
      }
      if (paletteOpen || matchDayFlow || createScreenOpen || cupDrawOpen) return;
      if (isTypingTarget(event.target)) return;

      if (!meta && !event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        goBack();
        return;
      }
      if (!meta && !event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        goForward();
        return;
      }

      if (event.key === " " && !meta && !event.altKey) {
        event.preventDefault();
        runCommand("continue");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [createScreenOpen, cupDrawOpen, goBack, goForward, matchDayFlow, paletteOpen, runCommand]);

  return (
    <div className="app app-shell">
      <BrandWallpaper className="shell-wallpaper" />
      <div className="shell-main">
        <TitleBar
          season={season}
          clubs={season.clubs}
          onOpenClub={openClub}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onGoBack={goBack}
          onGoForward={goForward}
          busy={busy}
          onOpenPalette={() => setPaletteOpen(true)}
          onSave={onSave}
          onExport={onExport}
          onLobby={onLobby}
          onPlayableNationsChange={onPlayableNationsChange}
        />

        <TopNav
          activeScreen={gameScreen}
          activeCustomScreenId={activeCustomScreenId}
          inboxCount={inbox.length}
          customScreens={visibleCustomScreens}
          onNavigateBuiltin={setScreen}
          onNavigateCustom={openCustomScreen}
          onCreateScreen={() => setCreateScreenOpen(true)}
          onReorderCustomScreens={(fromIndex, toIndex) => {
            const fromId = visibleCustomScreens[fromIndex]?.id;
            const toId = visibleCustomScreens[toIndex]?.id;
            if (!fromId || !toId) return;
            const from = customScreens.screens.findIndex((screen) => screen.id === fromId);
            const to = customScreens.screens.findIndex((screen) => screen.id === toId);
            if (from === -1 || to === -1) return;
            customScreens.reorderScreens(from, to);
          }}
        />

        <div
          className="shell-content panel"
          key={`${gameScreen}-${activeCustomScreenId ?? "builtin"}-${focusedClubId ?? "none"}`}
        >
          <Suspense fallback={null}>
            {gameScreen === "inbox" ? <InboxScreen season={season} /> : null}

            {gameScreen === "league" ? (
              <LeagueScreen
                season={season}
                sub={leagueSub}
                onSub={(id) => navigateTo({ leagueSub: id }, "replace")}
                selectedCompetitionId={activeCompetitionId}
                onSelectCompetition={(id) => navigateTo({ competitionId: id }, "replace")}
                competitionFixtures={competitionFixtures}
                campaignEnded={campaignEnded}
                onOpenClub={openClub}
                onBrowseDate={setBrowseDate}
                onWatchCupDraw={onWatchCupDraw}
              />
            ) : null}

            {gameScreen === "club" ? (
              <ClubScreen
                season={season}
                focusedClub={focusedClub}
                focusedClubId={focusedClubId}
                onFocusClub={focusClub}
                managedClubId={season.managedClubId}
                sub={clubSub}
                onSub={(id) => navigateTo({ clubSub: id }, "replace")}
                strategyId={strategyId}
                onSetTactics={onSetClubTactics}
                onSetMatchdaySquad={onSetClubMatchdaySquad}
                busy={busy}
              />
            ) : null}

            {gameScreen === "match" ? (
              <MatchCenterScreen
                season={season}
                nextFixtures={nextFixtures}
                selectedFixtureId={selectedFixtureId}
                onSelectFixture={onSelectFixture}
                strategyByClubId={strategyByClubId}
                managedClubId={season.managedClubId}
                focusedClub={focusedClub}
                busy={busy}
                onSetTactics={onSetClubTactics}
                onSetMatchdaySquad={onSetClubMatchdaySquad}
                strategyId={strategyId}
                onOpenClub={openClub}
                onBrowseDate={setBrowseDate}
                onWatchCupDraw={onWatchCupDraw}
              />
            ) : null}

            {gameScreen === "market" ? (
              <MarketScreen
                season={season}
                focusedClub={focusedClub}
                focusedClubId={focusedClubId}
                onFocusClub={focusClub}
                managedClubId={season.managedClubId}
                busy={busy}
                onBuyAthlete={onBuyAthlete}
                onSellAthlete={onSellAthlete}
                onOpenClub={openClub}
              />
            ) : null}

            {gameScreen === "custom" && activeCustomScreen ? (
              <CustomScreenScreen
                screen={activeCustomScreen}
                ctx={widgetRenderCtx}
                initialEditing={newlyCreatedScreenId === activeCustomScreen.id}
                onRename={(name) => customScreens.renameScreen(activeCustomScreen.id, name)}
                onDuplicate={() => {
                  const copy = customScreens.duplicateScreen(
                    activeCustomScreen.id,
                    t("desktop.customScreens.copySuffix"),
                  );
                  if (copy) openCustomScreen(copy.id);
                }}
                onDelete={() => {
                  customScreens.deleteScreen(activeCustomScreen.id);
                  navigateTo({ screen: "inbox", customScreenId: null }, "replace");
                }}
                onAddWidget={(widget) => customScreens.addWidget(activeCustomScreen.id, widget)}
                onUpdateWidget={(widgetId, updated) =>
                  customScreens.updateWidget(activeCustomScreen.id, widgetId, () => updated)
                }
                onSetWidgetSpan={(widgetId, span) =>
                  customScreens.setWidgetSpan(activeCustomScreen.id, widgetId, span)
                }
                onSetWidgetHeight={(widgetId, height) =>
                  customScreens.setWidgetHeight(activeCustomScreen.id, widgetId, height)
                }
                onRemoveWidget={(widgetId) =>
                  customScreens.removeWidget(activeCustomScreen.id, widgetId)
                }
                onReorderWidgets={(fromIndex, toIndex) =>
                  customScreens.reorderWidgets(activeCustomScreen.id, fromIndex, toIndex)
                }
              />
            ) : null}
          </Suspense>
        </div>

        <ControlBar
          season={season}
          busy={busy}
          error={error}
          status={status}
          canContinue={canContinue}
          canStartNextSeason={canStartNextSeason}
          isMatchDay={matchDay}
          isDrawDay={drawDay}
          autoContinue={autoContinue}
          autoContinueSeconds={autoContinueSeconds}
          onAutoContinueChange={setAutoContinue}
          onAutoContinueSecondsChange={(seconds) => {
            setAutoContinueSeconds(seconds);
            storeAutoContinueSeconds(seconds);
          }}
          onAdvance={onContinue}
          onPlayMatch={openMatchDayPrep}
          onWatchDraw={onWatchCupDraw}
          onStartNextSeason={onStartNextSeason}
        />
      </div>

      {matchDayFlow && !dayAdvanceOpen && !cupDrawOpen ? (
        <MatchDayModal
          flow={matchDayFlow}
          season={season}
          playedFixtures={playedFixtures}
          todayFixtures={matchDayFixtures}
          busy={busy}
          strategyByClubId={strategyByClubId}
          onCancel={closeMatchDayFlow}
          onConfirm={confirmMatchDay}
          onClose={closeMatchDayFlow}
          onSetTactics={onSetClubTactics}
          onSetMatchdaySquad={onSetClubMatchdaySquad}
        />
      ) : null}

      <Suspense fallback={null}>
        {createScreenOpen ? (
          <CreateScreenModal
            open={createScreenOpen}
            onClose={() => setCreateScreenOpen(false)}
            onCreate={handleCreateCustomScreen}
          />
        ) : null}

        {paletteOpen ? (
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            onRun={runCommand}
            customScreens={visibleCustomScreens}
            onOpenCustomScreen={openCustomScreen}
            onCreateScreen={() => setCreateScreenOpen(true)}
          />
        ) : null}
      </Suspense>
    </div>
  );
}
