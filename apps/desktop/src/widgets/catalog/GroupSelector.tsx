// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { Select } from "../../components/Select";
import { useLocale } from "../../i18n/LocaleProvider";
import type { SeasonView } from "../../worker/messages";

/** Above this many groups, switch from pill buttons to a compact stepper + dropdown combo. */
export const COMPACT_GROUP_SELECTOR_THRESHOLD = 6;

export function getCompetitionGroupEntries(
  season: SeasonView,
  competitionId: string | null | undefined,
): { id: string; number: string }[] {
  if (!competitionId) return [];
  const prefix = `${competitionId}__PHASE__`;
  const byNumber = new Map<string, string>();
  for (const id of Object.keys(season.standingsByCompetitionId)) {
    if (id.startsWith(prefix) && id.includes("__GROUP__")) {
      const num = id.split("__GROUP__")[1];
      if (num && !byNumber.has(num)) byNumber.set(num, id);
    }
  }
  if (byNumber.size === 0) {
    for (const f of season.fixtures) {
      if (f.competitionId.startsWith(prefix) && f.competitionId.includes("__GROUP__")) {
        const num = f.competitionId.split("__GROUP__")[1];
        if (num && !byNumber.has(num)) byNumber.set(num, f.competitionId);
      }
    }
  }
  return [...byNumber.entries()]
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([number, id]) => ({ id, number }));
}

interface GroupSelectorProps {
  id: string;
  groups: readonly { number: string }[];
  value: string;
  onChange: (value: string) => void;
}

export function GroupSelector({ id, groups, value, onChange }: GroupSelectorProps) {
  const { t } = useLocale();

  const options = useMemo(
    () => [
      { value: "all", label: t("desktop.league.allGroups") },
      ...groups.map((entry) => ({
        value: entry.number,
        label: t("desktop.league.groupLabel", { group: entry.number }),
      })),
    ],
    [groups, t],
  );

  if (groups.length <= 1) return null;

  if (groups.length > COMPACT_GROUP_SELECTOR_THRESHOLD) {
    const currentIndex = Math.max(
      0,
      options.findIndex((opt) => opt.value === value),
    );
    const step = (delta: -1 | 1) => {
      const target = options[currentIndex + delta];
      if (target) onChange(target.value);
    };

    return (
      <div className="cw-group-switcher">
        <div className="cw-group-step" role="group" aria-label={t("desktop.widgets.fields.group")}>
          <button
            type="button"
            className="cw-group-step-btn"
            disabled={currentIndex <= 0}
            onClick={() => step(-1)}
            title={t("desktop.league.prevGroup")}
            aria-label={t("desktop.league.prevGroup")}
          >
            ▲
          </button>
          <button
            type="button"
            className="cw-group-step-btn"
            disabled={currentIndex >= options.length - 1}
            onClick={() => step(1)}
            title={t("desktop.league.nextGroup")}
            aria-label={t("desktop.league.nextGroup")}
          >
            ▼
          </button>
        </div>
        <Select
          id={id}
          className="cw-group-select"
          value={options[currentIndex]?.value ?? "all"}
          options={options}
          onChange={onChange}
          aria-label={t("desktop.widgets.fields.group")}
        />
      </div>
    );
  }

  return (
    <div className="cw-group-pills" role="tablist">
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`cw-group-pill${isActive ? " active" : ""}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
