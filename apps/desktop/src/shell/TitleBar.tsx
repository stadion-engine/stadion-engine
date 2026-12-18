// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubCrest } from "../components/ClubCrest";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { seasonMetaParams } from "../state/types";
import type { ClubView, SeasonView } from "../worker/messages";
import { SettingsMenu } from "./SettingsMenu";

interface TitleBarProps {
  season: SeasonView;
  focusedClubId: string | null;
  clubs: ClubView[];
  onFocusClub: (id: string) => void;
  onOpenClub?: (clubId: string) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  busy: boolean;
  onOpenPalette: () => void;
  onSave: () => void;
  onExport: () => void;
  onLobby: () => void;
  onPlayableNationsChange?: (slugs: string[]) => void;
}

export function TitleBar({
  season,
  focusedClubId,
  clubs,
  onFocusClub,
  onOpenClub,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  busy,
  onOpenPalette,
  onSave,
  onExport,
  onLobby,
  onPlayableNationsChange,
}: TitleBarProps) {
  const { t } = useLocale();
  const leagueName = season.packName ?? "Generated League";
  const managed = Boolean(season.managedClubId);
  const managedClub = clubs.find((club) => club.id === season.managedClubId);
  const managedNationId = managedClub?.nationId ?? null;

  return (
    <header className="title-bar" aria-label="Season context">
      <div className="title-bar-brand">
        <img className="title-bar-mark" src="/brand/icon.svg" alt="" width={28} height={28} />
        <span className="title-bar-brand-text">Stadion</span>
      </div>

      <div className="title-bar-nav" role="group" aria-label={t("desktop.controlBar.navAria")}>
        <button
          type="button"
          className="btn btn-secondary btn-compact title-bar-nav-btn"
          disabled={!canGoBack}
          onClick={onGoBack}
          title={t("desktop.controlBar.backHint")}
          aria-label={t("desktop.controlBar.back")}
        >
          ←
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-compact title-bar-nav-btn"
          disabled={!canGoForward}
          onClick={onGoForward}
          title={t("desktop.controlBar.forwardHint")}
          aria-label={t("desktop.controlBar.forward")}
        >
          →
        </button>
      </div>

      <div className="title-bar-meta">
        <p className="title-bar-league">{leagueName}</p>
        <p className="title-bar-season muted">
          {t("desktop.seasonMeta", seasonMetaParams(season))}
        </p>
      </div>

      {managed ? (
        <p className="title-bar-managed">
          {managedClub?.graphics?.crest ? (
            <ClubCrest crest={managedClub.graphics.crest} name={managedClub.name} size="sm" />
          ) : null}{" "}
          {t("desktop.managedClub")}:{" "}
          {managedClub && onOpenClub ? (
            <button type="button" className="linkish" onClick={() => onOpenClub(managedClub.id)}>
              {managedClub.name}
            </button>
          ) : (
            <strong>{managedClub?.name ?? season.managedClubId}</strong>
          )}
        </p>
      ) : (
        <div className="field title-bar-club">
          <label htmlFor="focus-club">{t("desktop.focusClub")}</label>
          <Select
            id="focus-club"
            value={focusedClubId ?? ""}
            disabled={busy}
            options={[...clubs]
              .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
              .map((club) => ({ value: club.id, label: club.name }))}
            onChange={onFocusClub}
          />
        </div>
      )}

      <div className="field title-bar-search">
        <label htmlFor="shell-command-search">{t("desktop.palette.title")}</label>
        <input
          id="shell-command-search"
          type="search"
          readOnly
          placeholder={t("desktop.palette.shortcut")}
          onFocus={onOpenPalette}
          onClick={onOpenPalette}
        />
      </div>

      <SettingsMenu
        busy={busy}
        onSave={onSave}
        onExport={onExport}
        onLobby={onLobby}
        countries={season.countries}
        playableNationIds={season.playableNationIds}
        lockedPlayableNationId={managedNationId}
        onPlayableNationsChange={onPlayableNationsChange}
      />
    </header>
  );
}
