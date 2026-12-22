// SPDX-License-Identifier: AGPL-3.0-or-later
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DataPack, ValidationIssue } from "@stadion-engine/data";
import { FOOTBALL_ENGINE_VERSION, type SavePackSnapshot } from "@stadion-engine/football";
import { type SaveMeta } from "@stadion-engine/kernel";
import type { ResolvedPacksResult, ResolveProgressEvent } from "@stadion-engine/pack-resolver";
import { isDevBuild } from "./dev/isDevBuild";
import { randomCampaignSeed } from "./dev/randomCampaignSeed";
import { useLocale } from "./i18n/LocaleProvider";
import { clubOptionsFromDataPack, clubOptionsFromGenerated } from "./lobby/clubOptions";
import {
  CAMPAIGN_BASE_YEAR,
  DEFAULT_HISTORY_YEARS,
  historyStartPayload,
  simulatesHistory,
  type HistoryOffsetDirection,
} from "./lobby/historyOffset";
import {
  nationSlugForClub,
  defaultPlayableNations,
  playableNationsFromPack,
  syncPlayableNations,
} from "./lobby/playableNations";
import {
  computeDirectoryPackHash,
  isTauriRuntime,
  loadDataPacksWithHashesFromDirectories,
  packWithHashFromFileList,
  pickDataPackFolder,
} from "./pack/loadPackFolder";
import {
  compareSavePackSnapshots,
  computeDataPackContentHash,
  createSavePackSnapshot,
  type SavePackStatusEntry,
} from "./save/packSnapshots";
import { isCampaignFile, suggestCampaignFileName } from "./save/campaignFile";
const SaveFileDialog = lazy(() =>
  import("./save/SaveFileDialog").then((module) => ({ default: module.SaveFileDialog })),
);
import {
  campaignDownloadName,
  deleteCampaignFile,
  exportCampaignFileBytes,
  importCampaignBytes,
  listCampaignSaves,
  persistCampaignFile,
  restoreCampaignFile,
} from "./save/rustCampaignSave";
import { LobbyScreen, type LobbyCampaignMode } from "./screens/LobbyScreen";
import { SplashScreen, SPLASH_MIN_MS } from "./screens/SplashScreen";
const loadGameShell = () => import("./shell/GameShell");
const loadCupDrawCeremony = () => import("./components/CupDrawCeremony");
const loadDayAdvanceModal = () => import("./components/DayAdvanceModal");
const GameShell = lazy(() => loadGameShell().then((module) => ({ default: module.GameShell })));
const CupDrawCeremony = lazy(() =>
  loadCupDrawCeremony().then((module) => ({ default: module.CupDrawCeremony })),
);
const DayAdvanceModal = lazy(() =>
  loadDayAdvanceModal().then((module) => ({ default: module.DayAdvanceModal })),
);
import { applySkinPack, clearPersistedSkin, restorePersistedSkin } from "./skin/applySkin";
import { pickSkinFolder, skinPackFromFileList } from "./skin/loadSkinFolder";
import { seasonMetaParams, type AppScreenId, type LobbyStepId } from "./state/types";
import { ensureUserDataFolder, type UserDataFolderInfo } from "./userData/ensureUserDataFolder";
import {
  catalogItemByPath,
  defaultWorldSelectionPaths,
  isBuiltinDefaultWorldPath,
  packIdFromBuiltinPath,
} from "@stadion-engine/default-world";
import {
  entryFromLoadedPack,
  listAvailableWorldPacks,
  listUserDataPacks,
  type UserDataPackEntry,
} from "./userData/listDataPacks";
import { openUserDataFolder } from "./userData/openUserDataFolder";
import { applyDisplayMode, readStoredDisplayMode } from "./window/displayMode";
import {
  rustAdvanceDays,
  rustCompleteCupDraws,
  rustBuyAthleteBySlug,
  rustGetSeasonView,
  rustSellAthleteBySlug,
  rustSetClubMatchdaySquad,
  rustSetClubTactics,
  rustSetPlayableNations,
  rustListNationClubs,
  rustQueryAllFixtures,
  rustQueryClub,
  rustQueryFixtures,
  rustQueryHonours,
  rustQueryCoefficientRanking,
  rustQueryMarket,
  rustQueryStandings,
  rustQueryStandingsMany,
  listenHistoryProgress,
  rustStartCampaign,
  rustStartNextSeason,
  withFullClubGraphics,
} from "./sim/rustSimBridge";
import { presentCampaignStart } from "./lobby/campaignStartSequence";
import { lobbyPackFromClubs } from "./sim/lobbyPack";
import {
  applyClub,
  applyFixtures,
  applyMarketBoard,
  applyStandings,
  allFixturesKey,
  usesAllFixtures,
  sliceClubKey,
  sliceRefetchNeeds,
  type SeasonSliceQuery,
  type SliceLoadedState,
} from "./sim/seasonSlices";
import {
  dayAdvanceMinMs,
  dayHasMatches,
  daysToAdvance,
  fixturesForClubCountry,
  fixturesOnDate,
  revealStepMs,
  sleep,
  waitRemaining,
  afterModalPaint,
} from "./sim/dayAdvance";
import {
  clubDrawsOnDate,
  followedClubId,
  pendingBackgroundCupDraws,
  pendingClubCupDraws,
} from "./sim/cupDraw";
import type {
  CampaignInitProgressEvent,
  FixtureView,
  LineupSlotView,
  SeasonView,
} from "./worker/messages";

