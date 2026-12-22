// SPDX-License-Identifier: AGPL-3.0-or-later
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import type { PlayableNationOption } from "./playableNations";

export interface SeasonStartNationFieldProps {
  options: readonly PlayableNationOption[];
  value: string | null;
  busy: boolean;
  onChange: (slug: string | null) => void;
}

export function SeasonStartNationField({
  options,
  value,
  busy,
  onChange,
}: SeasonStartNationFieldProps) {
  const { t } = useLocale();
  const selected = value && options.some((option) => option.slug === value) ? value : "";
  const label = t("desktop.wizard.seasonStartNation");
  return (
    <div className="season-start-nation">
      <span className="season-start-nation-label">{label}</span>
      <Select
        value={selected}
        disabled={busy}
        aria-label={label}
        className="season-start-nation-select"
        onChange={(next) => onChange(next || null)}
        options={[
          { value: "", label: t("desktop.wizard.seasonStartNationPlaceholder") },
          ...options.map((option) => ({ value: option.slug, label: option.name })),
        ]}
      />
    </div>
  );
}
