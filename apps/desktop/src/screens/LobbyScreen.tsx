// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { DataPack, ValidationIssue } from "@stadion-engine/data";
import {
  bytesToDataUrl,
  isImageAssetPath,
  loadDataPackFromFileMap,
  type ValidateDataPackResult,
} from "@stadion-engine/data";
import { isBuiltinDefaultWorldPath } from "@stadion-engine/default-world";
import type { SaveMeta } from "@stadion-engine/kernel";
import type { ResolvedPacksResult, ResolveProgressEvent } from "@stadion-engine/pack-resolver";
import { BrandWallpaper } from "../components/BrandWallpaper";
import { isDevBuild } from "../dev/isDevBuild";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { LanguageSelect } from "../i18n/LocaleProvider";
import { useLocale } from "../i18n/useLocale";
import { CampaignSetupWizard } from "../lobby/CampaignSetupWizard";
import { CampaignStartProgressModal } from "../lobby/CampaignStartProgressModal";
import { HistoryOffsetFields } from "../lobby/HistoryOffsetFields";
import type { HistoryOffsetDirection } from "../lobby/historyOffset";
import { simulatesHistory } from "../lobby/historyOffset";
import type { LobbyClubOption } from "../lobby/clubOptions";
import { CustomizePacksStep } from "../lobby/CustomizePacksStep";
import type { PlayableNationOption } from "../lobby/playableNations";
import { PlayableNationsStep } from "../lobby/PlayableNationsStep";
import { WorldBuilderStep } from "../lobby/WorldBuilderStep";
import { validateDataPackFromDirectory } from "../pack/loadPackFolder";
import type { SavePackStatusEntry } from "../save/packSnapshots";
import { SaveCountrySummary } from "../save/SaveCountrySummary";
import type { LobbyStepId } from "../state/types";
import { exportPackToDataPacks } from "../userData/exportPackToDataPacks";
import type { UserDataPackEntry } from "../userData/listDataPacks";
import { DisplayModeSelect } from "../window/DisplayModeSelect";
import { MonitorSelect } from "../window/MonitorSelect";
import type { CampaignInitProgressEvent } from "../worker/messages";

export type LobbyCampaignMode = "observer" | "manager";
export type { LobbyClubOption };

export interface LobbyScreenProps {
  step: LobbyStepId;
  seed: number;
  teams: number;
  dataPack: DataPack | null;
  resolvedPacks: ResolvedPacksResult | null;
  skinName: string | null;
  busy: boolean;
  error: string | null;
  status: string | null;
  saves: SaveMeta[];
  savePackStatusBySaveId: Readonly<Record<string, SavePackStatusEntry[]>>;
  campaignMode: LobbyCampaignMode;
  managedClubId: string | null;
  historyDirection: HistoryOffsetDirection;
  historyYears: number;
  seasonStartNation?: string | null;
  onSeasonStartNationChange?: (slug: string | null) => void;
  playableNationOptions: readonly PlayableNationOption[];
  playableNationSlugs: readonly string[];
  lockedPlayableNationSlug: string | null;
  clubOptions: LobbyClubOption[];
  userDataRoot: string | null;
  availableWorldPacks: UserDataPackEntry[];
  selectedPackPaths: ReadonlySet<string>;
  autoGenerateMissing: boolean;
  resolveProgress: ResolveProgressEvent | null;
  startProgress: CampaignInitProgressEvent | null;
  startingCampaign: boolean;
  resolveErrors: readonly ValidationIssue[];
  packInputRef: RefObject<HTMLInputElement | null>;
  importInputRef: RefObject<HTMLInputElement | null>;
  skinInputRef: RefObject<HTMLInputElement | null>;
  onStepChange: (step: LobbyStepId) => void;
  onBackFromClubSelect: () => void;
  onSeedChange: (value: number) => void;
  onRandomizeSeed: () => void;
  onTeamsChange: (value: number) => void;
  onCampaignModeChange: (mode: LobbyCampaignMode) => void;
  onManagedClubChange: (id: string | null) => void;
  onHistoryDirectionChange: (direction: HistoryOffsetDirection) => void;
  onHistoryYearsChange: (years: number) => void;
  onPlayableNationsChange: (slugs: string[]) => void;
  onConfirmClubContinue: () => void;
  onBackFromPlayableNations: () => void;
  onToggleWorldPack: (paths: readonly string[]) => void;
  onSetSelectedWorldPacks: (paths: readonly string[]) => void;
  onAutoGenerateChange: (enabled: boolean) => void;
  onContinueWorldBuilder: () => void;
  onStartNewCampaign: () => void;
  onStartDevCampaign: () => void;
  onStartObserver: () => void;
  onConfirmClubStart: () => void;
  onOpenUserDataFolder: () => void;
  onRefreshUserDataPacks: () => void;
  onPickDataPack: () => void;
  onClearDataPack: () => void;
  onPickSkin: () => void;
  onClearSkin: () => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onPackFiles: (files: FileList | null) => void;
  onSkinFiles: (files: FileList | null) => void;
  onImportFile: (file: File) => void;
  onExit: () => void;
}

