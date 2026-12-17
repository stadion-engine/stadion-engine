// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DataPack, ValidationIssue } from "@stadion-engine/data";
import {
  createFootballSaveGame,
  type FootballSavePayload,
  type SavePackSnapshot,
} from "@stadion-engine/football";
import { type SaveMeta } from "@stadion-engine/kernel";
import type { ResolvedPacksResult, ResolveProgressEvent } from "@stadion-engine/pack-resolver";
import { isDevBuild } from "./dev/isDevBuild";
import { randomCampaignSeed } from "./dev/randomCampaignSeed";
import { useLocale } from "./i18n/LocaleProvider";
import { clubOptionsFromDataPack, clubOptionsFromGenerated } from "./lobby/clubOptions";
import {
  nationSlugForClub,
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
import { createDefaultSaveRepository, type AsyncSaveGameRepository } from "./save/saveRepository";
import { decodeStadionSave, encodeStadionSave, stadionDownloadName } from "./save/stadionFile";
import { LobbyScreen, type LobbyCampaignMode } from "./screens/LobbyScreen";
import { SplashScreen, SPLASH_MIN_MS } from "./screens/SplashScreen";
import { GameShell } from "./shell/GameShell";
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
  resolveSimBackend,
  rustAdvanceDays,
  rustBuyAthleteBySlug,
  rustGetSeasonView,
  rustPlaceholderSave,
  rustSellAthleteBySlug,
  rustSetClubMatchdaySquad,
  rustSetClubTactics,
  rustSetPlayableNations,
  rustStartCampaign,
  rustStartNextSeason,
} from "./sim/rustSimBridge";
import type {
  CampaignInitProgressEvent,
  LineupSlotView,
  SeasonView,
  WorkerResponse,
} from "./worker/messages";
import SeasonWorker from "./worker/seasonWorker?worker";

