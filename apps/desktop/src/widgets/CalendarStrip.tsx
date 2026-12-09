// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import type { FixtureView } from "../worker/messages";

interface CalendarStripProps {
  fixtures: FixtureView[];
  currentDate: string;
  selectedDate?: string | null;
  onSelectDate?: (iso: string) => void;
  maxDays?: number;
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
  currentDate,
  selectedDate,
  onSelectDate,
  maxDays = 14,
}: CalendarStripProps) {
  const { locale, t } = useLocale();

  const days = useMemo(() => {
    const counts = new Map<string, number>();
    for (const fixture of fixtures) {
      const day = fixture.scheduledOn;
      if (!day) continue;
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    if (!counts.has(currentDate)) {
      // Keep today visible even on rest days.
      counts.set(currentDate, 0);
    }
    const sorted = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
    const focusIso = selectedDate && counts.has(selectedDate) ? selectedDate : currentDate;
    let center = sorted.findIndex(([iso]) => iso >= focusIso);
    if (center === -1) center = Math.max(0, sorted.length - 1);
    const half = Math.floor(maxDays / 2);
    let start = Math.max(0, center - half);
    let end = start + maxDays;
    if (end > sorted.length) {
      end = sorted.length;
      start = Math.max(0, end - maxDays);
    }
    return sorted.slice(start, end).map(([iso, count]) => ({ iso, count }));
  }, [fixtures, currentDate, selectedDate, maxDays]);

  if (days.length === 0) {
    return <p className="empty">{t("desktop.calendar.empty")}</p>;
  }

  return (
    <ul className="calendar-strip" aria-label={t("desktop.calendar.aria")}>
      {days.map((day) => {
        const isToday = day.iso === currentDate;
        const isSelected = (selectedDate ?? currentDate) === day.iso;
        const label = dayLabel(day.iso, locale);
        return (
          <li key={day.iso}>
            <button
              type="button"
              className={`calendar-strip-day${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`}
              onClick={() => onSelectDate?.(day.iso)}
              title={formatFixtureDate(day.iso, locale)}
            >
              <span className="calendar-strip-label">
                {isToday ? t("desktop.calendar.today") : label}
              </span>
              <span className="calendar-strip-count">
                {t("desktop.calendar.matches", { count: day.count })}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