export function LobbyScreen({
  step,
  seed,
  teams,
  dataPack,
  resolvedPacks,
  skinName,
  busy,
  error,
  status,
  saves,
  savePackStatusBySaveId,
  campaignMode,
  managedClubId,
  historyDirection,
  historyYears,
  seasonStartNation = null,
  onSeasonStartNationChange,
  playableNationOptions,
  playableNationSlugs,
  lockedPlayableNationSlug,
  clubOptions,
  userDataRoot,
  availableWorldPacks,
  selectedPackPaths,
  autoGenerateMissing,
  resolveProgress,
  startProgress,
  startingCampaign,
  resolveErrors,
  packInputRef,
  importInputRef,
  skinInputRef,
  onStepChange,
  onBackFromClubSelect,
  onSeedChange,
  onRandomizeSeed,
  onTeamsChange,
  onCampaignModeChange,
  onManagedClubChange,
  onHistoryDirectionChange,
  onHistoryYearsChange,
  onPlayableNationsChange,
  onConfirmClubContinue,
  onBackFromPlayableNations,
  onToggleWorldPack,
  onSetSelectedWorldPacks,
  onAutoGenerateChange,
  onContinueWorldBuilder,
  onStartNewCampaign,
  onStartDevCampaign,
  onStartObserver,
  onConfirmClubStart,
  onOpenUserDataFolder,
  onRefreshUserDataPacks,
  onPickDataPack,
  onClearDataPack,
  onPickSkin,
  onClearSkin,
  onLoad,
  onDelete,
  onPackFiles,
  onSkinFiles,
  onImportFile,
  onExit,
}: LobbyScreenProps) {
  const { t, locale } = useLocale();
  const dateLocale = dateLocaleTag(locale);
  const latestSave = saves[0] ?? null;
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [pendingDeleteSave, setPendingDeleteSave] = useState<SaveMeta | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!exitConfirmOpen && !pendingDeleteSave) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExitConfirmOpen(false);
        setPendingDeleteSave(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [exitConfirmOpen, pendingDeleteSave]);

  // Validation modal state
  const [validationModal, setValidationModal] = useState<{
    open: boolean;
    result: ValidateDataPackResult | null;
    loading: boolean;
    sourcePack: DataPack | null;
  }>({ open: false, result: null, loading: false, sourcePack: null });

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Validate files selected by user
  async function handleValidateFiles(files: FileList | null) {
    if (!files?.length) return;
    setValidationModal({ open: true, result: null, loading: true, sourcePack: null });
    try {
      const map = new Map<string, string>();
      for (const file of files) {
        const relative =
          (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
        if (isImageAssetPath(file.name) || isImageAssetPath(relative)) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          map.set(relative, bytesToDataUrl(bytes, file.type || "application/octet-stream"));
        } else {
          map.set(relative, await file.text());
        }
      }
      const result = loadDataPackFromFileMap(map);
      // Properly narrow the type - result.pack only exists if ok is true
      const sourcePack = result.ok ? result.pack : null;
      setValidationModal({ open: true, result, loading: false, sourcePack });
    } catch (err) {
      setValidationModal({
        open: true,
        result: {
          ok: false,
          errors: [{ path: "files", code: "read_error", message: String(err) }],
          warnings: [],
        },
        loading: false,
        sourcePack: null,
      });
    }
  }

  // Trigger file picker for validation
  function handleOpenValidationPicker() {
    fileInputRef.current?.click();
  }

  async function handleValidateEntry(entry: UserDataPackEntry) {
    if (isBuiltinDefaultWorldPath(entry.path)) return;
    setValidationModal({ open: true, result: null, loading: true, sourcePack: null });
    try {
      const result = await validateDataPackFromDirectory(entry.path);
      const sourcePack = result.ok ? result.pack : null;
      setValidationModal({ open: true, result, loading: false, sourcePack });
    } catch (err) {
      setValidationModal({
        open: true,
        result: {
          ok: false,
          errors: [{ path: "files", code: "read_error", message: String(err) }],
          warnings: [],
        },
        loading: false,
        sourcePack: null,
      });
    }
  }

  async function handleExportAsTemplate(entry: UserDataPackEntry) {
    setExportBusy(true);
    setExportFeedback(null);
    try {
      const outcome = await exportPackToDataPacks(entry, { seed });
      if (outcome.ok) {
        setExportFeedback({
          kind: "ok",
          message: t("desktop.exportTemplateOk", { folder: outcome.folderName }),
        });
        onRefreshUserDataPacks();
      } else {
        setExportFeedback({
          kind: "error",
          message: t("desktop.exportTemplateFail", { message: outcome.message }),
        });
      }
    } catch (err) {
      setExportFeedback({
        kind: "error",
        message: t("desktop.exportTemplateFail", {
          message: err instanceof Error ? err.message : String(err),
        }),
      });
    } finally {
      setExportBusy(false);
    }
  }

  // Download validation report
  function handleDownloadReport() {
    if (!validationModal.result) return;
    const blob = new Blob([JSON.stringify(validationModal.result, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `validacao-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const wizardFullscreen =
    step === "world-builder" ||
    step === "club-select" ||
    step === "playable-nations" ||
    step === "customize";

  const managedClubLabel =
    clubOptions.find((club) => club.id === managedClubId)?.name ?? managedClubId;

  return (
    <div
      className={`app app-lobby${wizardFullscreen ? " app-lobby-fullscreen" : " app-lobby-menu"}`}
    >
      <BrandWallpaper className="lobby-wallpaper" />
      {!wizardFullscreen ? (
        <div className="lobby-locale">
          <LanguageSelect id="lobby-language" />
        </div>
      ) : null}

      {step === "customize" ? (
        <div className="lobby-wizard-shell lobby-wizard-shell-fullscreen">
          <CustomizePacksStep
            entries={availableWorldPacks}
            userDataRoot={userDataRoot}
            busy={busy}
            exportBusy={exportBusy}
            exportFeedback={exportFeedback}
            onBack={() => {
              setExportFeedback(null);
              onStepChange("menu");
            }}
            onRefreshPacks={() => void onRefreshUserDataPacks()}
            onOpenDataPacksFolder={() => void onOpenUserDataFolder()}
            onValidatePicker={handleOpenValidationPicker}
            onValidateEntry={(entry) => void handleValidateEntry(entry)}
            onExportAsTemplate={(entry) => void handleExportAsTemplate(entry)}
          />
        </div>
      ) : step === "world-builder" ? (
        <div className="lobby-wizard-shell lobby-wizard-shell-fullscreen">
          <WorldBuilderStep
            entries={availableWorldPacks}
            selectedPaths={selectedPackPaths}
            autoGenerateMissing={autoGenerateMissing}
            seed={seed}
            userDataRoot={userDataRoot}
            busy={busy}
            resolveProgress={resolveProgress}
            resolveErrors={resolveErrors}
            onTogglePack={onToggleWorldPack}
            onSetSelectedPaths={onSetSelectedWorldPacks}
            onAutoGenerateChange={onAutoGenerateChange}
            onSeedChange={onSeedChange}
            onRandomizeSeed={onRandomizeSeed}
            onRefreshPacks={() => void onRefreshUserDataPacks()}
            onOpenDataPacksFolder={() => void onOpenUserDataFolder()}
            onPickPackFolder={() => void onPickDataPack()}
            onValidatePack={handleOpenValidationPicker}
            onBack={() => {
              onClearDataPack();
              onStepChange("menu");
            }}
            onContinue={onContinueWorldBuilder}
          />
          {error ? <p className="status error wb-status-banner">{error}</p> : null}
          {status ? <p className="status status-ok wb-status-banner">{status}</p> : null}
        </div>
      ) : step === "club-select" ? (
        <div className="lobby-wizard-shell lobby-wizard-shell-fullscreen">
          <CampaignSetupWizard
            dataPack={dataPack}
            resolvedPacks={resolvedPacks}
            clubOptions={clubOptions}
            campaignMode={campaignMode}
            managedClubId={managedClubId}
            continueToPlayableNations={playableNationOptions.length > 1}
            busy={busy}
            historyDirection={historyDirection}
            historyYears={historyYears}
            onCampaignModeChange={onCampaignModeChange}
            onManagedClubChange={onManagedClubChange}
            onHistoryDirectionChange={onHistoryDirectionChange}
            onHistoryYearsChange={onHistoryYearsChange}
            onBack={onBackFromClubSelect}
            onConfirmStart={onConfirmClubContinue}
          />
          {error ? <p className="status error wb-status-banner">{error}</p> : null}
          {status ? <p className="status status-ok wb-status-banner">{status}</p> : null}
        </div>
      ) : step === "playable-nations" ? (
        <div className="lobby-wizard-shell lobby-wizard-shell-fullscreen">
          <PlayableNationsStep
            options={playableNationOptions}
            selectedSlugs={playableNationSlugs}
            lockedSlug={lockedPlayableNationSlug}
            managedClubLabel={managedClubLabel}
            observer={campaignMode === "observer"}
            busy={busy || startingCampaign}
            historyDirection={historyDirection}
            historyYears={historyYears}
            onChange={onPlayableNationsChange}
            onHistoryDirectionChange={onHistoryDirectionChange}
            onHistoryYearsChange={onHistoryYearsChange}
            onBack={onBackFromPlayableNations}
            onConfirmStart={onConfirmClubStart}
            seasonStartNation={seasonStartNation}
            onSeasonStartNationChange={onSeasonStartNationChange}
          />
          {error ? <p className="status error wb-status-banner">{error}</p> : null}
          {status ? <p className="status status-ok wb-status-banner">{status}</p> : null}
        </div>
      ) : (
        <div className="lobby-split" aria-label="Lobby">
          <aside className="lobby-brand">
            <img
              className="lobby-mark"
              src="/brand/logo-horizontal.png"
              alt=""
              width={520}
              height={135}
            />
            <h1 className="visually-hidden">{t("desktop.brand")}</h1>
          </aside>

          <section className="lobby-panel">
            {step === "menu" ? (
              <div className="lobby-menu" aria-label={t("desktop.lobbyMenuAria")}>
                <button
                  className="btn lobby-menu-primary lobby-menu-continue"
                  type="button"
                  disabled={busy || !latestSave}
                  onClick={() => {
                    if (latestSave) onLoad(latestSave.id);
                  }}
                >
                  <span className="lobby-menu-continue-title">{t("desktop.continueSaves")}</span>
                  {latestSave ? (
                    <span className="lobby-menu-continue-sub">
                      {latestSave.label ?? latestSave.id}
                    </span>
                  ) : null}
                </button>
                <button
                  className="btn lobby-menu-primary lobby-menu-new-campaign"
                  type="button"
                  disabled={busy}
                  onClick={onStartNewCampaign}
                >
                  {t("desktop.newCampaign")}
                </button>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setExportFeedback(null);
                    onStepChange("customize");
                  }}
                >
                  {t("desktop.customize")}
                </button>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => onStepChange("load-saves")}
                >
                  {t("desktop.load")}
                </button>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => onStepChange("advanced")}
                >
                  {t("desktop.advancedOptions")}
                </button>
                {isDevBuild ? (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => onStepChange("dev")}
                  >
                    {t("desktop.devOptions")}
                  </button>
                ) : null}
                <button
                  className="btn btn-secondary lobby-menu-exit"
                  type="button"
                  disabled={busy}
                  onClick={() => setExitConfirmOpen(true)}
                >
                  {t("desktop.exit")}
                </button>
              </div>
            ) : null}

            {step === "load-saves" ? (
              <div className="lobby-step" aria-label={t("desktop.loadGame")}>
                <button
                  className="btn btn-secondary btn-compact"
                  type="button"
                  disabled={busy}
                  onClick={() => onStepChange("menu")}
                >
                  {t("desktop.back")}
                </button>
                <h2 className="lobby-step-title">{t("desktop.loadGame")}</h2>
                {saves.length === 0 ? (
                  <p className="muted">{t("desktop.noSavesYet")}</p>
                ) : (
                  <ul className="save-list">
                    {saves.map((entry) => {
                      const statuses = savePackStatusBySaveId[entry.id] ?? [];
                      const hasChanges = statuses.some((s) => s.status !== "unchanged");

                      return (
                        <li key={entry.id} className="save-row">
                          <div className="save-row-info">
                            <strong>{entry.label ?? entry.id}</strong>
                            <p className="muted">
                              {new Date(entry.createdAt).toLocaleString(dateLocale)}
                            </p>
                            <SaveCountrySummary meta={entry} />
                            {hasChanges ? (
                              <p className="muted save-pack-hint">
                                {t("desktop.saves.snapshotPlayableHint")}
                              </p>
                            ) : null}
                          </div>
                          <div className="save-actions">
                            <button
                              className="btn btn-compact"
                              type="button"
                              disabled={busy}
                              onClick={() => onLoad(entry.id)}
                            >
                              {t("desktop.load")}
                            </button>
                            <button
                              className="btn btn-compact btn-secondary"
                              type="button"
                              onClick={() => setPendingDeleteSave(entry)}
                            >
                              {t("desktop.delete")}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : null}

            {step === "advanced" ? (
              <div className="lobby-step" aria-label={t("desktop.advancedOptions")}>
                <button
                  className="btn btn-secondary btn-compact"
                  type="button"
                  disabled={busy}
                  onClick={() => onStepChange("menu")}
                >
                  {t("desktop.back")}
                </button>
                <h2 className="lobby-step-title">{t("desktop.advancedOptions")}</h2>
                <p className="muted">{t("desktop.advancedOptionsHint")}</p>
                <DisplayModeSelect id="lobby-display-mode" />
                <MonitorSelect id="lobby-monitor" />
                <HistoryOffsetFields
                  direction={historyDirection}
                  years={historyYears}
                  busy={busy}
                  onDirectionChange={onHistoryDirectionChange}
                  onYearsChange={onHistoryYearsChange}
                />
                <div className="lobby-cta">
                  <button className="btn" type="button" disabled={busy} onClick={onStartObserver}>
                    {busy ? t("desktop.starting") : t("desktop.modeObserver")}
                  </button>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => importInputRef.current?.click()}
                  >
                    {t("desktop.importStadion")}
                  </button>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={handleOpenValidationPicker}
                  >
                    {t("desktop.validateDataPack")}
                  </button>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => void onPickSkin()}
                  >
                    {t("desktop.loadSkin")}
                  </button>
                  {skinName ? (
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={busy}
                      onClick={onClearSkin}
                    >
                      {t("desktop.clearSkin")}
                    </button>
                  ) : null}
                </div>
                {skinName ? (
                  <p className="lobby-pack muted">{t("desktop.skinApplied", { name: skinName })}</p>
                ) : null}
              </div>
            ) : null}

            {step === "dev" && isDevBuild ? (
              <div className="lobby-step" aria-label={t("desktop.devOptions")}>
                <button
                  className="btn btn-secondary btn-compact"
                  type="button"
                  disabled={busy}
                  onClick={() => onStepChange("menu")}
                >
                  {t("desktop.back")}
                </button>
                <h2 className="lobby-step-title">{t("desktop.devOptions")}</h2>
                <p className="muted">{t("desktop.devOptionsHint")}</p>
                <HistoryOffsetFields
                  direction={historyDirection}
                  years={historyYears}
                  busy={busy}
                  onDirectionChange={onHistoryDirectionChange}
                  onYearsChange={onHistoryYearsChange}
                />
                <div className="lobby-setup">
                  <div className="field">
                    <label htmlFor="lobby-seed">{t("desktop.seed")}</label>
                    <input
                      id="lobby-seed"
                      type="number"
                      value={seed}
                      onChange={(event) => onSeedChange(Number(event.target.value) || 0)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="lobby-teams">{t("desktop.teams")}</label>
                    <input
                      id="lobby-teams"
                      type="number"
                      min={2}
                      max={24}
                      value={teams}
                      disabled={dataPack !== null}
                      onChange={(event) =>
                        onTeamsChange(Math.max(2, Number(event.target.value) || 2))
                      }
                    />
                  </div>
                </div>
                <div className="lobby-cta">
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={onStartDevCampaign}
                  >
                    {t("desktop.newCampaign")}
                  </button>
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={onStartObserver}
                  >
                    {t("desktop.modeObserver")}
                  </button>
                </div>
              </div>
            ) : null}

            {error ? <p className="status error">{error}</p> : null}
            {status ? <p className="status status-ok">{status}</p> : null}
          </section>
        </div>
      )}

      <CampaignStartProgressModal
        open={startingCampaign}
        progress={startProgress}
        simulateHistory={simulatesHistory(historyDirection, historyYears)}
      />

      {/* Validation Modal */}
      {validationModal.open && (
        <div
          className="modal-overlay"
          onClick={() =>
            setValidationModal({
              open: false,
              result: null,
              loading: false,
              sourcePack: null,
            })
          }
        >
          <div
            className={`modal validation-modal ${validationModal.result?.ok ? "valid" : "invalid"}`}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="modal-header">
              <h2>
                {validationModal.loading ? (
                  <>⏳ {t("desktop.validatingDataPack")}</>
                ) : validationModal.result?.ok ? (
                  <>✅ {t("desktop.datapackValid")}</>
                ) : (
                  <>❌ {t("desktop.datapackInvalid")}</>
                )}
              </h2>
            </header>

            {validationModal.loading ? (
              <div className="modal-body loading">
                <div className="spinner" />
                <p>{t("desktop.validatingDataPackDesc")}</p>
              </div>
            ) : validationModal.result ? (
              <div className="modal-body">
                {/* Valid datapack (result.ok === true) */}
                {validationModal.result.ok && validationModal.result.pack && (
                  <div>
                    <section className="validation-section summary">
                      <h3>📋 {t("desktop.datapackSummary")}</h3>
                      <table className="summary-table">
                        <tbody>
                          <tr>
                            <td>{t("desktop.name")}</td>
                            <td>{validationModal.result.pack.manifest.name}</td>
                          </tr>
                          <tr>
                            <td>{t("desktop.sport")}</td>
                            <td>{validationModal.result.pack.manifest.sport}</td>
                          </tr>
                          <tr>
                            <td>{t("desktop.teams")}</td>
                            <td>{validationModal.result.pack.teams.length}</td>
                          </tr>
                          <tr>
                            <td>{t("desktop.athletes")}</td>
                            <td>{validationModal.result.pack.athletes.length}</td>
                          </tr>
                          <tr>
                            <td>{t("desktop.competitions")}</td>
                            <td>{validationModal.result.pack.competitions.length}</td>
                          </tr>
                        </tbody>
                      </table>
                      <details>
                        <summary>
                          {t("desktop.viewCompetitions")} (
                          {validationModal.result.pack.competitions.length})
                        </summary>
                        <table className="competitions-table">
                          <thead>
                            <tr>
                              <th>{t("desktop.name")}</th>
                              <th>{t("desktop.format")}</th>
                              <th>{t("desktop.teams")}</th>
                              <th>{t("desktop.type")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {validationModal.result.pack.competitions.map((c, i) => (
                              <tr key={i}>
                                <td>{c.name}</td>
                                <td>
                                  <span className="badge">{c.format}</span>
                                </td>
                                <td>{c.teamIds.length}</td>
                                <td>
                                  {"isCup" in c && c.isCup
                                    ? t("desktop.cup")
                                    : t("desktop.leagueType")}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </details>
                    </section>

                    <footer className="modal-footer">
                      <button className="btn btn-outline" onClick={handleDownloadReport}>
                        💾 {t("desktop.downloadReport")}
                      </button>
                      <button
                        className="btn btn-secondary"
                        onClick={() =>
                          setValidationModal({
                            open: false,
                            result: null,
                            loading: false,
                            sourcePack: null,
                          })
                        }
                      >
                        {t("desktop.close")}
                      </button>
                    </footer>
                  </div>
                )}

                {/* Invalid datapack (result.ok === false) */}
                {!validationModal.result.ok && (
                  <div>
                    <section className="validation-section errors">
                      <h3>
                        🚨 {t("desktop.errors")} ({validationModal.result.errors.length})
                      </h3>
                      <ul>
                        {validationModal.result.errors.map((e, i) => (
                          <li key={i}>
                            <code>{e.path}</code>
                            <span className="badge badge-error">[{e.code}]</span>
                            <span>{e.message}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                    <footer className="modal-footer">
                      <button className="btn btn-outline" onClick={handleDownloadReport}>
                        💾 {t("desktop.downloadReport")}
                      </button>
                      <button
                        className="btn btn-secondary"
                        onClick={() =>
                          setValidationModal({
                            open: false,
                            result: null,
                            loading: false,
                            sourcePack: null,
                          })
                        }
                      >
                        {t("desktop.close")}
                      </button>
                    </footer>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {exitConfirmOpen ? (
        <div
          className="cs-modal-backdrop"
          role="presentation"
          onClick={() => setExitConfirmOpen(false)}
        >
          <div
            className="cs-modal cs-modal--sm confirm-exit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="exit-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="cs-modal-head">
              <h3 id="exit-confirm-title">{t("desktop.exitConfirmTitle")}</h3>
            </header>
            <div className="cs-modal-body">
              <p className="muted">{t("desktop.exitConfirmMessage")}</p>
            </div>
            <footer className="cs-modal-foot">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setExitConfirmOpen(false)}
              >
                {t("desktop.cancel")}
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setExitConfirmOpen(false);
                  onExit();
                }}
              >
                {t("desktop.exit")}
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      {pendingDeleteSave ? (
        <div
          className="cs-modal-backdrop"
          role="presentation"
          onClick={() => setPendingDeleteSave(null)}
        >
          <div
            className="cs-modal cs-modal--sm confirm-exit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-save-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="cs-modal-head">
              <h3 id="delete-save-confirm-title">{t("desktop.deleteSaveConfirmTitle")}</h3>
            </header>
            <div className="cs-modal-body">
              <p className="muted">
                {t("desktop.deleteSaveConfirmMessage", {
                  label: pendingDeleteSave.label ?? pendingDeleteSave.id,
                })}
              </p>
            </div>
            <footer className="cs-modal-foot">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setPendingDeleteSave(null)}
              >
                {t("desktop.cancel")}
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const id = pendingDeleteSave.id;
                  setPendingDeleteSave(null);
                  onDelete(id);
                }}
              >
                {t("desktop.delete")}
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        webkitdirectory
        // @ts-expect-error - directory is a non-standard attribute for directory picker
        directory
        accept=".json,.csv,.svg,.png,.jpg,.jpeg,.webp"
        onChange={(event) => {
          const files = event.target.files;
          event.target.value = "";
          handleValidateFiles(files);
        }}
        className="visually-hidden"
      />
      <input
        ref={packInputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept=".json,.csv,application/json,text/csv,text/plain,.png,.jpg,.jpeg,.webp,.gif"
        onChange={(event) => {
          const files = event.target.files;
          event.target.value = "";
          void onPackFiles(files);
        }}
      />
      <input
        ref={skinInputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept=".json,.css,text/css,application/json,text/plain"
        onChange={(event) => {
          const files = event.target.files;
          event.target.value = "";
          void onSkinFiles(files);
        }}
      />
      <input
        ref={importInputRef}
        className="visually-hidden"
        type="file"
        accept=".stadion,application/octet-stream"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void onImportFile(file);
        }}
      />
    </div>
  );
}
