// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLocale } from "../i18n/LocaleProvider";

export interface PlayerStatChipsProps {
  age: number;
  currentAbility: number;
  potentialAbility: number;
  form: number;
  fatigue: number;
  compact?: boolean;
}

/** Compact CA/PA/age/form/fatigue chips for squad and tactics lists. */
export function PlayerStatChips({
  age,
  currentAbility,
  potentialAbility,
  form,
  fatigue,
  compact = false,
}: PlayerStatChipsProps) {
  const { t } = useLocale();
  const formPct = Math.round(form * 100);
  const fatigueValue = Math.round(fatigue);

  return (
    <span className={`player-stat-chips${compact ? " player-stat-chips--compact" : ""}`}>
      <span title={t("desktop.club.age")}>
        {t("desktop.club.ageShort")} {age}
      </span>
      <span title={t("desktop.club.currentAbility")}>
        {t("desktop.club.caShort")} {currentAbility}
      </span>
      <span title={t("desktop.club.potentialAbility")}>
        {t("desktop.club.paShort")} {potentialAbility}
      </span>
      <span title={t("desktop.club.form")}>
        {t("desktop.club.formShort")} {formPct}
      </span>
      <span title={t("desktop.club.fatigue")}>
        {t("desktop.club.fatigueShort")} {fatigueValue}
      </span>
    </span>
  );
}
