// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RefObject } from "react";
import type { DataPackV1 } from "@stadion-engine/data";
import type { SaveMeta } from "@stadion-engine/kernel";
import { ClubNameCell } from "../components/ClubNameCell";
import { isDevBuild } from "../dev/isDevBuild";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { LanguageSelect, useLocale } from "../i18n/LocaleProvider";
import type { LobbyClubOption } from "../lobby/clubOptions";
import { isTauriRuntime } from "../pack/loadPackFolder";
import type { LobbyStepId } from "../state/types";
import type { UserDataPackEntry } from "../userData/listDataPacks";
import { DisplayModeSelect } from "../window/DisplayModeSelect";

export type LobbyCampaignMode = "observer" | "manager";
export type { LobbyClubOption };

export interface LobbyScreenProps {
  step: LobbyStepId;
  seed: number;
  teams: number;
  dataPack: DataPackV1 | null;
  skinName: string | null;
  busy: boolean;
  error: string | null;
  status: string | null;
  saves: SaveMeta[];
  campaignMode: LobbyCampaignMode;
  managedClubId: string | null;
  clubOptions: LobbyClubOption[];
  userDataRoot: string | null;
  userDataPacks: UserDataPackEntry[];
  packInputRef: RefObject<HTMLInputElement | null>;
  importInputRef: RefObject<HTMLInputElement | null>;
  skinInputRef: RefObject<HTMLInputElement | null>;
  onStepChange: (step: LobbyStepId) => void;
  onSeedChange: (value: number) => void;
  onTeamsChange: (value: number) => void;
  onManagedClubChange: (id: string) => void;
  onStartNewCampaign: () => void;
  onStartDevCampaign: () => void;
  onStartObserver: () => void;
  onConfirmClubStart: () => void;
  onOpenUserDataFolder: () => void;
  onRefreshUserDataPacks: () => void;
  onUseUserDataPack: (path: string) => void;
  onPickDataPack: () => void;
  onClearDataPack: () => void;
  onPickSkin: () => void;
  onClearSkin: () => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onPackFiles: (files: FileList | null) => void;
  onSkinFiles: (files: FileList | null) => void;
  onImportFile: (file: File) => void;
}

