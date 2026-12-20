// SPDX-License-Identifier: AGPL-3.0-or-later
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import type { SeasonView } from "../worker/messages";
import { AUTO_CONTINUE_SECOND_OPTIONS, clampAutoContinueSeconds } from "./autoContinue";

interface ControlBarProps {
  season: SeasonView;
  busy: boolean;
  error: string | null;
  status: string | null;
  canContinue: boolean;
  canStartNextSeason: boolean;
  /** True when today has an unplayed fixture that should be “played” via the primary CTA. */
  isMatchDay: boolean;
  isDrawDay: boolean;
  autoContinue: boolean;
  autoContinueSeconds: number;
  onAutoContinueChange: (enabled: boolean) => void;
  onAutoContinueSecondsChange: (seconds: number) => void;
  onAdvance: () => void;
  /** When set, match-day CTA opens prep instead of advancing immediately. */
  onPlayMatch?: () => void;
  onWatchDraw?: () => void;
  onStartNextSeason: () => void;
}

export function ControlBar({
  season,
  busy,
  error,
  status,
  canContinue,
  canStartNextSeason,
  isMatchDay,
  isDrawDay,
  autoContinue,
  autoContinueSeconds,
  onAutoContinueChange,
  onAutoContinueSecondsChange,
  onAdvance,
  onPlayMatch,
  onWatchDraw,
  onStartNextSeason,
}: ControlBarProps) {
  const { t, locale } = useLocale();
  const dateLabel = formatFixtureDate(season.currentDate, locale);
  const seasonEnded = season.phase === "ended";
  const ctaLabel = seasonEnded
    ? t("desktop.nextSeason")
    : isDrawDay
      ? t("desktop.cupDraw.watch")
      : isMatchDay
        ? t("desktop.playMatch")
        : t("desktop.continue");
  const ctaHint = seasonEnded
    ? t("desktop.controlBar.nextSeasonHint")
    : isDrawDay
      ? t("desktop.controlBar.drawHint")
      : isMatchDay
        ? t("desktop.playMatchHint")
        : t("desktop.controlBar.continueHint");
  const ctaEnabled = seasonEnded ? canStartNextSeason : canContinue;

  return (
    <footer className="control-bar" aria-label={t("desktop.controlBar.aria")}>
      <div className="control-bar-meta">
        <p className="control-bar-date" title={season.currentDate}>
          {dateLabel}
        </p>
        {error ? (
          <p className="control-bar-status error" role="alert">
            {error}
          </p>
        ) : status ? (
          <p className="control-bar-status muted">{status}</p>
        ) : (
          <p className="control-bar-status muted">
            {seasonEnded
              ? t("desktop.controlBar.seasonEndedHint")
              : isDrawDay
                ? t("desktop.controlBar.drawHint")
                : isMatchDay
                  ? t("desktop.controlBar.matchHint")
                  : t("desktop.controlBar.hint")}
          </p>
        )}
      </div>

      <div className="control-bar-actions">
        <label className="control-bar-auto">
          <input
            type="checkbox"
            role="switch"
            checked={autoContinue}
            disabled={seasonEnded}
            onChange={(event) => onAutoContinueChange(event.target.checked)}
          />
          <span>{t("desktop.controlBar.autoContinue")}</span>
        </label>
        <Select
          className="control-bar-auto-delay"
          value={String(clampAutoContinueSeconds(autoContinueSeconds))}
          disabled={seasonEnded}
          aria-label={t("desktop.controlBar.autoContinueDelay")}
          options={AUTO_CONTINUE_SECOND_OPTIONS.map((seconds) => ({
            value: String(seconds),
            label: `${seconds} ${t("desktop.controlBar.autoContinueSeconds")}`,
          }))}
          onChange={(value) => onAutoContinueSecondsChange(clampAutoContinueSeconds(Number(value)))}
        />
        <button
          className="btn"
          type="button"
          disabled={busy || !ctaEnabled}
          onClick={
            seasonEnded
              ? onStartNextSeason
              : isDrawDay && onWatchDraw
                ? onWatchDraw
                : isMatchDay && onPlayMatch
                  ? onPlayMatch
                  : onAdvance
          }
          title={ctaHint}
        >
          {busy ? t("desktop.working") : ctaLabel}
        </button>
      </div>
    </footer>
  );
}
