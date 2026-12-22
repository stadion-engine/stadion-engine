// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef } from "react";
import type { CampaignInitProgressEvent, CampaignInitProgressPhase } from "../worker/messages";
import { useLocale } from "../i18n/LocaleProvider";
import { dateLocaleTag } from "../i18n/dateLocaleTag";

const PREPARATION_PHASES: readonly CampaignInitProgressPhase[] = [
  "building_universe",
  "transfer_window",
  "building_schedule",
];

const MONTH_SEGMENTS = 12;

function phaseLabelKey(phase: CampaignInitProgressPhase): string {
  const keys: Record<CampaignInitProgressPhase, string> = {
    building_universe: "desktop.startProgress.buildingUniverse",
    transfer_window: "desktop.startProgress.transferWindow",
    building_schedule: "desktop.startProgress.buildingSchedule",
    simulating_history: "desktop.startProgress.simulatingHistory",
    finalizing: "desktop.startProgress.finalizing",
  };
  return keys[phase];
}

export interface CampaignStartProgressModalProps {
  progress: CampaignInitProgressEvent | null;
  /** True while the campaign start request is in flight (shows modal even before first event). */
  open: boolean;
  simulateHistory?: boolean;
}

function monthSerial(year: number, month: number): number {
  return year * 12 + (month - 1);
}

function simulationProgress(
  progress: CampaignInitProgressEvent | null,
  seasonStart: number | null,
): {
  completed: number;
  total: number;
  monthProgress: number;
} {
  const total = Math.max(1, progress?.historySeasonCount ?? 1);
  const currentSeason = Math.min(total, Math.max(1, progress?.historySeason ?? 1));
  const completed = currentSeason - 1;

  if (
    progress?.historyMonth !== undefined &&
    progress.historyYear !== undefined &&
    seasonStart !== null
  ) {
    const elapsed = monthSerial(progress.historyYear, progress.historyMonth) - seasonStart;
    return {
      completed,
      total,
      // Fill through the month being simulated, so the twelfth month completes the bar.
      monthProgress: Math.min(MONTH_SEGMENTS, Math.max(0, elapsed) + 1),
    };
  }

  const month = Math.min(MONTH_SEGMENTS, Math.max(1, progress?.historyMonth ?? 1));
  return {
    completed,
    total,
    monthProgress: month,
  };
}

