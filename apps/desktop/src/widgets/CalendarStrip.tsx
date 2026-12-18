// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf } from "@stadion-engine/football";
import { useMemo } from "react";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import type { FixtureView } from "../worker/messages";

interface CalendarStripProps {
  fixtures: FixtureView[];
  /** Season match days when the fixture list is only the open day. */
  matchDays?: readonly { iso: string; count: number; competitions?: readonly string[] }[];
  currentDate: string;
  selectedDate?: string | null;
  onSelectDate?: (iso: string) => void;
  maxDays?: number;
  /** Optional aria / section label (e.g. competition name). */
  ariaLabel?: string;
  /** When true, list distinct competition names under each day chip. */
  showCompetitions?: boolean;
  /**
   * Extra match days with no fixtures yet (e.g. projected cup phases).
   * Shown with a provisional label when there are no real fixtures that day.
   */
  provisionalDates?: readonly string[];
  /** When true, show every match day (ignore maxDays window). */
  showAllDays?: boolean;
}

function dayLabel(iso: string, locale: string): string {
  const tag = dateLocaleTag(locale);
  return new Date(`${iso}T12:00:00.000Z`).toLocaleDateString(tag, {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

/** Match days with fixtures (past + upcoming), windowed around the current date. */
export function CalendarStrip({
  fixtures,
  matchDays,
  currentDate,
  selectedDate,
  onSelectDate,
  maxDays = 14,
  ariaLabel,
  showCompetitions = false,
  provisionalDates = [],
  showAllDays = false,
}: CalendarStripProps) {
  const { locale, t } = useLocale();

  const days = useMemo(() => {
    const counts = new Map<string, number>();
    const comps = new Map<string, Map<string, string>>();
    const provisional = new Set(provisionalDates);

    if (matchDays && matchDays.length > 0) {
      for (const day of matchDays) {
        counts.set(day.iso, day.count);
        if (!showCompetitions || !day.competitions) continue;
        const byId = new Map<string, string>();
        for (const name of day.competitions) byId.set(name, name);
        comps.set(day.iso, byId);
      }
    } else {
      for (const fixture of fixtures) {
        const day = fixture.scheduledOn;
        if (!day) continue;
        counts.set(day, (counts.get(day) ?? 0) + 1);
        provisional.delete(day);
        if (!showCompetitions) continue;
        const byId = comps.get(day) ?? new Map<string, string>();
        byId.set(baseCompetitionIdOf(fixture.competitionId), fixture.competitionName);
        comps.set(day, byId);
      }
    }

    for (const day of provisional) {
      if (!counts.has(day)) counts.set(day, 0);
    }

    const sorted = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
    const focusIso =
      selectedDate && counts.has(selectedDate)
        ? selectedDate
        : counts.has(currentDate)
          ? currentDate
          : (sorted.find(([iso]) => iso >= currentDate)?.[0] ??
            sorted[sorted.length - 1]?.[0] ??
            currentDate);
    let center = sorted.findIndex(([iso]) => iso >= focusIso);
    if (center === -1) center = Math.max(0, sorted.length - 1);

    const windowed = (() => {
      if (showAllDays || maxDays <= 0 || sorted.length <= maxDays) return sorted;
      const half = Math.floor(maxDays / 2);
      let start = Math.max(0, center - half);
      let end = start + maxDays;
      if (end > sorted.length) {
        end = sorted.length;
        start = Math.max(0, end - maxDays);
      }
      return sorted.slice(start, end);
    })();

    return windowed.map(([iso, count]) => ({
      iso,
      count,
      provisional: count === 0 && provisionalDates.includes(iso),
      competitions: [...(comps.get(iso)?.values() ?? [])],
    }));
  }, [
    fixtures,
    matchDays,
    currentDate,
    selectedDate,
    maxDays,
    showCompetitions,
    provisionalDates,
    showAllDays,
  ]);

  if (days.length === 0) {
    return <p className="empty">{t("desktop.calendar.empty")}</p>;
  }

  return (
    <ul className="calendar-strip" aria-label={ariaLabel ?? t("desktop.calendar.aria")}>
      {days.map((day) => {
        const isSelected = selectedDate === day.iso;
        const label = dayLabel(day.iso, locale);
        const competitionTitle =
          day.competitions.length > 0 ? ` · ${day.competitions.join(" · ")}` : "";
        const provisionalTitle = day.provisional ? ` · ${t("desktop.calendar.provisional")}` : "";
        return (
          <li key={day.iso}>
            <button
              type="button"
              className={`calendar-strip-day${isSelected ? " is-selected" : ""}${showCompetitions ? " has-competitions" : ""}${day.provisional ? " is-provisional" : ""}`}
              onClick={() => onSelectDate?.(day.iso)}
              title={`${formatFixtureDate(day.iso, locale)}${competitionTitle}${provisionalTitle}`}
            >
              <span className="calendar-strip-label">{label}</span>
              <span className="calendar-strip-count">
                {day.provisional
                  ? t("desktop.calendar.provisional")
                  : t("desktop.calendar.matches", { count: day.count })}
              </span>
              {showCompetitions && day.competitions.length > 0 ? (
                <span className="calendar-strip-comps">
                  {day.competitions.map((name) => (
                    <span key={name} className="calendar-strip-comp">
                      {name}
                    </span>
                  ))}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
