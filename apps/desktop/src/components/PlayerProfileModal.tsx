// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, type CSSProperties } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import { formatMoney } from "../state/types";
import type { ClubView, SquadPlayerView } from "../worker/messages";
import { ClubCrest } from "./ClubCrest";
import { PlayerPortrait } from "./PlayerPortrait";

export interface PlayerProfileModalProps {
  player: SquadPlayerView | null;
  club: ClubView | null;
  onClose: () => void;
}

export function PlayerProfileModal({ player, club, onClose }: PlayerProfileModalProps) {
  const { t, locale } = useLocale();

  useEffect(() => {
    if (!player) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [player, onClose]);

  if (!player || !club) return null;

  const themeStyle = {
    "--club-primary": club.graphics.primary,
    "--club-secondary": club.graphics.secondary,
    "--club-accent": club.graphics.accent,
  } as CSSProperties;

  const formPct = Math.round(player.form * 100);
  const fatigueVal = Math.round(player.fatigue);

  return (
    <div
      className="modal-overlay player-profile-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="player-profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="player-profile-name"
        style={themeStyle}
      >
        <button type="button" className="player-profile-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <div className="player-profile-stage">
          <PlayerPortrait
            athleteId={player.athleteId}
            name={player.name}
            age={player.age}
            nationId={club.nationId}
            clubId={club.id}
            clubName={club.name}
            kitColors={{
              primary: club.graphics.primary,
              secondary: club.graphics.secondary,
              accent: club.graphics.accent,
            }}
            mode="profile"
            size={240}
          />
        </div>
        <div className="player-profile-info">
          <div className="player-profile-club">
            <ClubCrest crest={club.graphics.crest} name={club.name} size="sm" />
            <span className="muted">{club.name}</span>
          </div>
          <div className="player-profile-heading">
            <span className="pos-chip">{player.position.toUpperCase()}</span>
            <h3 id="player-profile-name">{player.name}</h3>
          </div>
          <div className="player-profile-stats">
            <div className="player-profile-stat">
              <span className="muted">{t("desktop.club.age")}</span>
              <strong>{player.age}</strong>
            </div>
            <div className="player-profile-stat">
              <span className="muted">{t("desktop.club.currentAbility")}</span>
              <strong>{Math.round(player.currentAbility)}</strong>
            </div>
            <div className="player-profile-stat">
              <span className="muted">{t("desktop.club.potentialAbility")}</span>
              <strong>{Math.round(player.potentialAbility)}</strong>
            </div>
            <div className="player-profile-stat">
              <span className="muted">{t("desktop.club.form")}</span>
              <strong>{formPct}%</strong>
            </div>
            <div className="player-profile-stat">
              <span className="muted">{t("desktop.club.fatigue")}</span>
              <strong>{fatigueVal}</strong>
            </div>
            <div className="player-profile-stat">
              <span className="muted">{t("desktop.club.playerValue")}</span>
              <strong>{formatMoney(Math.round(player.marketValue), locale)}</strong>
            </div>
            <div className="player-profile-stat">
              <span className="muted">{t("desktop.club.playerWage")}</span>
              <strong>{formatMoney(Math.round(player.wage), locale)}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