export function App() {
  const { t, ready: localeReady } = useLocale();
  const activeSaveIdRef = useRef<string | null>(null);
  const [campaignUserPacks, setCampaignUserPacks] = useState<DataPack[]>([]);
  const [campaignNationCodes, setCampaignNationCodes] = useState<string[]>([]);
  const [campaignContinentalCodes, setCampaignContinentalCodes] = useState<string[]>([]);
  const [saveNameOpen, setSaveNameOpen] = useState(false);
  const [saveNameDraft, setSaveNameDraft] = useState("");
  const [sliceQuery, setSliceQuery] = useState<SeasonSliceQuery | null>(null);
  const [sliceEpoch, setSliceEpoch] = useState(0);
  const sliceLoadedRef = useRef<SliceLoadedState>({
    epoch: -1,
    competitionId: null,
    fixturesDate: null,
    clubKey: null,
    marketClubId: null,
    honoursLoaded: false,
  });

  function resetSliceLoaded() {
    sliceLoadedRef.current = {
      epoch: -1,
      competitionId: null,
      fixturesDate: null,
      clubKey: null,
      marketClubId: null,
      honoursLoaded: false,
    };
  }
  const pendingEnterGame = useRef(false);
  const pendingMarketStatus = useRef<string | null>(null);
  const [screen, setScreen] = useState<AppScreenId>("splash");
  const [splashBootReady, setSplashBootReady] = useState(false);
  const [lobbyStep, setLobbyStep] = useState<LobbyStepId>("menu");
  const [clubSelectReturnStep, setClubSelectReturnStep] = useState<"world-builder" | "dev">(
    "world-builder",
  );
  const [seed, setSeed] = useState(() => randomCampaignSeed());
  const [teams, setTeams] = useState(12);
  const [busy, setBusy] = useState(false);
  const [dayAdvance, setDayAdvance] = useState<{
    date: string;
    fixtures: FixtureView[];
    revealedCount: number;
    days: number;
  } | null>(null);
  const [cupDrawOpen, setCupDrawOpen] = useState(false);
  const [cupDrawBusy, setCupDrawBusy] = useState(false);
  const [playedFixtures, setPlayedFixtures] = useState<FixtureView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [season, setSeason] = useState<SeasonView | null>(null);
  const seasonRef = useRef<SeasonView | null>(null);
  seasonRef.current = season;
  const [focusedClubId, setFocusedClubId] = useState<string | null>(null);
  const [strategyByClubId, setStrategyByClubId] = useState<Record<string, string>>({});
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [dataPack, setDataPack] = useState<DataPack | null>(null);
  const [resolvedPacks, setResolvedPacks] = useState<ResolvedPacksResult | null>(null);
  const [selectedPackPaths, setSelectedPackPaths] = useState<Set<string>>(() => new Set());
  const [manualPacksByPath, setManualPacksByPath] = useState<Record<string, DataPack>>({});
  const [manualPackHashesByPath, setManualPackHashesByPath] = useState<Record<string, string>>({});
  const [activePackSnapshots, setActivePackSnapshots] = useState<SavePackSnapshot[]>([]);
  const [savePackStatusBySaveId, setSavePackStatusBySaveId] = useState<
    Record<string, SavePackStatusEntry[]>
  >({});
  const [autoGenerateMissing, setAutoGenerateMissing] = useState(false);
  const [resolveProgress, setResolveProgress] = useState<ResolveProgressEvent | null>(null);
  const [startProgress, setStartProgress] = useState<CampaignInitProgressEvent | null>(null);
  const [startingCampaign, setStartingCampaign] = useState(false);
  const [resolveErrors, setResolveErrors] = useState<ValidationIssue[]>([]);
  const [skinName, setSkinName] = useState<string | null>(null);
  const [campaignMode, setCampaignMode] = useState<LobbyCampaignMode>("manager");
  const [managedClubId, setManagedClubId] = useState<string | null>(null);
  const [historyDirection, setHistoryDirection] = useState<HistoryOffsetDirection>("now");
  const [observerSeasonNation, setObserverSeasonNation] = useState<string | null>(null);
  const [historyYears, setHistoryYears] = useState(DEFAULT_HISTORY_YEARS);
  const [playableNationSlugs, setPlayableNationSlugs] = useState<string[]>([]);
  const [userData, setUserData] = useState<UserDataFolderInfo | null>(null);
  const [userDataPacks, setUserDataPacks] = useState<UserDataPackEntry[]>([]);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);
  const skinInputRef = useRef<HTMLInputElement | null>(null);

  async function refreshSaves() {
    try {
      setSaves(await listCampaignSaves());
    } catch {
      setSaves([]);
    }
  }

  async function refreshUserDataPacks() {
    try {
      const packs = await listAvailableWorldPacks();
      setUserDataPacks(packs);
    } catch {
      try {
        setUserDataPacks(await listUserDataPacks());
      } catch {
        setUserDataPacks([]);
      }
    }
  }

  function applyDefaultWorldSelection(diskPacks: UserDataPackEntry[]) {
    const custom = diskPacks.filter((entry) => !isBuiltinDefaultWorldPath(entry.path));
    if (custom.length === 0) {
      setSelectedPackPaths(new Set(defaultWorldSelectionPaths()));
    }
  }

  function makeSaveMeta(nextSeason: SeasonView, id?: string): SaveMeta {
    return {
      id: id ?? activeSaveIdRef.current ?? crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      engineVersion: FOOTBALL_ENGINE_VERSION,
      sportId: "football",
      sportVersion: FOOTBALL_ENGINE_VERSION,
      seed: nextSeason.seed,
      label: t("desktop.seasonMeta", seasonMetaParams(nextSeason)),
      ...(activePackSnapshots.length > 0
        ? {
            packSnapshots: activePackSnapshots.map((s) => ({
              id: s.id,
              name: s.name,
              version: s.version,
              type: s.type,
              scopeCode: s.scopeCode,
              fileHash: s.fileHash,
            })),
          }
        : {}),
      ...(nextSeason.playableNationIds && nextSeason.playableNationIds.length > 0
        ? { playableNationSlugs: [...nextSeason.playableNationIds] }
        : {}),
    };
  }

  function applySeasonState(nextSeason: SeasonView, options?: { resetSelection?: boolean }) {
    setError(null);
    resetSliceLoaded();
    setSeason(nextSeason);
    setSliceEpoch((value) => value + 1);
    setSeed(nextSeason.seed);
    setTeams(nextSeason.teams);
    const nextStrategies: Record<string, string> = {};
    for (const club of nextSeason.clubs) {
      nextStrategies[club.id] = club.strategyId;
    }
    setStrategyByClubId(nextStrategies);

    const focusRound = nextSeason.lastPlayedRound;
    const focusFixture =
      nextSeason.fixtures.find(
        (fixture) => fixture.round === focusRound && fixture.homeScore !== null,
      ) ??
      nextSeason.fixtures.find(
        (fixture) => nextSeason.phase === "playing" && fixture.round === nextSeason.nextRound,
      ) ??
      nextSeason.fixtures.find((fixture) => fixture.homeScore !== null);

    const managed = nextSeason.managedClubId;
    if (managed) {
      setManagedClubId(managed);
      setFocusedClubId(managed);
      setCampaignMode("manager");
    }

    if (options?.resetSelection) {
      const firstClub = nextSeason.clubs[0];
      setFocusedClubId(managed ?? firstClub?.id ?? null);
      setSelectedFixtureId(focusFixture?.id ?? null);
      return;
    }

    setFocusedClubId((current) => {
      if (current && nextSeason.clubs.some((club) => club.id === current)) return current;
      return managed ?? nextSeason.clubs[0]?.id ?? null;
    });
    setSelectedFixtureId(focusFixture?.id ?? null);
  }

  async function applyRustSeason(options?: { resetSelection?: boolean }) {
    const nextSeason = await rustGetSeasonView();
    applySeasonState(nextSeason, options);
  }

  const reportSliceQuery = useCallback((query: SeasonSliceQuery) => {
    setSliceQuery((current) => {
      if (
        current &&
        current.screen === query.screen &&
        current.competitionId === query.competitionId &&
        current.clubId === query.clubId &&
        current.date === query.date &&
        current.managedClubId === query.managedClubId &&
        (current.leagueSub ?? null) === (query.leagueSub ?? null)
      ) {
        return current;
      }
      return query;
    });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadGameShell();
      void loadCupDrawCeremony();
      void loadDayAdvanceModal();
      void import("./save/SaveFileDialog");
    }, 8000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!season || dayAdvance || busy || cupDrawBusy) return;
    const clubId = followedClubId(season, focusedClubId);
    if (pendingClubCupDraws(season, clubId).length > 0) {
      setCupDrawOpen(true);
    }
    if (pendingBackgroundCupDraws(season, clubId).length === 0) return;
    let cancelled = false;
    void (async () => {
      try {
        await rustCompleteCupDraws(clubId);
        if (cancelled) return;
        applySeasonState(await rustGetSeasonView());
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [busy, cupDrawBusy, dayAdvance, focusedClubId, season]);

  useEffect(() => {
    if (!sliceQuery || screen !== "game") return;
    const query = sliceQuery;
    let cancelled = false;
    void (async () => {
      try {
        const needs = sliceRefetchNeeds(query, sliceLoadedRef.current, sliceEpoch);
        const currentSeason = seasonRef.current;
        if (
          query.competitionId &&
          currentSeason &&
          (query.screen === "league" || query.screen === "inbox" || query.screen === "custom") &&
          !Object.keys(currentSeason.standingsByCompetitionId).some(
            (id) => id === query.competitionId || id.startsWith(`${query.competitionId}__`),
          )
        ) {
          needs.standings = true;
        }
        if (currentSeason) {
          const clubId = sliceClubKey(query);
          const club = clubId ? currentSeason.clubs.find((item) => item.id === clubId) : null;
          if (
            clubId &&
            (query.screen === "club" || query.screen === "match" || query.screen === "custom") &&
            (!club || club.squad.length === 0)
          ) {
            needs.club = true;
          }
        }
        if (query.screen === "custom" && currentSeason) {
          const missingTable = currentSeason.competitions
            .filter((competition) => competition.kind === "roundRobin")
            .some((competition) => !currentSeason.standingsByCompetitionId[competition.id]);
          if (missingTable) needs.standings = true;
        }
        if (needs.fixtures && usesAllFixtures(query)) {
          const fixtures = await rustQueryAllFixtures();
          if (cancelled) return;
          const fixturesKey = allFixturesKey(query);
          setSeason((current) =>
            current ? applyFixtures(current, fixtures, fixturesKey) : current,
          );
          sliceLoadedRef.current = {
            ...sliceLoadedRef.current,
            fixturesDate: fixturesKey,
          };
        } else if (needs.fixtures && query.date) {
          const fixtures = await rustQueryFixtures(query.date);
          if (cancelled) return;
          setSeason((current) =>
            current ? applyFixtures(current, fixtures, query.date) : current,
          );
          sliceLoadedRef.current = {
            ...sliceLoadedRef.current,
            fixturesDate: query.date,
          };
          if (needs.opponent && query.managedClubId) {
            const mine = fixtures.find(
              (fixture) =>
                fixture.homeId === query.managedClubId || fixture.awayId === query.managedClubId,
            );
            const opponentId =
              mine && (mine.homeId === query.managedClubId ? mine.awayId : mine.homeId);
            if (opponentId) {
              const opponent = await rustQueryClub(opponentId);
              if (cancelled) return;
              setSeason((current) => (current ? applyClub(current, opponent) : current));
            }
          }
        }
        if (needs.standings && query.screen === "custom" && currentSeason) {
          const competitionIds = currentSeason.competitions
            .filter((competition) => competition.kind === "roundRobin")
            .map((competition) => competition.id);
          const tablesByCompetition = await rustQueryStandingsMany(competitionIds);
          if (cancelled) return;
          setSeason((current) => {
            if (!current) return current;
            let next = current;
            for (const [competitionId, tables] of Object.entries(tablesByCompetition)) {
              next = applyStandings(next, competitionId, tables);
            }
            return next;
          });
          sliceLoadedRef.current = {
            ...sliceLoadedRef.current,
            competitionId: query.competitionId,
          };
        } else if (needs.standings && query.competitionId) {
          const tables = await rustQueryStandings(query.competitionId);
          if (cancelled) return;
          setSeason((current) =>
            current ? applyStandings(current, query.competitionId!, tables) : current,
          );
          sliceLoadedRef.current = {
            ...sliceLoadedRef.current,
            competitionId: query.competitionId,
          };
        }
        if (needs.club) {
          const clubId = sliceClubKey(query);
          if (clubId) {
            const club = await rustQueryClub(clubId);
            if (cancelled) return;
            setSeason((current) => (current ? applyClub(current, club) : current));
            sliceLoadedRef.current = {
              ...sliceLoadedRef.current,
              clubKey: clubId,
            };
          }
        }
        if (needs.market) {
          const clubId = query.managedClubId ?? query.clubId;
          if (clubId) {
            const board = await rustQueryMarket(clubId);
            if (cancelled) return;
            setSeason((current) => (current ? applyMarketBoard(current, board) : current));
            sliceLoadedRef.current = {
              ...sliceLoadedRef.current,
              marketClubId: clubId,
            };
          }
        }
        if (needs.honours) {
          const honours = await rustQueryHonours();
          const coefficientRanking = await rustQueryCoefficientRanking();
          if (cancelled) return;
          setSeason((current) => (current ? { ...current, honours, coefficientRanking } : current));
          sliceLoadedRef.current = {
            ...sliceLoadedRef.current,
            honoursLoaded: true,
          };
        }
        if (!cancelled) {
          sliceLoadedRef.current = { ...sliceLoadedRef.current, epoch: sliceEpoch };
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [screen, sliceEpoch, sliceQuery]);

  const availableWorldPacks = useMemo<UserDataPackEntry[]>(() => {
    const byPath = new Map<string, UserDataPackEntry>();
    for (const entry of userDataPacks) {
      byPath.set(entry.path, entry);
    }
    for (const [path, pack] of Object.entries(manualPacksByPath)) {
      byPath.set(path, entryFromLoadedPack(pack, path));
    }
    return [...byPath.values()];
  }, [manualPacksByPath, userDataPacks]);

  const clubOptions = useMemo(() => {
    const activePack = resolvedPacks?.mergedPack ?? dataPack;
    if (activePack) {
      return clubOptionsFromDataPack(activePack);
    }
    try {
      return clubOptionsFromGenerated(seed, teams);
    } catch {
      return [];
    }
  }, [dataPack, resolvedPacks, seed, teams]);

  const activePackForNations = resolvedPacks?.mergedPack ?? dataPack;
  const playableNationOptions = useMemo(
    () => playableNationsFromPack(activePackForNations),
    [activePackForNations],
  );
  const lockedPlayableNationSlug = useMemo(
    () =>
      campaignMode === "manager" ? nationSlugForClub(activePackForNations, managedClubId) : null,
    [activePackForNations, campaignMode, managedClubId],
  );

  useEffect(() => {
    if (campaignMode !== "manager") return;
    if (managedClubId && clubOptions.some((club) => club.id === managedClubId)) return;
    setManagedClubId(clubOptions[0]?.id ?? null);
  }, [campaignMode, clubOptions, managedClubId]);

  // When the managed club (locked nation) or pack nations change, default to
  // home nation only — extras are opt-in on the playable-nations step.
  useEffect(() => {
    setPlayableNationSlugs(defaultPlayableNations(playableNationOptions, lockedPlayableNationSlug));
  }, [lockedPlayableNationSlug, playableNationOptions]);

  useEffect(() => {
    void refreshSaves();
    const restored = restorePersistedSkin();
    if (restored) setSkinName(restored.manifest.name);
    void applyDisplayMode(readStoredDisplayMode());
  }, []);

  useEffect(() => {
    if (!localeReady) return;
    let cancelled = false;

    async function boot() {
      // Keep splash visible at least SPLASH_MIN_MS (owned by SplashScreen).
      void SPLASH_MIN_MS;
      try {
        const folder = await ensureUserDataFolder(t("desktop.userDataReadme"));
        if (!cancelled && folder) {
          setUserData(folder);
        }
        const packs = await listAvailableWorldPacks();
        if (!cancelled) {
          setUserDataPacks(packs);
          applyDefaultWorldSelection(packs);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
      if (!cancelled) setSplashBootReady(true);
    }

    void boot();
    return () => {
      cancelled = true;
    };
    // Run once when i18n is ready (t is already bound in that render).
  }, [localeReady]);

  useEffect(() => {
    if (screen !== "lobby" || lobbyStep !== "load-saves") return;
    const withSnapshots = saves.filter((s) => (s.packSnapshots?.length ?? 0) > 0);
    if (withSnapshots.length === 0) {
      setSavePackStatusBySaveId({});
      return;
    }

    let cancelled = false;
    async function verifyDiskPackIntegrity() {
      const currentByPackId = new Map<string, { fileHash: string; version?: string }>();
      if (isTauriRuntime()) {
        for (const entry of userDataPacks) {
          if (!entry.validManifest) continue;
          const packId = entry.manifestId ?? entry.id;
          try {
            const fileHash = await computeDirectoryPackHash(entry.path);
            currentByPackId.set(packId, {
              fileHash,
              ...(entry.version !== undefined ? { version: entry.version } : {}),
            });
          } catch {
            // Skip unreadable folders cleanly
          }
        }
      }
      if (cancelled) return;
      const next: Record<string, SavePackStatusEntry[]> = {};
      for (const save of withSnapshots) {
        next[save.id] = compareSavePackSnapshots(save.packSnapshots ?? [], currentByPackId);
      }
      setSavePackStatusBySaveId(next);
    }

    void verifyDiskPackIntegrity();
    return () => {
      cancelled = true;
    };
  }, [lobbyStep, saves, screen, userDataPacks]);

  const finishSplash = useCallback(() => {
    setScreen((current) => (current === "splash" ? "lobby" : current));
  }, []);

  function startNewCampaignFromMenu() {
    setDataPack(null);
    setResolvedPacks(null);
    setActivePackSnapshots([]);
    setResolveErrors([]);
    setResolveProgress(null);
    setManagedClubId(null);
    setCampaignMode("manager");
    setHistoryDirection("now");
    setHistoryYears(DEFAULT_HISTORY_YEARS);
    setSeed(randomCampaignSeed());
    setError(null);
    setStatus(null);
    void (async () => {
      try {
        const packs = await listAvailableWorldPacks();
        setUserDataPacks(packs);
        applyDefaultWorldSelection(packs);
      } catch {
        setUserDataPacks([]);
      }
    })();
    setClubSelectReturnStep("world-builder");
    setLobbyStep("world-builder");
  }

  function startNewCampaignKeepingDevSeed() {
    setResolvedPacks(null);
    setCampaignMode("manager");
    setError(null);
    setStatus(null);
    setClubSelectReturnStep("dev");
    setLobbyStep("club-select");
  }

  /** Toggle a pack and its World Builder subtree: select all if incomplete, clear all if complete. */
  function toggleWorldPackSelection(paths: readonly string[]) {
    if (paths.length === 0) return;
    setResolveErrors([]);
    setError(null);
    setSelectedPackPaths((prev) => {
      const next = new Set(prev);
      const allSelected = paths.every((path) => prev.has(path));
      if (allSelected) {
        for (const path of paths) next.delete(path);
      } else {
        for (const path of paths) next.add(path);
      }
      return next;
    });
  }

  function setSelectedWorldPackPaths(paths: readonly string[]) {
    setResolveErrors([]);
    setError(null);
    setSelectedPackPaths(new Set(paths));
  }

  async function resolveSelectedWorld(pathsOverride?: string[]) {
    if (busy) return;
    const paths = pathsOverride ?? [...selectedPackPaths];
    const selectedEntries = availableWorldPacks.filter((entry) => paths.includes(entry.path));
    const hasPlayable = selectedEntries.some(
      (entry) => entry.validManifest && entry.type !== "atlas" && entry.playable,
    );

    if (!hasPlayable) {
      setResolvedPacks(null);
      setDataPack(null);
      setActivePackSnapshots([]);
      setResolveErrors([]);
      setManagedClubId(null);
      setCampaignMode("manager");
      setError(null);
      setStatus(null);
      setClubSelectReturnStep("world-builder");
      setLobbyStep("club-select");
      return;
    }

    setBusy(true);
    setError(null);
    setStatus(null);
    setResolveErrors([]);
    setResolveProgress(null);
    setClubSelectReturnStep("world-builder");

    try {
      const manualPacks: DataPack[] = [];
      const snapshots: SavePackSnapshot[] = [];
      const diskPaths: string[] = [];
      const nationCodes: string[] = [];
      const continentalCodes: string[] = [];
      for (const path of paths) {
        if (isBuiltinDefaultWorldPath(path)) {
          const id = packIdFromBuiltinPath(path);
          if (id?.startsWith("default-country-")) {
            nationCodes.push(id.slice("default-country-".length).toUpperCase());
          }
          if (id?.startsWith("default-continental-")) {
            continentalCodes.push(id.slice("default-continental-".length).toUpperCase());
          }
          if (id) {
            const catalog = catalogItemByPath(path);
            if (catalog) {
              const hash = await computeDataPackContentHash({
                manifest: {
                  schemaVersion: 2,
                  id: catalog.id,
                  name: catalog.name,
                  shortName: catalog.shortName,
                  version: "1.0.0",
                  type: catalog.type,
                  scope: catalog.scope,
                  playable: catalog.playable,
                  standalone: catalog.standalone,
                  sport: "football",
                  license: catalog.license,
                  author: "Stadion Engine",
                  files: {},
                },
                teams: [],
                athletes: [],
                competitions: [],
              });
              snapshots.push({
                id: catalog.id,
                name: catalog.name,
                version: "1.0.0",
                type: catalog.type,
                scopeCode: catalog.scope.code,
                fileHash: hash,
              });
            }
          }
          continue;
        }
        const manual = manualPacksByPath[path];
        if (manual) {
          manualPacks.push(manual);
          const hash = manualPackHashesByPath[path] ?? (await computeDataPackContentHash(manual));
          snapshots.push(createSavePackSnapshot(manual, hash));
        } else {
          diskPaths.push(path);
        }
      }
      const diskLoaded =
        diskPaths.length > 0 ? await loadDataPacksWithHashesFromDirectories(diskPaths) : [];
      for (const item of diskLoaded) {
        snapshots.push(createSavePackSnapshot(item.pack, item.fileHash));
      }
      const packs = [...manualPacks, ...diskLoaded.map((item) => item.pack)];
      setCampaignUserPacks(packs);
      for (const pack of packs) {
        if (pack.manifest.type === "continental") {
          const code = pack.manifest.scope?.continentCode ?? pack.manifest.scope?.code;
          if (code) continentalCodes.push(code.toUpperCase());
        }
        for (const nation of playableNationsFromPack(pack)) {
          if (pack.manifest.type === "continental") continue;
          nationCodes.push(nation.slug);
        }
      }
      setCampaignNationCodes([...new Set(nationCodes)]);
      setCampaignContinentalCodes([...new Set(continentalCodes)]);
      setActivePackSnapshots(snapshots);
      const catalog =
        nationCodes.length > 0
          ? await rustListNationClubs(nationCodes)
          : { clubs: [], competitions: [] };
      const pack = lobbyPackFromClubs(catalog, packs);
      if (pack.teams.length === 0) {
        throw new Error(t("desktop.wizard.playableNationsRequired"));
      }
      const resolved: ResolvedPacksResult = {
        ok: true,
        mergedPack: pack,
        sourcePackCount: paths.length,
        territories: pack.territories ?? [],
        countries: pack.countries ?? [],
        regions: pack.regions ?? [],
        linkBindings: [],
        generatedScopes: [],
        usedFallbacks: [],
        errors: [],
        warnings: [],
        infos: [],
      };
      setResolveErrors([]);
      setResolvedPacks(resolved);
      setDataPack(pack);
      setTeams(pack.teams.length);
      setCampaignMode("manager");
      setManagedClubId(null);
      setLobbyStep("club-select");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setResolveProgress(null);
    }
  }

  function startObserverCampaign() {
    if (busy) return;
    const nextSeed = isDevBuild ? seed : randomCampaignSeed();
    if (!isDevBuild) setSeed(nextSeed);
    setCampaignMode("observer");
    setManagedClubId(null);
    pendingEnterGame.current = true;
    setStartingCampaign(true);
    const simulateHistory = simulatesHistory(historyDirection, historyYears);
    setStartProgress({
      phase: "building_universe",
      current: 0,
      total: simulateHistory ? 5 : 4,
    });
    setBusy(true);
    setError(null);
    setStatus(null);
    void (async () => {
      const historyProgress: { current: Partial<CampaignInitProgressEvent> | null } = {
        current: null,
      };
      const unlistenHistory = await listenHistoryProgress((progress) => {
        historyProgress.current = {
          historyMonth: progress.month,
          historyYear: progress.year,
          historySeasonYear: progress.seasonYear,
          historySeason: progress.seasonIndex,
          historySeasonCount: progress.seasonCount,
          historyFraction: progress.fraction,
        };
        setStartProgress((current) =>
          current?.phase === "simulating_history"
            ? { ...current, ...historyProgress.current }
            : current,
        );
      });
      try {
        await presentCampaignStart(
          (event) => setStartProgress(event),
          async () => {
            const nations =
              playableNationSlugs.length > 0
                ? [...playableNationSlugs]
                : lockedPlayableNationSlug
                  ? [lockedPlayableNationSlug]
                  : playableNationOptions[0]
                    ? [playableNationOptions[0].slug]
                    : [];
            if (nations.length === 0) {
              throw new Error(t("desktop.wizard.playableNationsRequired"));
            }
            activeSaveIdRef.current = null;
            await rustStartCampaign({
              seed: nextSeed,
              season_year: CAMPAIGN_BASE_YEAR,
              generate_nation_codes: campaignNationCodes.length > 0 ? campaignNationCodes : nations,
              ...(campaignUserPacks.length > 0 ? { user_packs: campaignUserPacks } : {}),
              playable_nation_slugs: nations,
              continental_codes: campaignContinentalCodes,
              history_reference_nation:
                campaignMode === "observer"
                  ? observerSeasonNation && nations.includes(observerSeasonNation)
                    ? observerSeasonNation
                    : nations.length === 1
                      ? nations[0]
                      : null
                  : (lockedPlayableNationSlug ?? nations[0] ?? null),
              ...historyStartPayload(historyDirection, historyYears),
            });
            await applyRustSeason({ resetSelection: true });
          },
          undefined,
          simulateHistory,
          { historyProgress: () => historyProgress.current },
        );
        setStartingCampaign(false);
        setStartProgress(null);
        setLobbyStep("menu");
        setScreen("game");
      } catch (err) {
        setStartingCampaign(false);
        setStartProgress(null);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        unlistenHistory();
        setBusy(false);
        pendingEnterGame.current = false;
      }
    })();
  }

  function startCampaign() {
    if (busy) return;
    if (campaignMode === "manager" && !managedClubId) {
      setError(t("desktop.pickClubHint"));
      return;
    }
    pendingEnterGame.current = true;
    setStartingCampaign(true);
    const simulateHistory = simulatesHistory(historyDirection, historyYears);
    setStartProgress({
      phase: "building_universe",
      current: 0,
      total: simulateHistory ? 5 : 4,
    });
    setBusy(true);
    setError(null);
    setStatus(null);
    void (async () => {
      const historyProgress: { current: Partial<CampaignInitProgressEvent> | null } = {
        current: null,
      };
      const unlistenHistory = await listenHistoryProgress((progress) => {
        historyProgress.current = {
          historyMonth: progress.month,
          historyYear: progress.year,
          historySeasonYear: progress.seasonYear,
          historySeason: progress.seasonIndex,
          historySeasonCount: progress.seasonCount,
          historyFraction: progress.fraction,
        };
        setStartProgress((current) =>
          current?.phase === "simulating_history"
            ? { ...current, ...historyProgress.current }
            : current,
        );
      });
      try {
        await presentCampaignStart(
          (event) => setStartProgress(event),
          async () => {
            const nations =
              playableNationSlugs.length > 0
                ? [...playableNationSlugs]
                : lockedPlayableNationSlug
                  ? [lockedPlayableNationSlug]
                  : playableNationOptions[0]
                    ? [playableNationOptions[0].slug]
                    : [];
            if (nations.length === 0) {
              throw new Error(t("desktop.wizard.playableNationsRequired"));
            }
            activeSaveIdRef.current = null;
            await rustStartCampaign({
              seed,
              season_year: CAMPAIGN_BASE_YEAR,
              generate_nation_codes: campaignNationCodes.length > 0 ? campaignNationCodes : nations,
              continental_codes: campaignContinentalCodes,
              ...(campaignUserPacks.length > 0 ? { user_packs: campaignUserPacks } : {}),
              ...(campaignMode === "manager" && managedClubId
                ? { managed_club_slug: managedClubId }
                : {}),
              playable_nation_slugs: nations,
              history_reference_nation:
                campaignMode === "observer"
                  ? observerSeasonNation && nations.includes(observerSeasonNation)
                    ? observerSeasonNation
                    : nations.length === 1
                      ? nations[0]
                      : null
                  : (lockedPlayableNationSlug ?? nations[0] ?? null),
              ...historyStartPayload(historyDirection, historyYears),
            });
            await applyRustSeason({ resetSelection: true });
          },
          undefined,
          simulateHistory,
          { historyProgress: () => historyProgress.current },
        );
        setStartingCampaign(false);
        setStartProgress(null);
        setLobbyStep("menu");
        setScreen("game");
      } catch (err) {
        setStartingCampaign(false);
        setStartProgress(null);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        unlistenHistory();
        setBusy(false);
        pendingEnterGame.current = false;
      }
    })();
  }

  function handlePlayableNationsChange(slugs: string[]) {
    setPlayableNationSlugs(
      syncPlayableNations({
        available: playableNationOptions,
        selected: slugs,
        lockedSlug: lockedPlayableNationSlug,
      }),
    );
  }

  async function ensureMatchDayReady(fixture: FixtureView) {
    const managed = season?.managedClubId;
    if (!managed) return;
    const club = await rustQueryClub(managed);
    setSeason((current) => (current ? applyClub(current, club) : current));
    const opponentId = fixture.homeId === managed ? fixture.awayId : fixture.homeId;
    const opponent = await rustQueryClub(opponentId);
    setSeason((current) => (current ? applyClub(current, opponent) : current));
  }

  async function handleSetPlayableNationsInSave(slugs: string[]) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await rustSetPlayableNations(slugs);
      await applyRustSeason();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function addManualPackToWorldBuilder(pack: DataPack, fileHash?: string) {
    const manualPath = `manual:${pack.manifest.id}`;
    setManualPacksByPath((prev) => ({ ...prev, [manualPath]: pack }));
    if (fileHash) {
      setManualPackHashesByPath((prev) => ({ ...prev, [manualPath]: fileHash }));
    }
    setSelectedPackPaths((prev) => new Set([...prev, manualPath]));
    setError(null);
    setStatus(
      t("desktop.status.dataPackReady", {
        name: pack.manifest.name,
        teams: pack.teams.length,
      }),
    );
  }

  async function handlePickDataPack() {
    if (busy) return;
    if (!isTauriRuntime()) {
      packInputRef.current?.click();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const pack = await pickDataPackFolder();
      if (!pack) return;
      const hash = await computeDataPackContentHash(pack);
      addManualPackToWorldBuilder(pack, hash);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handlePackFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setError(null);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    try {
      const { pack, fileHash } = await packWithHashFromFileList(fileList);
      addManualPackToWorldBuilder(pack, fileHash);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function clearDataPack() {
    setDataPack(null);
    setResolvedPacks(null);
    setActivePackSnapshots([]);
  }

  async function handlePickSkin() {
    if (busy) return;
    if (!isTauriRuntime()) {
      skinInputRef.current?.click();
      return;
    }
    try {
      const pack = await pickSkinFolder();
      if (!pack) return;
      applySkinPack(pack);
      setSkinName(pack.manifest.name);
      setError(null);
      setStatus(t("desktop.status.skinApplied", { name: pack.manifest.name }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleSkinFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    try {
      const pack = await skinPackFromFileList(fileList);
      applySkinPack(pack);
      setSkinName(pack.manifest.name);
      setError(null);
      setStatus(t("desktop.status.skinApplied", { name: pack.manifest.name }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function clearSkin() {
    clearPersistedSkin();
    setSkinName(null);
    setStatus(t("desktop.status.defaultSkin"));
  }

  function advanceDay() {
    if (busy || !season || season.phase !== "playing") return;
    void (async () => {
      let current = season;
      const clubId = followedClubId(current, focusedClubId);
      if (pendingClubCupDraws(current, clubId).length > 0) {
        setCupDrawOpen(true);
        return;
      }
      if (pendingBackgroundCupDraws(current, clubId).length > 0) {
        setBusy(true);
        setError(null);
        try {
          await rustCompleteCupDraws(clubId);
          current = await rustGetSeasonView();
          applySeasonState(current);
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          setBusy(false);
          return;
        }
        setBusy(false);
        if (pendingClubCupDraws(current, clubId).length > 0) {
          setCupDrawOpen(true);
          return;
        }
      }
      const playedDate = current.currentDate;
      const days = daysToAdvance(current, clubId);
      const startedAt = Date.now();
      setBusy(true);
      setError(null);
      setStatus(null);
      setPlayedFixtures(null);
      setDayAdvance({ date: playedDate, fixtures: [], revealedCount: 0, days });
      try {
        const sim = rustAdvanceDays(days);
        let pending = fixturesForClubCountry(
          current,
          fixturesOnDate(current.fixtures, playedDate),
          clubId,
        );
        if (pending.length === 0 && dayHasMatches(current, playedDate)) {
          pending = fixturesForClubCountry(
            current,
            fixturesOnDate(await rustQueryFixtures(playedDate), playedDate),
            clubId,
          );
        }
        setDayAdvance({ date: playedDate, fixtures: pending, revealedCount: 0, days });

        await sim;
        const queried =
          pending.length > 0 || dayHasMatches(current, playedDate)
            ? fixturesOnDate(await rustQueryFixtures(playedDate), playedDate)
            : [];
        const results = fixturesForClubCountry(current, queried, clubId);
        setPlayedFixtures(queried);
        setDayAdvance({ date: playedDate, fixtures: results, revealedCount: 0, days });

        const step = revealStepMs(results.length);
        for (let revealed = 1; revealed <= results.length; revealed += 1) {
          setDayAdvance({ date: playedDate, fixtures: results, revealedCount: revealed, days });
          await sleep(step);
        }
        if (results.length > 0) await sleep(step);

        const nextSeason = await rustGetSeasonView();
        await waitRemaining(startedAt, dayAdvanceMinMs(results.length));
        setDayAdvance(null);
        await afterModalPaint();
        applySeasonState(nextSeason);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setDayAdvance(null);
      } finally {
        setBusy(false);
      }
    })();
  }

  function startNextSeason() {
    if (busy || !season || season.phase !== "ended") return;
    setBusy(true);
    setError(null);
    setStatus(null);
    void (async () => {
      try {
        await rustStartNextSeason();
        await applyRustSeason({ resetSelection: true });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    })();
  }

  function setClubMatchdaySquad(
    clubId: string,
    slots: LineupSlotView[],
    benchAthleteIds: string[],
  ) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    void (async () => {
      try {
        await rustSetClubMatchdaySquad(clubId, slots, benchAthleteIds);
        await applyRustSeason();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    })();
  }

  function handleFocusClub(id: string) {
    setFocusedClubId(id);
    setSeason((current) => (current ? withFullClubGraphics(current, id) : current));
  }

  function buyAthlete(athleteId: string) {
    const buyerId = season?.managedClubId ?? focusedClubId;
    if (busy || !season || !buyerId) return;
    const name =
      season.clubs.flatMap((club) => club.squad).find((player) => player.athleteId === athleteId)
        ?.name ?? athleteId;
    pendingMarketStatus.current = t("desktop.market.bought", { name });
    setBusy(true);
    setError(null);
    setStatus(null);
    void (async () => {
      try {
        await rustBuyAthleteBySlug(buyerId, athleteId);
        await applyRustSeason();
        setStatus(pendingMarketStatus.current);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        pendingMarketStatus.current = null;
        setBusy(false);
      }
    })();
  }

  function sellAthlete(athleteId: string) {
    const sellerId = season?.managedClubId ?? focusedClubId;
    if (busy || !season || !sellerId) return;
    const name =
      season.clubs
        .find((club) => club.id === sellerId)
        ?.squad.find((player) => player.athleteId === athleteId)?.name ?? athleteId;
    pendingMarketStatus.current = t("desktop.market.sold", { name });
    setBusy(true);
    setError(null);
    setStatus(null);
    void (async () => {
      try {
        await rustSellAthleteBySlug(sellerId, athleteId);
        await applyRustSeason();
        setStatus(pendingMarketStatus.current);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        pendingMarketStatus.current = null;
        setBusy(false);
      }
    })();
  }

  function openSaveDialog() {
    if (!season) return;
    const suggested = activeSaveIdRef.current
      ? `${activeSaveIdRef.current}.stadion`
      : suggestCampaignFileName(t("desktop.seasonMeta", seasonMetaParams(season)), season.seed);
    setSaveNameDraft(suggested);
    setSaveNameOpen(true);
  }

  async function confirmSave() {
    if (!season) return;
    try {
      setBusy(true);
      const stored = await persistCampaignFile(makeSaveMeta(season), saveNameDraft);
      activeSaveIdRef.current = stored.id;
      setSaveNameOpen(false);
      await refreshSaves();
      setStatus(t("desktop.status.saved", { label: stored.label ?? stored.id }));
      setError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message === "empty save name" ? t("desktop.saveAs.empty") : message);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    if (!season) return;
    try {
      const meta = makeSaveMeta(season);
      const bytes = await exportCampaignFileBytes(meta);
      const blob = new Blob([Uint8Array.from(bytes)], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = campaignDownloadName(meta);
      anchor.click();
      URL.revokeObjectURL(url);
      setStatus(t("desktop.status.exported", { name: anchor.download }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleImportFile(file: File) {
    if (busy) return;
    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      setBusy(true);
      setError(null);
      await importCampaignBytes(buffer);
      const next = await rustGetSeasonView();
      applySeasonState(next, { resetSelection: true });
      setLobbyStep("menu");
      setScreen("game");
      if (isCampaignFile(buffer)) {
        const stored = await persistCampaignFile(makeSaveMeta(next), file.name);
        activeSaveIdRef.current = stored.id;
        await refreshSaves();
        setStatus(t("desktop.status.imported", { label: stored.label ?? stored.id }));
      } else {
        activeSaveIdRef.current = null;
        setSaveNameDraft(
          suggestCampaignFileName(t("desktop.seasonMeta", seasonMetaParams(next)), next.seed),
        );
        setSaveNameOpen(true);
        setStatus(t("desktop.status.imported", { label: file.name }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleLoad(id: string) {
    if (busy) return;
    try {
      setBusy(true);
      setError(null);
      const meta = await restoreCampaignFile(id);
      activeSaveIdRef.current = meta.id;
      await applyRustSeason({ resetSelection: true });
      setStatus(t("desktop.status.loaded", { label: meta.label ?? meta.id }));
      setLobbyStep("menu");
      setScreen("game");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteCampaignFile(id);
      if (activeSaveIdRef.current === id) activeSaveIdRef.current = null;
      await refreshSaves();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleExit() {
    if (isTauriRuntime()) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
      return;
    }
    window.close();
  }

  function returnToLobby() {
    setScreen("lobby");
    setLobbyStep("menu");
    setSeason(null);
    activeSaveIdRef.current = null;
    setStatus(null);
    setError(null);
    setBusy(false);
    setDataPack(null);
    setResolvedPacks(null);
    setActivePackSnapshots([]);
    setResolveErrors([]);
    setResolveProgress(null);
    setCampaignMode("manager");
    if (!isDevBuild) setSeed(randomCampaignSeed());
    pendingEnterGame.current = false;
    void refreshSaves();
    void refreshUserDataPacks();
  }

  function setClubTactics(
    clubId: string,
    strategyId: string,
    tactics: {
      mentality: number;
      pressing: number;
      defensiveLine: number;
      width: number;
      verticalSpread: number;
    },
  ) {
    if (busy) return;
    setError(null);
    setStrategyByClubId((current) => ({ ...current, [clubId]: strategyId }));
    void (async () => {
      try {
        setBusy(true);
        await rustSetClubTactics(clubId, strategyId, tactics);
        await applyRustSeason();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    })();
  }

  if (screen === "splash") {
    return <SplashScreen bootReady={splashBootReady} onFinished={finishSplash} />;
  }

  if (screen === "lobby") {
    return (
      <LobbyScreen
        step={lobbyStep}
        seed={seed}
        teams={teams}
        dataPack={dataPack}
        resolvedPacks={resolvedPacks}
        skinName={skinName}
        busy={busy}
        error={error}
        status={status}
        saves={saves}
        savePackStatusBySaveId={savePackStatusBySaveId}
        campaignMode={campaignMode}
        managedClubId={managedClubId}
        historyDirection={historyDirection}
        historyYears={historyYears}
        seasonStartNation={observerSeasonNation}
        onSeasonStartNationChange={setObserverSeasonNation}
        playableNationOptions={playableNationOptions}
        playableNationSlugs={playableNationSlugs}
        lockedPlayableNationSlug={lockedPlayableNationSlug}
        clubOptions={clubOptions}
        userDataRoot={userData?.root ?? null}
        availableWorldPacks={availableWorldPacks}
        selectedPackPaths={selectedPackPaths}
        autoGenerateMissing={autoGenerateMissing}
        resolveProgress={resolveProgress}
        startProgress={startProgress}
        startingCampaign={startingCampaign}
        resolveErrors={resolveErrors}
        packInputRef={packInputRef}
        importInputRef={importInputRef}
        skinInputRef={skinInputRef}
        onStepChange={setLobbyStep}
        onBackFromClubSelect={() => setLobbyStep(clubSelectReturnStep)}
        onSeedChange={setSeed}
        onRandomizeSeed={() => setSeed(randomCampaignSeed())}
        onTeamsChange={setTeams}
        onCampaignModeChange={setCampaignMode}
        onManagedClubChange={setManagedClubId}
        onHistoryDirectionChange={setHistoryDirection}
        onHistoryYearsChange={setHistoryYears}
        onPlayableNationsChange={handlePlayableNationsChange}
        onConfirmClubContinue={() => {
          if (campaignMode === "manager" && !managedClubId) {
            setError(t("desktop.pickClubHint"));
            return;
          }
          if (playableNationOptions.length > 1) {
            setError(null);
            setPlayableNationSlugs(
              defaultPlayableNations(playableNationOptions, lockedPlayableNationSlug),
            );
            setLobbyStep("playable-nations");
            return;
          }
          startCampaign();
        }}
        onBackFromPlayableNations={() => setLobbyStep("club-select")}
        onToggleWorldPack={toggleWorldPackSelection}
        onSetSelectedWorldPacks={setSelectedWorldPackPaths}
        onAutoGenerateChange={setAutoGenerateMissing}
        onContinueWorldBuilder={() => void resolveSelectedWorld()}
        onStartNewCampaign={startNewCampaignFromMenu}
        onStartDevCampaign={startNewCampaignKeepingDevSeed}
        onStartObserver={startObserverCampaign}
        onConfirmClubStart={() => {
          if (playableNationSlugs.length === 0 && playableNationOptions.length > 1) {
            setError(t("desktop.wizard.playableNationsRequired"));
            return;
          }
          startCampaign();
        }}
        onOpenUserDataFolder={() => void openUserDataFolder("dataPacks")}
        onRefreshUserDataPacks={() => void refreshUserDataPacks()}
        onPickDataPack={() => void handlePickDataPack()}
        onClearDataPack={clearDataPack}
        onPickSkin={() => void handlePickSkin()}
        onClearSkin={clearSkin}
        onLoad={(id) => void handleLoad(id)}
        onDelete={(id) => void handleDelete(id)}
        onPackFiles={(files) => void handlePackFiles(files)}
        onSkinFiles={(files) => void handleSkinFiles(files)}
        onImportFile={(file) => void handleImportFile(file)}
        onExit={() => void handleExit()}
      />
    );
  }

  if (!season) {
    return (
      <div className="app">
        <p className="empty">
          {busy ? t("desktop.status.loadingCampaign") : t("desktop.status.noCampaign")}
        </p>
        <button className="btn btn-secondary" type="button" onClick={returnToLobby}>
          {t("desktop.lobby")}
        </button>
      </div>
    );
  }

  return (
    <>
      <Suspense fallback={null}>
        <GameShell
          season={season}
          busy={busy}
          error={error}
          status={status}
          focusedClubId={focusedClubId}
          onFocusClub={handleFocusClub}
          strategyByClubId={strategyByClubId}
          selectedFixtureId={selectedFixtureId}
          onSelectFixture={setSelectedFixtureId}
          onContinue={advanceDay}
          dayAdvanceOpen={dayAdvance !== null}
          cupDrawOpen={cupDrawOpen}
          onWatchCupDraw={() => setCupDrawOpen(true)}
          playedFixtures={playedFixtures}
          onStartNextSeason={startNextSeason}
          onSave={openSaveDialog}
          onExport={() => void handleExport()}
          onLobby={returnToLobby}
          onSetClubTactics={setClubTactics}
          onSetClubMatchdaySquad={setClubMatchdaySquad}
          onBuyAthlete={buyAthlete}
          onSellAthlete={sellAthlete}
          onPlayableNationsChange={(slugs) => void handleSetPlayableNationsInSave(slugs)}
          onSliceQuery={reportSliceQuery}
          onEnsureMatchDayReady={ensureMatchDayReady}
        />
      </Suspense>
      {dayAdvance ? (
        <Suspense fallback={null}>
          <DayAdvanceModal
            date={dayAdvance.date}
            fixtures={dayAdvance.fixtures}
            revealedCount={dayAdvance.revealedCount}
            days={dayAdvance.days}
            clubs={season.clubs}
            competitions={season.competitions}
            draws={clubDrawsOnDate(
              season,
              dayAdvance.date,
              followedClubId(season, focusedClubId),
            ).map((draw) => draw.competitionName)}
          />
        </Suspense>
      ) : null}
      {cupDrawOpen && season && !dayAdvance ? (
        <Suspense fallback={null}>
          <CupDrawCeremony
            season={season}
            draws={
              pendingClubCupDraws(season, followedClubId(season, focusedClubId)).length > 0
                ? pendingClubCupDraws(season, followedClubId(season, focusedClubId))
                : clubDrawsOnDate(season, season.currentDate, followedClubId(season, focusedClubId))
            }
            busy={cupDrawBusy}
            onRunDraw={async () => {
              setCupDrawBusy(true);
              try {
                await rustCompleteCupDraws();
                const nextSeason = await rustGetSeasonView();
                applySeasonState(nextSeason);
              } finally {
                setCupDrawBusy(false);
              }
            }}
            onClose={() => {
              setCupDrawOpen(false);
              setCupDrawBusy(true);
              void (async () => {
                try {
                  await rustCompleteCupDraws();
                  applySeasonState(await rustGetSeasonView());
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                } finally {
                  setCupDrawBusy(false);
                }
              })();
            }}
          />
        </Suspense>
      ) : null}
      {saveNameOpen ? (
        <Suspense fallback={null}>
          <SaveFileDialog
            fileName={saveNameDraft}
            busy={busy}
            onFileNameChange={setSaveNameDraft}
            onCancel={() => setSaveNameOpen(false)}
            onConfirm={() => void confirmSave()}
          />
        </Suspense>
      ) : null}
    </>
  );
}
