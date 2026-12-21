// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";
import {
  clampHistoryYears,
  landingSeasonYear,
  MAX_HISTORY_YEARS,
  type HistoryOffsetDirection,
} from "./historyOffset";

export interface HistoryOffsetFieldsProps {
  direction: HistoryOffsetDirection;
  years: number;
  busy: boolean;
  onDirectionChange: (direction: HistoryOffsetDirection) => void;
  onYearsChange: (years: number) => void;
}

const DIRECTIONS: readonly HistoryOffsetDirection[] = ["now", "past", "future"];

export function HistoryOffsetFields({
  direction,
  years,
  busy,
  onDirectionChange,
  onYearsChange,
}: HistoryOffsetFieldsProps) {
  const { t } = useLocale();
  const clampedYears = clampHistoryYears(years);
  const landingYear = landingSeasonYear(direction, clampedYears);
  const hint =
    direction === "past"
      ? t("desktop.wizard.historyOffsetHintPast", { years: clampedYears })
      : direction === "future"
        ? t("desktop.wizard.historyOffsetHintFuture", {
            years: clampedYears,
            year: landingYear,
          })
        : t("desktop.wizard.historyOffsetHintNow");

  return (
    <div className="history-offset">
      <span className="history-offset-label">{t("desktop.wizard.historyOffsetLabel")}</span>
      <div
        className="history-offset-modes"
        role="group"
        aria-label={t("desktop.wizard.historyOffsetLabel")}
      >
        {DIRECTIONS.map((option) => (
          <button
            key={option}
            type="button"
            disabled={busy}
            className={`btn btn-compact${direction === option ? "" : " btn-secondary"}`}
            onClick={() => onDirectionChange(option)}
          >
            {option === "now"
              ? t("desktop.wizard.historyOffsetNow")
              : option === "past"
                ? t("desktop.wizard.historyOffsetPast")
                : t("desktop.wizard.historyOffsetFuture")}
          </button>
        ))}
      </div>
      {direction !== "now" ? (
        <label className="history-offset-years">
          <span>{t("desktop.wizard.historyOffsetYears")}</span>
          <input
            type="number"
            min={1}
            max={MAX_HISTORY_YEARS}
            value={clampedYears}
            disabled={busy}
            onChange={(event) => onYearsChange(clampHistoryYears(Number(event.target.value)))}
          />
        </label>
      ) : null}
      <p className="history-offset-hint muted">{hint}</p>
    </div>
  );
}