export function CampaignStartProgressModal({
  progress,
  open,
  simulateHistory = false,
}: CampaignStartProgressModalProps) {
  const { t, locale } = useLocale();
  const seasonStarts = useRef(new Map<number, number>());

  const activePhase = progress?.phase ?? "building_universe";
  const showingSimulation = activePhase === "simulating_history";
  const seasonIndex = progress?.historySeason;
  if (
    showingSimulation &&
    seasonIndex !== undefined &&
    progress?.historyMonth !== undefined &&
    progress.historyYear !== undefined &&
    !seasonStarts.current.has(seasonIndex)
  ) {
    seasonStarts.current.set(seasonIndex, monthSerial(progress.historyYear, progress.historyMonth));
  }
  if (!open) {
    seasonStarts.current.clear();
  }

  if (!open) return null;

  const current = progress?.current ?? 0;
  const showingPreparation = activePhase === "finalizing";
  const seasonStart =
    seasonIndex !== undefined ? (seasonStarts.current.get(seasonIndex) ?? null) : null;
  const simulation = simulationProgress(progress, seasonStart);

  const preparationDone = PREPARATION_PHASES.filter(
    (_, index) => current > index || PREPARATION_PHASES.indexOf(activePhase) > index,
  ).length;
  const preparationPercent = Math.max(
    8,
    Math.round(((preparationDone + 0.45) / PREPARATION_PHASES.length) * 100),
  );

  const dateTag = dateLocaleTag(locale);
  const simulatedMonth =
    showingSimulation &&
    progress?.historyMonth !== undefined &&
    progress.historyMonth >= 1 &&
    progress.historyMonth <= 12
      ? new Intl.DateTimeFormat(dateTag, { month: "long", timeZone: "UTC" }).format(
          new Date(Date.UTC(progress.historyYear ?? 2027, progress.historyMonth - 1, 1)),
        )
      : null;
  const simulatedMonthLabel = simulatedMonth
    ? simulatedMonth.charAt(0).toLocaleUpperCase(dateTag) + simulatedMonth.slice(1)
    : null;

  const title = showingPreparation
    ? t("desktop.startProgress.finalizing")
    : showingSimulation
      ? t("desktop.startProgress.simulationTitle")
      : t("desktop.startProgress.title");

  return (
    <div className="modal-overlay campaign-start-overlay" role="presentation">
      <div
        className="modal validation-modal campaign-start-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="campaign-start-title"
        aria-busy="true"
      >
        <header className="modal-header">
          <h2 id="campaign-start-title">{title}</h2>
        </header>
        <div className="modal-body campaign-start-body">
          {showingPreparation ? (
            <>
              <div
                className="campaign-start-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t("desktop.startProgress.finalizing")}
              >
                <span className="campaign-start-bar-fill campaign-start-bar-fill--busy" />
              </div>
              <p className="campaign-start-step">
                <span className="btn-spinner" aria-hidden="true" />
                <span>{t("desktop.startProgress.finalizing")}</span>
              </p>
            </>
          ) : showingSimulation ? (
            <>
              <p className="campaign-start-step">
                <span className="btn-spinner" aria-hidden="true" />
                <span>{t("desktop.startProgress.simulatingHistory")}</span>
              </p>
              <p className="campaign-start-season-count">
                <span>{t("desktop.startProgress.simulatedSeasons")}</span>
                <strong>
                  {simulation.completed}/{simulation.total}
                </strong>
              </p>
              <div
                className="campaign-start-months"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={MONTH_SEGMENTS}
                aria-valuenow={Math.round(simulation.monthProgress)}
                aria-label={t("desktop.startProgress.monthProgress")}
              >
                {Array.from({ length: MONTH_SEGMENTS }, (_, index) => {
                  const fill = Math.min(1, Math.max(0, simulation.monthProgress - index));
                  return (
                    <span key={index} className="campaign-start-month">
                      <span
                        className="campaign-start-month-fill"
                        style={{ width: `${fill * 100}%` }}
                      />
                    </span>
                  );
                })}
              </div>
              {simulatedMonthLabel ? (
                <p className="campaign-start-simulated-month">
                  {simulatedMonthLabel}
                  {progress?.historyYear !== undefined ? `/${progress.historyYear}` : ""}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p className="muted">
                {simulateHistory
                  ? t("desktop.startProgress.hintHistory")
                  : t("desktop.startProgress.hint")}
              </p>

              <div
                className="campaign-start-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={preparationPercent}
                aria-label={t("desktop.startProgress.title")}
              >
                <span
                  className="campaign-start-bar-fill"
                  style={{ width: `${preparationPercent}%` }}
                />
              </div>

              <p className="campaign-start-step">
                <span className="btn-spinner" aria-hidden="true" />
                <span>{t(phaseLabelKey(activePhase))}</span>
              </p>

              <ol className="campaign-start-phases">
                {PREPARATION_PHASES.map((phase, index) => {
                  const step = index + 1;
                  const done = current > index || PREPARATION_PHASES.indexOf(activePhase) > index;
                  const active = !done && phase === activePhase;
                  return (
                    <li
                      key={phase}
                      className={`campaign-start-phase${done ? " is-done" : ""}${active ? " is-active" : ""}`}
                    >
                      <span className="campaign-start-phase-num" aria-hidden="true">
                        {done ? "✓" : step}
                      </span>
                      <span>{t(phaseLabelKey(phase))}</span>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
