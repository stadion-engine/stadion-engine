// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";
import { HistoryOffsetFields } from "./HistoryOffsetFields";
import type { HistoryOffsetDirection } from "./historyOffset";
import { LobbyWizardShell } from "./LobbyWizardShell";
import { PlayableNationsPicker } from "./PlayableNationsPicker";
import { SeasonStartNationField } from "./SeasonStartNationField";
import { simulatesHistory } from "./historyOffset";
import type { PlayableNationOption } from "./playableNations";

export interface PlayableNationsStepProps {
  options: readonly PlayableNationOption[];
  selectedSlugs: readonly string[];
  lockedSlug: string | null;
  managedClubLabel?: string | null;
  observer?: boolean;
  busy: boolean;
  historyDirection: HistoryOffsetDirection;
  historyYears: number;
  onChange: (slugs: string[]) => void;
  onHistoryDirectionChange: (direction: HistoryOffsetDirection) => void;
  onHistoryYearsChange: (years: number) => void;
  onBack: () => void;
  onConfirmStart: () => void;
  seasonStartNation?: string | null;
  onSeasonStartNationChange?: (slug: string | null) => void;
}

export function PlayableNationsStep({
  options,
  selectedSlugs,
  lockedSlug,
  managedClubLabel,
  observer = false,
  busy,
  historyDirection,
  historyYears,
  onChange,
  onHistoryDirectionChange,
  onHistoryYearsChange,
  onBack,
  onConfirmStart,
  seasonStartNation = null,
  onSeasonStartNationChange,
}: PlayableNationsStepProps) {
  const { t } = useLocale();
  const chooseSeasonStart =
    observer && simulatesHistory(historyDirection, historyYears) && selectedSlugs.length > 1;
  const seasonStartChosen =
    !chooseSeasonStart || (seasonStartNation !== null && selectedSlugs.includes(seasonStartNation));
  const canStart = selectedSlugs.length > 0 && seasonStartChosen;
  const seasonStartOptions = options.filter((option) => selectedSlugs.includes(option.slug));

  return (
    <LobbyWizardShell
      ariaLabel={t("desktop.wizard.playableNations")}
      className="lobby-wizard-club-fullscreen lobby-wizard-playable-step"
      title={t("desktop.wizard.playableNationsTitle")}
      subtitle={
        observer
          ? t("desktop.wizard.playableNationsSubtitleObserver")
          : managedClubLabel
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
          <div className="lobby-wizard-selection lobby-wizard-breadcrumb-row">
            <div className="lobby-wizard-breadcrumb">
              <span>{t("desktop.wizard.playableNations")}</span>
              <span aria-hidden="true">›</span>
              <span>
                {t("desktop.wizard.playableNationsCount", {
                  selected: selectedSlugs.length,
                  total: options.length,
                })}
              </span>
              {observer ? (
                <>
                  <span aria-hidden="true">›</span>
                  <span className="lobby-wizard-crumb-club">{t("desktop.modeObserver")}</span>
                </>
              ) : managedClubLabel ? (
                <>
                  <span aria-hidden="true">›</span>
                  <span className="lobby-wizard-crumb-club">{managedClubLabel}</span>
                </>
              ) : null}
            </div>
          </div>
          <HistoryOffsetFields
            direction={historyDirection}
            years={historyYears}
            busy={busy}
            onDirectionChange={onHistoryDirectionChange}
            onYearsChange={onHistoryYearsChange}
          />
          <div className="lobby-wizard-actions lobby-wizard-actions--end">
            {chooseSeasonStart && onSeasonStartNationChange ? (
              <SeasonStartNationField
                options={seasonStartOptions}
                value={seasonStartNation}
                busy={busy}
                onChange={onSeasonStartNationChange}
              />
            ) : null}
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
