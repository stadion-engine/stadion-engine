// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";
import { HistoryOffsetFields } from "./HistoryOffsetFields";
import type { HistoryOffsetDirection } from "./historyOffset";
import { LobbyWizardShell } from "./LobbyWizardShell";
import { PlayableNationsPicker } from "./PlayableNationsPicker";
import type { PlayableNationOption } from "./playableNations";

export interface PlayableNationsStepProps {
  options: readonly PlayableNationOption[];
  selectedSlugs: readonly string[];
  lockedSlug: string | null;
  managedClubLabel?: string | null;
  busy: boolean;
  historyDirection: HistoryOffsetDirection;
  historyYears: number;
  onChange: (slugs: string[]) => void;
  onHistoryDirectionChange: (direction: HistoryOffsetDirection) => void;
  onHistoryYearsChange: (years: number) => void;
  onBack: () => void;
  onConfirmStart: () => void;
}

export function PlayableNationsStep({
  options,
  selectedSlugs,
  lockedSlug,
  managedClubLabel,
  busy,
  historyDirection,
  historyYears,
  onChange,
  onHistoryDirectionChange,
  onHistoryYearsChange,
  onBack,
  onConfirmStart,
}: PlayableNationsStepProps) {
  const { t } = useLocale();
  const canStart = selectedSlugs.length > 0 || lockedSlug === null;

  return (
    <LobbyWizardShell
      ariaLabel={t("desktop.wizard.playableNations")}
      className="lobby-wizard-club-fullscreen lobby-wizard-playable-step"
      title={t("desktop.wizard.playableNationsTitle")}
      subtitle={
        managedClubLabel
          ? t("desktop.wizard.playableNationsSubtitleClub", { club: managedClubLabel })
          : t("desktop.wizard.playableNationsHint")
      }
      languageSelectId="wizard-playable-language"
      busy={busy}
      onBack={onBack}
      nav={
        <>
          <span className="wb-step done">
            <span className="wb-step-num">1–4</span>
            <span className="wb-step-label">{t("desktop.wizard.stepWorld")}</span>
          </span>
          <span className="wb-step done">
            <span className="wb-step-num">5</span>
            <span className="wb-step-label">{t("desktop.wizard.stepClub")}</span>
          </span>
          <span className="wb-step active">
            <span className="wb-step-num">6</span>
            <span className="wb-step-label">{t("desktop.wizard.stepPlayable")}</span>
          </span>
        </>
      }
      footer={
        <>
          <HistoryOffsetFields
            direction={historyDirection}
            years={historyYears}
            busy={busy}
            onDirectionChange={onHistoryDirectionChange}
            onYearsChange={onHistoryYearsChange}
          />
          <div className="lobby-wizard-actions lobby-wizard-actions--end">
            <button className="btn btn-secondary" type="button" disabled={busy} onClick={onBack}>
              {t("desktop.back")}
            </button>
            <button
              className="btn"
              type="button"
              disabled={busy || !canStart}
              onClick={onConfirmStart}
            >
              {busy ? (
                <>
                  <span className="btn-spinner" aria-hidden="true" />
                  {t("desktop.starting")}
                </>
              ) : (
                t("desktop.startCampaign")
              )}
            </button>
          </div>
        </>
      }
    >
      <div className="playable-nations-step-body">
        <PlayableNationsPicker
          options={options}
          selectedSlugs={selectedSlugs}
          lockedSlug={lockedSlug}
          busy={busy}
          onChange={onChange}
        />
      </div>
    </LobbyWizardShell>
  );
}