export function LobbyScreen({
  step,
  seed,
  teams,
  dataPack,
  skinName,
  busy,
  error,
  status,
  saves,
  campaignMode,
  managedClubId,
  clubOptions,
  userDataRoot,
  userDataPacks,
  packInputRef,
  importInputRef,
  skinInputRef,
  onStepChange,
  onSeedChange,
  onTeamsChange,
  onManagedClubChange,
  onStartNewCampaign,
  onStartDevCampaign,
  onStartObserver,
  onConfirmClubStart,
  onOpenUserDataFolder,
  onRefreshUserDataPacks,
  onUseUserDataPack,
  onPickDataPack,
  onClearDataPack,
  onPickSkin,
  onClearSkin,
  onLoad,
  onDelete,
  onPackFiles,
  onSkinFiles,
  onImportFile,
}: LobbyScreenProps) {
  const { t, locale } = useLocale();
  const dateLocale = dateLocaleTag(locale);
  const canStartClub =
    !busy && campaignMode === "manager" && Boolean(managedClubId && clubOptions.length > 0);

  return (
    <div className="app app-lobby">
      <div className="lobby-locale">
        <LanguageSelect id="lobby-language" />
      </div>

      <div className="lobby-split" aria-label="Lobby">
        <aside className="lobby-brand">
          <img className="lobby-mark" src="/brand-mark.png" alt="" width={160} height={160} />
          <h1 className="lobby-title">{t("desktop.brand")}</h1>
        </aside>

        <section className="lobby-panel">
          {step === "menu" ? (
            <>
              <p className="lobby-tagline">{t("desktop.lobbyTagline")}</p>
              <div className="lobby-menu" aria-label={t("desktop.lobbyMenuAria")}>
                <button
                  className="btn lobby-menu-primary"
                  type="button"
                  disabled={busy}
                  onClick={onStartNewCampaign}
                >
                  {t("desktop.newCampaign")}
                </button>
                <p className="lobby-menu-hint muted">{t("desktop.newCampaignHint")}</p>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => onStepChange("custom-pack")}
                >
                  {t("desktop.customDatabase")}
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
              </div>
            </>
          ) : null}

          {step === "club-select" ? (
            <div className="lobby-step" aria-label={t("desktop.pickClub")}>
              <button
                className="btn btn-secondary btn-compact"
                type="button"
                disabled={busy}
                onClick={() => {
                  onClearDataPack();
                  onStepChange("menu");
                }}
              >
                {t("desktop.back")}
              </button>
              <h2 className="lobby-step-title">{t("desktop.pickClub")}</h2>
              <p className="muted">{t("desktop.pickClubHint")}</p>
              {dataPack ? (
                <p className="lobby-pack muted">
                  {t("desktop.packReady", {
                    name: dataPack.manifest.name,
                    teams: dataPack.teams.length,
                    license: dataPack.manifest.license,
                  })}
                </p>
              ) : (
                <p className="lobby-pack muted">{t("desktop.newCampaignHint")}</p>
              )}
              <ul className="club-pick-list">
                {clubOptions.map((club) => (
                  <li key={club.id}>
                    <button
                      className={
                        managedClubId === club.id
                          ? "btn club-pick-item club-pick-item-active"
                          : "btn btn-secondary club-pick-item"
                      }
                      type="button"
                      disabled={busy}
                      onClick={() => onManagedClubChange(club.id)}
                    >
                      <ClubNameCell name={club.name} crest={club.crest} size="md" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="lobby-cta">
                <button
                  className="btn"
                  type="button"
                  disabled={!canStartClub}
                  onClick={onConfirmClubStart}
                >
                  {busy ? t("desktop.starting") : t("desktop.startCampaign")}
                </button>
              </div>
            </div>
          ) : null}

          {step === "custom-pack" ? (
            <div className="lobby-step" aria-label={t("desktop.customDatabase")}>
              <button
                className="btn btn-secondary btn-compact"
                type="button"
                disabled={busy}
                onClick={() => onStepChange("menu")}
              >
                {t("desktop.back")}
              </button>
              <h2 className="lobby-step-title">{t("desktop.customDatabase")}</h2>
              <p className="muted">{t("desktop.customDatabaseHint")}</p>
              {userDataRoot ? (
                <>
                  <p className="lobby-path">
                    <span className="muted">{t("desktop.userDataPath")}</span>
                    <code>{userDataRoot}</code>
                  </p>
                  <div className="lobby-cta">
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => void onOpenUserDataFolder()}
                    >
                      {t("desktop.openUserDataFolder")}
                    </button>
                    <button
                      className="btn btn-secondary"
                      type="button"
                      disabled={busy}
                      onClick={() => void onRefreshUserDataPacks()}
                    >
                      {t("desktop.refreshPacks")}
                    </button>
                  </div>
                  {userDataPacks.length === 0 ? (
                    <p className="muted">{t("desktop.noUserPacks")}</p>
                  ) : (
                    <ul className="save-list pack-list">
                      {userDataPacks.map((pack) => (
                        <li key={pack.path} className="save-row">
                          <div>
                            <strong>{pack.name}</strong>
                            <p className="muted">
                              {pack.id}
                              {pack.teams != null
                                ? ` · ${pack.teams} ${t("desktop.teams").toLowerCase()}`
                                : ""}
                              {pack.license ? ` · ${pack.license}` : ""}
                            </p>
                          </div>
                          <div className="save-actions">
                            <button
                              className="btn btn-compact"
                              type="button"
                              disabled={busy}
                              onClick={() => void onUseUserDataPack(pack.path)}
                            >
                              {t("desktop.usePack")}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="muted">{t("desktop.userDataBrowserOnly")}</p>
              )}
              <div className="lobby-cta">
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void onPickDataPack()}
                >
                  {isTauriRuntime() ? t("desktop.loadDataPack") : t("desktop.loadDataPackFiles")}
                </button>
              </div>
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
              <p className="lobby-pack muted">
                {skinName ? t("desktop.skinApplied", { name: skinName }) : t("desktop.defaultSkin")}
              </p>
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
                <button className="btn" type="button" disabled={busy} onClick={onStartDevCampaign}>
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

          {step === "menu" ? (
            <section className="lobby-saves panel" aria-label={t("desktop.continueSaves")}>
              <h2 className="lobby-saves-title">{t("desktop.continueSaves")}</h2>
              {saves.length === 0 ? (
                <p className="muted">{t("desktop.noSavesYet")}</p>
              ) : (
                <ul className="save-list">
                  {saves.map((entry) => (
                    <li key={entry.id} className="save-row">
                      <div>
                        <strong>{entry.label ?? entry.id}</strong>
                        <p className="muted">
                          {new Date(entry.createdAt).toLocaleString(dateLocale)}
                        </p>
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
                          onClick={() => onDelete(entry.id)}
                        >
                          {t("desktop.delete")}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </section>
      </div>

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
