// SPDX-License-Identifier: AGPL-3.0-or-later
import type { RefObject } from "react";
import type { DataPackV1 } from "@stadion-engine/data";
import type { SaveMeta } from "@stadion-engine/kernel";
import { Select } from "../components/Select";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { LanguageSelect, useLocale } from "../i18n/LocaleProvider";

export type LobbyCampaignMode = "observer" | "manager";

export interface LobbyClubOption {
  id: string;
  name: string;
}

export interface LobbyScreenProps {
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
  packInputRef: RefObject<HTMLInputElement | null>;
  importInputRef: RefObject<HTMLInputElement | null>;
  skinInputRef: RefObject<HTMLInputElement | null>;
  onSeedChange: (value: number) => void;
  onTeamsChange: (value: number) => void;
  onCampaignModeChange: (mode: LobbyCampaignMode) => void;
  onManagedClubChange: (id: string) => void;
  onPickDataPack: () => void;
  onClearDataPack: () => void;
  onPickSkin: () => void;
  onClearSkin: () => void;
  onStartCampaign: () => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onPackFiles: (files: FileList | null) => void;
  onSkinFiles: (files: FileList | null) => void;
  onImportFile: (file: File) => void;
}

export function LobbyScreen({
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
  packInputRef,
  importInputRef,
  skinInputRef,
  onSeedChange,
  onTeamsChange,
  onCampaignModeChange,
  onManagedClubChange,
  onPickDataPack,
  onClearDataPack,
  onPickSkin,
  onClearSkin,
  onStartCampaign,
  onLoad,
  onDelete,
  onPackFiles,
  onSkinFiles,
  onImportFile,
}: LobbyScreenProps) {
  const { t, locale } = useLocale();
  const dateLocale = dateLocaleTag(locale);
  const canStart =
    !busy && (campaignMode === "observer" || Boolean(managedClubId && clubOptions.length > 0));

  return (
    <div className="app app-lobby">
      <section className="lobby-hero" aria-label="Lobby">
        <div className="lobby-locale">
          <LanguageSelect id="lobby-language" />
        </div>
        <img className="lobby-mark" src="/brand-mark.png" alt="" width={96} height={96} />
        <h1 className="lobby-title">{t("desktop.brand")}</h1>
        <p className="lobby-tagline">{t("desktop.lobbyTagline")}</p>

        <div className="lobby-setup" aria-label="New campaign setup">
          <div className="field">
            <label htmlFor="lobby-mode">{t("desktop.mode")}</label>
            <Select
              id="lobby-mode"
              value={campaignMode}
              options={[
                { value: "observer", label: t("desktop.modeObserver") },
                { value: "manager", label: t("desktop.modeManager") },
              ]}
              onChange={(value) => onCampaignModeChange(value as LobbyCampaignMode)}
            />
          </div>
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
              onChange={(event) => onTeamsChange(Math.max(2, Number(event.target.value) || 2))}
            />
          </div>
          {campaignMode === "manager" ? (
            <div className="field">
              <label htmlFor="lobby-club">{t("desktop.pickClub")}</label>
              <Select
                id="lobby-club"
                value={managedClubId ?? ""}
                options={[
                  { value: "", label: t("desktop.pickClubHint"), disabled: true },
                  ...clubOptions.map((club) => ({ value: club.id, label: club.name })),
                ]}
                onChange={onManagedClubChange}
              />
            </div>
          ) : null}
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy}
            onClick={() => void onPickDataPack()}
          >
            {t("desktop.loadDataPack")}
          </button>
          {dataPack ? (
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy}
              onClick={onClearDataPack}
            >
              {t("desktop.clearPack")}
            </button>
          ) : null}
        </div>

        {dataPack ? (
          <p className="lobby-pack muted">
            {t("desktop.packReady", {
              name: dataPack.manifest.name,
              teams: dataPack.teams.length,
              license: dataPack.manifest.license,
            })}
          </p>
        ) : (
          <p className="lobby-pack muted">{t("desktop.noPack")}</p>
        )}

        <div className="lobby-setup" aria-label="Skin">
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

        <div className="lobby-cta">
          <button className="btn" type="button" onClick={onStartCampaign} disabled={!canStart}>
            {busy
              ? t("desktop.starting")
              : dataPack
                ? t("desktop.newCampaignFromPack")
                : t("desktop.newCampaign")}
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy}
            onClick={() => importInputRef.current?.click()}
          >
            {t("desktop.importStadion")}
          </button>
        </div>

        {error ? <p className="status error">{error}</p> : null}
        {status ? <p className="status status-ok">{status}</p> : null}
      </section>

      <section className="lobby-saves panel" aria-label="Saved games">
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
                    seed {entry.seed} · {new Date(entry.createdAt).toLocaleString(dateLocale)}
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

      <input
        ref={packInputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept=".json,.csv,application/json,text/csv,text/plain"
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
