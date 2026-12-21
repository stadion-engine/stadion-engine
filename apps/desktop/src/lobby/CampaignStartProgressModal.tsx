// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CampaignInitProgressEvent, CampaignInitProgressPhase } from "../worker/messages";
import { useLocale } from "../i18n/LocaleProvider";
import { campaignStartPhases } from "./campaignStartSequence";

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

export function CampaignStartProgressModal({
  progress,
  open,
  simulateHistory = false,
}: CampaignStartProgressModalProps) {
  const { t } = useLocale();
  if (!open) return null;

  const phaseOrder = campaignStartPhases(simulateHistory);
  const current = progress?.current ?? 0;
  const total = progress?.total ?? phaseOrder.length;
  const activePhase = progress?.phase ?? "building_universe";
  const completed = Math.min(current, total);
  const showingFinal = completed >= total;
  const percent = showingFinal
    ? 100
    : Math.max(8, Math.round(((completed + 0.45) / Math.max(total, 1)) * 100));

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
          <h2 id="campaign-start-title">{t("desktop.startProgress.title")}</h2>
        </header>
        <div className="modal-body campaign-start-body">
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
            aria-valuenow={percent}
            aria-label={t("desktop.startProgress.title")}
          >
            <span className="campaign-start-bar-fill" style={{ width: `${percent}%` }} />
          </div>

          <p className="campaign-start-step">
            {showingFinal ? (
              <span className="campaign-start-phase-num" aria-hidden="true">
                ✓
              </span>
            ) : (
              <span className="btn-spinner" aria-hidden="true" />
            )}
            <span>{t(phaseLabelKey(activePhase))}</span>
          </p>

          <ol className="campaign-start-phases">
            {phaseOrder.map((phase, index) => {
              const step = index + 1;
              const done = current > index;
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
        </div>
      </div>
    </div>
  );
}