export function App() {
  const { t, ready: localeReady } = useLocale();
  const simBackend = resolveSimBackend();
  useEffect(() => {
    console.info("[stadion-sim] backend", simBackend, {
      env: (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_STADION_SIM,
    });
  }, [simBackend]);
  const workerRef = useRef<Worker | null>(null);
  const saveRepoRef = useRef<AsyncSaveGameRepository>(createDefaultSaveRepository());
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
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [season, setSeason] = useState<SeasonView | null>(null);
  const [savePayload, setSavePayload] = useState<FootballSavePayload | null>(null);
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
  const [playableNationSlugs, setPlayableNationSlugs] = useState<string[]>([]);
  const [userData, setUserData] = useState<UserDataFolderInfo | null>(null);
  const [userDataPacks, setUserDataPacks] = useState<UserDataPackEntry[]>([]);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);
  const skinInputRef = useRef<HTMLInputElement | null>(null);

  async function refreshSaves() {
    try {
      setSaves(await saveRepoRef.current.list());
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

  function currentSaveGame() {
    if (!season || !savePayload) return null;
    return createFootballSaveGame({
      id: crypto.randomUUID(),
      seed: season.seed,
      label: t("desktop.seasonMeta", seasonMetaParams(season)),
      payload: savePayload,
    });
  }

  function applySeasonState(
    nextSeason: SeasonView,
    nextSave: FootballSavePayload,
    options?: { resetSelection?: boolean },
  ) {
    setError(null);
    setSeason(nextSeason);
    setSavePayload(nextSave);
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

  function applyWorkerOk(
    data: Extract<WorkerResponse, { type: "ok" }>,
    options?: { resetSelection?: boolean },
  ) {
    applySeasonState(data.season, data.savePayload, options);
  }

  async function applyRustSeason(options?: { resetSelection?: boolean }) {
    const nextSeason = await rustGetSeasonView();
    applySeasonState(nextSeason, rustPlaceholderSave(nextSeason), options);
  }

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

  useEffect(() => {
    setPlayableNationSlugs((current) =>
      syncPlayableNations({
        available: playableNationOptions,
        selected: current,
        lockedSlug: lockedPlayableNationSlug,
      }),
    );
  }, [lockedPlayableNationSlug, playableNationOptions]);

  useEffect(() => {
    const worker = new SeasonWorker();
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const data = event.data;
      if (data.type === "resolveProgress") {
        setResolveProgress(data.progress);
        return;
      }
      if (data.type === "startProgress") {
        setStartProgress(data.progress);
        return;
      }
      if (data.type === "packsResolved") {
        setBusy(false);
        setResolveProgress(null);
        if (!data.result.ok || !data.result.mergedPack) {
          setResolveErrors(data.result.errors);
          setError(
            data.result.errors.map((e) => e.message).join("; ") || "Failed to resolve packs",
          );
          return;
        }
        setResolveErrors([]);
        setError(null);
        setResolvedPacks(data.result);
        setDataPack(data.result.mergedPack);
        setTeams(data.result.mergedPack.teams.length);
        setCampaignMode("manager");
        setManagedClubId(null);
        setLobbyStep("club-select");
        return;
      }
      setBusy(false);
      if (data.type === "error") {
        pendingEnterGame.current = false;
        pendingMarketStatus.current = null;
        setStartingCampaign(false);
        setStartProgress(null);
        setError(data.message);
        return;
      }
      const entering = pendingEnterGame.current;
      pendingEnterGame.current = false;
      const marketStatus = pendingMarketStatus.current;
      pendingMarketStatus.current = null;
      applyWorkerOk(data, { resetSelection: entering });
      if (marketStatus) setStatus(marketStatus);
      if (entering) {
        setStartingCampaign(false);
        setStartProgress(null);
        setLobbyStep("menu");
        setScreen("game");
      }
    };
    worker.onerror = (event) => {
      pendingEnterGame.current = false;
      setStartingCampaign(false);
      setStartProgress(null);
      setBusy(false);
      setError(event.message || "Worker failed");
    };

    void refreshSaves();
    const restored = restorePersistedSkin();
    if (restored) setSkinName(restored.manifest.name);
    void applyDisplayMode(readStoredDisplayMode());

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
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
    if (!workerRef.current || busy) return;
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
      const builtinPackIds: string[] = [];
      for (const path of paths) {
        if (isBuiltinDefaultWorldPath(path)) {
          const id = packIdFromBuiltinPath(path);
          if (id) {
            builtinPackIds.push(id);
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
      setActivePackSnapshots(snapshots);
      workerRef.current.postMessage({
        type: "resolvePacks",
        packs,
        ...(builtinPackIds.length > 0 ? { builtinPackIds } : {}),
        autoGenerateMissing,
        saveSeed: seed,
        seasonYear: 2026,
      });
    } catch (err) {
      setBusy(false);
      setResolveProgress(null);
      setError(err instanceof Error ? err.message : String(err));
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
    setStartProgress({ phase: "building_universe", current: 0, total: 4 });
    setBusy(true);
    setError(null);
    setStatus(null);
    if (simBackend === "rust") {
      void (async () => {
        try {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
          const activePack = resolvedPacks?.mergedPack ?? dataPack;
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
          console.info("[stadion-sim] startObserverCampaign", { backend: simBackend, nations });
          await rustStartCampaign({
            seed: nextSeed,
            season_year: 2026,
            ...(activePack ? { merged_pack: activePack } : {}),
            playable_nation_slugs: nations,
          });
          await applyRustSeason({ resetSelection: true });
          setStartingCampaign(false);
          setStartProgress(null);
          setLobbyStep("menu");
          setScreen("game");
        } catch (err) {
          setStartingCampaign(false);
          setStartProgress(null);
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
          pendingEnterGame.current = false;
        }
      })();
      return;
    }
    if (!workerRef.current) {
      pendingEnterGame.current = false;
      setStartingCampaign(false);
      setStartProgress(null);
      setBusy(false);
      setError("Season worker is not ready");
      return;
    }
    workerRef.current.postMessage({
      type: "startCampaign",
      seed: nextSeed,
      teams: dataPack?.teams.length ?? teams,
      strategyByClubId,
      ...(activePackSnapshots.length > 0 ? { packSnapshots: activePackSnapshots } : {}),
      worldSeed: nextSeed,
      ...(dataPack ? { pack: dataPack } : {}),
    });
  }

  function startCampaign() {
    if (busy) return;
    if (campaignMode === "manager" && !managedClubId) {
      setError(t("desktop.pickClubHint"));
      return;
    }
    const activePack = resolvedPacks?.mergedPack ?? dataPack;
    pendingEnterGame.current = true;
    setStartingCampaign(true);
    setStartProgress({ phase: "building_universe", current: 0, total: 4 });
    setBusy(true);
    setError(null);
    setStatus(null);
    if (simBackend === "rust") {
      void (async () => {
        try {
          // Let the progress modal paint before the (sync) pack slim blocks the UI.
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
          setStartProgress({ phase: "building_universe", current: 1, total: 3 });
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
          console.info("[stadion-sim] startCampaign", { backend: simBackend, nations });
          await rustStartCampaign({
            seed,
            season_year: 2026,
            ...(activePack ? { merged_pack: activePack } : {}),
            ...(campaignMode === "manager" && managedClubId
              ? { managed_club_slug: managedClubId }
              : {}),
            playable_nation_slugs: nations,
          });
          setStartProgress({ phase: "building_universe", current: 2, total: 3 });
          await applyRustSeason({ resetSelection: true });
          setStartProgress({ phase: "building_universe", current: 3, total: 3 });
          setStartingCampaign(false);
          setStartProgress(null);
          setLobbyStep("menu");
          setScreen("game");
        } catch (err) {
          setStartingCampaign(false);
          setStartProgress(null);
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
          pendingEnterGame.current = false;
        }
      })();
      return;
    }
    if (!workerRef.current) {
      pendingEnterGame.current = false;
      setStartingCampaign(false);
      setStartProgress(null);
      setBusy(false);
      setError("Season worker is not ready");
      return;
    }
    workerRef.current.postMessage({
      type: "startCampaign",
      seed,
      teams: activePack?.teams.length ?? teams,
      strategyByClubId,
      ...(activePackSnapshots.length > 0 ? { packSnapshots: activePackSnapshots } : {}),
      worldSeed: seed,
      ...(resolvedPacks ? { resolvedPacks } : dataPack ? { pack: dataPack } : {}),
      ...(campaignMode === "manager" && managedClubId ? { managedClubId } : {}),
    });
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

  async function handleSetPlayableNationsInSave(slugs: string[]) {
    if (simBackend !== "rust" || busy) return;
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
    setBusy(true);
    setError(null);
    setStatus(null);
    if (simBackend === "rust") {
      void (async () => {
        try {
          await rustAdvanceDays(1);
          await applyRustSeason();
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      })();
      return;
    }
    if (!workerRef.current) return;
    workerRef.current.postMessage({ type: "advanceDay" });
  }

  function startNextSeason() {
    if (busy || !season || season.phase !== "ended") return;
    setBusy(true);
    setError(null);
    setStatus(null);
    if (simBackend === "rust") {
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
      return;
    }
    if (!workerRef.current) return;
    workerRef.current.postMessage({ type: "startNextSeason" });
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
    if (simBackend === "rust") {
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
      return;
    }
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: "setClubMatchdaySquad",
      clubId,
      slots,
      benchAthleteIds,
    });
  }

  function handleFocusClub(id: string) {
    setFocusedClubId(id);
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
    if (simBackend === "rust") {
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
      return;
    }
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: "buyAthlete",
      buyerId,
      athleteId,
    });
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
    if (simBackend === "rust") {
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
      return;
    }
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: "sellAthlete",
      sellerId,
      athleteId,
    });
  }

  async function handleSave() {
    const game = currentSaveGame();
    if (!game) return;
    try {
      await saveRepoRef.current.save(game);
      await refreshSaves();
      setStatus(t("desktop.status.saved", { label: game.meta.label ?? game.meta.id }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleExport() {
    const game = currentSaveGame();
    if (!game) return;
    try {
      const bytes = await encodeStadionSave(game);
      const blob = new Blob([Uint8Array.from(bytes)], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = stadionDownloadName(game);
      anchor.click();
      URL.revokeObjectURL(url);
      setStatus(t("desktop.status.exported", { name: anchor.download }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleImportFile(file: File) {
    if (!workerRef.current || busy) return;
    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const game = await decodeStadionSave(buffer);
      await saveRepoRef.current.save(game);
      await refreshSaves();
      pendingEnterGame.current = true;
      setBusy(true);
      setError(null);
      workerRef.current.postMessage({
        type: "load",
        seed: game.meta.seed,
        teams: game.payload.universe.participants.length,
        payload: game.payload,
      });
      setStatus(t("desktop.status.imported", { label: game.meta.label ?? game.meta.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleLoad(id: string) {
    if (!workerRef.current || busy) return;
    try {
      const game = await saveRepoRef.current.load<FootballSavePayload>(id);
      if (!game) {
        setError(t("desktop.status.saveNotFound"));
        return;
      }
      pendingEnterGame.current = true;
      setBusy(true);
      setError(null);
      setStatus(t("desktop.status.loaded", { label: game.meta.label ?? game.meta.id }));
      workerRef.current.postMessage({
        type: "load",
        seed: game.meta.seed,
        teams: game.payload.universe.participants.length,
        payload: game.payload,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDelete(id: string) {
    try {
      await saveRepoRef.current.delete(id);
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
    setSavePayload(null);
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
    if (simBackend === "rust") {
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
      return;
    }
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: "setClubTactics",
      clubId,
      strategyId,
      tactics,
    });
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
        onPlayableNationsChange={handlePlayableNationsChange}
        onConfirmClubContinue={() => {
          if (campaignMode === "manager" && !managedClubId) {
            setError(t("desktop.pickClubHint"));
            return;
          }
          if (playableNationOptions.length > 1) {
            setError(null);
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
        onConfirmClubStart={startCampaign}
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
      onStartNextSeason={startNextSeason}
      onSave={() => void handleSave()}
      onExport={() => void handleExport()}
      onLobby={returnToLobby}
      onSetClubTactics={setClubTactics}
      onSetClubMatchdaySquad={setClubMatchdaySquad}
      onBuyAthlete={buyAthlete}
      onSellAthlete={sellAthlete}
      onPlayableNationsChange={
        simBackend === "rust" ? (slugs) => void handleSetPlayableNationsInSave(slugs) : undefined
      }
    />
  );
}
