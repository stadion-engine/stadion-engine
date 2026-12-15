// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DataPack } from "@stadion-engine/data";
import { createFootballSaveGame, type FootballSavePayload } from "@stadion-engine/football";
import { type SaveMeta } from "@stadion-engine/kernel";
import { isDevBuild } from "./dev/isDevBuild";
import { randomCampaignSeed } from "./dev/randomCampaignSeed";
import { useLocale } from "./i18n/LocaleProvider";
import { clubOptionsFromDataPack, clubOptionsFromGenerated } from "./lobby/clubOptions";
import { isTauriRuntime, packFromFileList, pickDataPackFolder } from "./pack/loadPackFolder";
import { createDefaultSaveRepository, type AsyncSaveGameRepository } from "./save/saveRepository";
import { decodeStadionSave, encodeStadionSave, stadionDownloadName } from "./save/stadionFile";
import { LobbyScreen, type LobbyCampaignMode } from "./screens/LobbyScreen";
import { SplashScreen, SPLASH_MIN_MS } from "./screens/SplashScreen";
import { GameShell } from "./shell/GameShell";
import { applySkinPack, clearPersistedSkin, restorePersistedSkin } from "./skin/applySkin";
import { pickSkinFolder, skinPackFromFileList } from "./skin/loadSkinFolder";
import { seasonMetaParams, type AppScreenId, type LobbyStepId } from "./state/types";
import { ensureUserDataFolder, type UserDataFolderInfo } from "./userData/ensureUserDataFolder";
import { listUserDataPacks, type UserDataPackEntry } from "./userData/listDataPacks";
import { loadUserDataPack } from "./userData/loadPackFromPath";
import { openUserDataFolder } from "./userData/openUserDataFolder";
import { applyDisplayMode, readStoredDisplayMode } from "./window/displayMode";
import type { LineupSlotView, SeasonView, WorkerResponse } from "./worker/messages";
import SeasonWorker from "./worker/seasonWorker?worker";

export function App() {
  const { t, ready: localeReady } = useLocale();
  const workerRef = useRef<Worker | null>(null);
  const saveRepoRef = useRef<AsyncSaveGameRepository>(createDefaultSaveRepository());
  const pendingEnterGame = useRef(false);
  const pendingMarketStatus = useRef<string | null>(null);
  const [screen, setScreen] = useState<AppScreenId>("splash");
  const [splashBootReady, setSplashBootReady] = useState(false);
  const [lobbyStep, setLobbyStep] = useState<LobbyStepId>("menu");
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
  const [skinName, setSkinName] = useState<string | null>(null);
  const [campaignMode, setCampaignMode] = useState<LobbyCampaignMode>("manager");
  const [managedClubId, setManagedClubId] = useState<string | null>(null);
  const [userData, setUserData] = useState<UserDataFolderInfo | null>(null);
  const [userDataPacks, setUserDataPacks] = useState<UserDataPackEntry[]>([]);
  const [loadingPackPath, setLoadingPackPath] = useState<string | null>(null);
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
      const packs = await listUserDataPacks();
      setUserDataPacks(packs);
    } catch {
      setUserDataPacks([]);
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

  function applyWorkerOk(
    data: Extract<WorkerResponse, { type: "ok" }>,
    options?: { resetSelection?: boolean },
  ) {
    setError(null);
    setSeason(data.season);
    setSavePayload(data.savePayload);
    setSeed(data.season.seed);
    setTeams(data.season.teams);
    const nextStrategies: Record<string, string> = {};
    for (const club of data.season.clubs) {
      nextStrategies[club.id] = club.strategyId;
    }
    setStrategyByClubId(nextStrategies);

    const focusRound = data.season.lastPlayedRound;
    const focusFixture =
      data.season.fixtures.find(
        (fixture) => fixture.round === focusRound && fixture.homeScore !== null,
      ) ??
      data.season.fixtures.find(
        (fixture) => data.season.phase === "playing" && fixture.round === data.season.nextRound,
      ) ??
      data.season.fixtures.find((fixture) => fixture.homeScore !== null);

    const managed = data.season.managedClubId;
    if (managed) {
      setManagedClubId(managed);
      setFocusedClubId(managed);
      setCampaignMode("manager");
    }

    if (options?.resetSelection) {
      const firstClub = data.season.clubs[0];
      setFocusedClubId(managed ?? firstClub?.id ?? null);
      setSelectedFixtureId(focusFixture?.id ?? null);
      return;
    }

    setFocusedClubId((current) => {
      if (current && data.season.clubs.some((club) => club.id === current)) return current;
      return managed ?? data.season.clubs[0]?.id ?? null;
    });
    setSelectedFixtureId(focusFixture?.id ?? null);
  }

  const clubOptions = useMemo(() => {
    if (dataPack) {
      return clubOptionsFromDataPack(dataPack);
    }
    try {
      return clubOptionsFromGenerated(seed, teams);
    } catch {
      return [];
    }
  }, [dataPack, seed, teams]);

  useEffect(() => {
    if (campaignMode !== "manager") return;
    if (managedClubId && clubOptions.some((club) => club.id === managedClubId)) return;
    setManagedClubId(clubOptions[0]?.id ?? null);
  }, [campaignMode, clubOptions, managedClubId]);

  useEffect(() => {
    const worker = new SeasonWorker();
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      setBusy(false);
      const data = event.data;
      if (data.type === "error") {
        pendingEnterGame.current = false;
        pendingMarketStatus.current = null;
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
        setLobbyStep("menu");
        setScreen("game");
      }
    };
    worker.onerror = (event) => {
      pendingEnterGame.current = false;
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
          const packs = await listUserDataPacks();
          if (!cancelled) setUserDataPacks(packs);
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

  const finishSplash = useCallback(() => {
    setScreen((current) => (current === "splash" ? "lobby" : current));
  }, []);

  function beginManagerSetup(options?: { keepPack?: boolean; randomizeSeed?: boolean }) {
    if (!options?.keepPack) setDataPack(null);
    if (options?.randomizeSeed) {
      setSeed(randomCampaignSeed());
    }
    setCampaignMode("manager");
    setError(null);
    setStatus(null);
    setLobbyStep("club-select");
  }

  function startNewCampaignFromMenu() {
    beginManagerSetup({ keepPack: false, randomizeSeed: true });
  }

  function startNewCampaignKeepingDevSeed() {
    beginManagerSetup({ keepPack: Boolean(dataPack), randomizeSeed: false });
  }

  function startObserverCampaign() {
    if (!workerRef.current || busy) return;
    const nextSeed = isDevBuild ? seed : randomCampaignSeed();
    if (!isDevBuild) setSeed(nextSeed);
    setCampaignMode("observer");
    setManagedClubId(null);
    pendingEnterGame.current = true;
    setBusy(true);
    setError(null);
    setStatus(null);
    workerRef.current.postMessage({
      type: "startCampaign",
      seed: nextSeed,
      teams: dataPack?.teams.length ?? teams,
      strategyByClubId,
      ...(dataPack ? { pack: dataPack } : {}),
    });
  }

  function startCampaign() {
    if (!workerRef.current || busy) return;
    if (campaignMode === "manager" && !managedClubId) {
      setError(t("desktop.pickClubHint"));
      return;
    }
    pendingEnterGame.current = true;
    setBusy(true);
    setError(null);
    setStatus(null);
    workerRef.current.postMessage({
      type: "startCampaign",
      seed,
      teams: dataPack?.teams.length ?? teams,
      strategyByClubId,
      ...(dataPack ? { pack: dataPack } : {}),
      ...(campaignMode === "manager" && managedClubId ? { managedClubId } : {}),
    });
  }

  async function applyLoadedPack(pack: DataPack) {
    setDataPack(pack);
    setTeams(pack.teams.length);
    setCampaignMode("manager");
    setError(null);
    setStatus(
      t("desktop.status.dataPackReady", {
        name: pack.manifest.name,
        teams: pack.teams.length,
      }),
    );
    if (!isDevBuild) setSeed(randomCampaignSeed());
    setLobbyStep("club-select");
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
      await applyLoadedPack(pack);
    } catch (err) {
      setDataPack(null);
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
      const pack = await packFromFileList(fileList);
      await applyLoadedPack(pack);
    } catch (err) {
      setDataPack(null);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleUseUserDataPack(path: string) {
    if (busy) return;
    setBusy(true);
    setLoadingPackPath(path);
    setError(null);
    setStatus(null);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    try {
      const pack = await loadUserDataPack(path);
      await applyLoadedPack(pack);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setLoadingPackPath(null);
    }
  }

  function clearDataPack() {
    setDataPack(null);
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
    if (!workerRef.current || busy || !season || season.phase !== "playing") return;
    setBusy(true);
    setError(null);
    setStatus(null);
    workerRef.current.postMessage({ type: "advanceDay" });
  }

  function startNextSeason() {
    if (!workerRef.current || busy || !season || season.phase !== "ended") return;
    setBusy(true);
    setError(null);
    setStatus(null);
    workerRef.current.postMessage({ type: "startNextSeason" });
  }

  function setClubMatchdaySquad(
    clubId: string,
    slots: LineupSlotView[],
    benchAthleteIds: string[],
  ) {
    if (!workerRef.current || busy) return;
    setBusy(true);
    setError(null);
    setStatus(null);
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
    if (!workerRef.current || busy || !season || !buyerId) return;
    const name =
      season.clubs.flatMap((club) => club.squad).find((player) => player.athleteId === athleteId)
        ?.name ?? athleteId;
    pendingMarketStatus.current = t("desktop.market.bought", { name });
    setBusy(true);
    setError(null);
    setStatus(null);
    workerRef.current.postMessage({
      type: "buyAthlete",
      buyerId,
      athleteId,
    });
  }

  function sellAthlete(athleteId: string) {
    const sellerId = season?.managedClubId ?? focusedClubId;
    if (!workerRef.current || busy || !season || !sellerId) return;
    const name =
      season.clubs
        .find((club) => club.id === sellerId)
        ?.squad.find((player) => player.athleteId === athleteId)?.name ?? athleteId;
    pendingMarketStatus.current = t("desktop.market.sold", { name });
    setBusy(true);
    setError(null);
    setStatus(null);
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
    if (!workerRef.current || busy) return;
    setError(null);
    setStrategyByClubId((current) => ({ ...current, [clubId]: strategyId }));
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
        skinName={skinName}
        busy={busy}
        error={error}
        status={status}
        saves={saves}
        campaignMode={campaignMode}
        managedClubId={managedClubId}
        clubOptions={clubOptions}
        userDataRoot={userData?.root ?? null}
        userDataPacks={userDataPacks}
        loadingPackPath={loadingPackPath}
        packInputRef={packInputRef}
        importInputRef={importInputRef}
        skinInputRef={skinInputRef}
        onStepChange={setLobbyStep}
        onSeedChange={setSeed}
        onTeamsChange={setTeams}
        onManagedClubChange={setManagedClubId}
        onStartNewCampaign={startNewCampaignFromMenu}
        onStartDevCampaign={startNewCampaignKeepingDevSeed}
        onStartObserver={startObserverCampaign}
        onConfirmClubStart={startCampaign}
        onOpenUserDataFolder={() => void openUserDataFolder("dataPacks")}
        onRefreshUserDataPacks={() => void refreshUserDataPacks()}
        onUseUserDataPack={(path) => void handleUseUserDataPack(path)}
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
    />
  );
}
