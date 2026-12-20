// SPDX-License-Identifier: AGPL-3.0-or-later
import { useLayoutEffect, useRef } from "react";
import {
  adjacentCalendarDate,
  scrollTopToCenterItem,
  type CalendarDay,
} from "../fixtures/calendarDays";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";

interface MatchDateRailProps {
  days: readonly CalendarDay[];
  selectedDate: string | null;
  onSelectDate: (iso: string) => void;
  ariaLabel?: string;
}

function dayLabel(iso: string, locale: string): string {
  const tag = dateLocaleTag(locale);
  return new Date(`${iso}T12:00:00.000Z`).toLocaleDateString(tag, {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

function centerSelectedDate(
  scroller: HTMLDivElement,
  selected: HTMLButtonElement,
  behavior: ScrollBehavior,
) {
  const itemTop =
    selected.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop;
  const top = scrollTopToCenterItem(
    itemTop,
    selected.offsetHeight,
    scroller.clientHeight,
    scroller.scrollHeight,
  );
  scroller.scrollTo({ top, behavior });
}

/** Vertical match-day picker: selected date stays centered, with scroll and step arrows. */
export function MatchDateRail({ days, selectedDate, onSelectDate, ariaLabel }: MatchDateRailProps) {
  const { locale, t } = useLocale();
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  const centeredOnceRef = useRef(false);
  const prevDate = adjacentCalendarDate(days, selectedDate, -1);
  const nextDate = adjacentCalendarDate(days, selectedDate, 1);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const selected = selectedRef.current;
    if (!scroller || !selected) return;

    const align = (behavior: ScrollBehavior) => centerSelectedDate(scroller, selected, behavior);
    align(centeredOnceRef.current ? "smooth" : "auto");
    centeredOnceRef.current = true;

    const observer = new ResizeObserver(() => align("auto"));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [selectedDate, days]);

  if (days.length === 0) {
    return <p className="empty">{t("desktop.calendar.empty")}</p>;
  }

  return (
    <div className="match-date-rail" aria-label={ariaLabel ?? t("desktop.calendar.aria")}>
      <button
        type="button"
        className="match-date-rail-arrow"
        disabled={!prevDate}
        onClick={() => prevDate && onSelectDate(prevDate)}
        aria-label={t("desktop.calendar.prevDate")}
        title={t("desktop.calendar.prevDate")}
      >
        ▲
      </button>
      <div className="match-date-rail-scroller" ref={scrollerRef}>
        <ul className="match-date-rail-list">
          {days.map((day) => {
            const isSelected = selectedDate === day.iso;
            const label = dayLabel(day.iso, locale);
            const provisionalTitle = day.provisional
              ? ` · ${t("desktop.calendar.provisional")}`
              : "";
            const drawTitle = day.draw ? ` · ${t("desktop.calendar.draw")}` : "";
            return (
              <li key={day.iso}>
                <button
                  type="button"
                  ref={isSelected ? selectedRef : undefined}
                  className={`calendar-strip-day match-date-rail-day${isSelected ? " is-selected" : ""}${day.provisional ? " is-provisional" : ""}`}
                  onClick={() => onSelectDate(day.iso)}
                  title={`${formatFixtureDate(day.iso, locale)}${provisionalTitle}${drawTitle}`}
                  aria-current={isSelected ? "date" : undefined}
                >
                  <span className="calendar-strip-label">{label}</span>
                  <span className="calendar-strip-count">
                    {day.draw
                      ? t("desktop.calendar.draw")
                      : day.provisional
                        ? t("desktop.calendar.provisional")
                        : t("desktop.calendar.matches", { count: day.count })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <button
        type="button"
        className="match-date-rail-arrow"
        disabled={!nextDate}
        onClick={() => nextDate && onSelectDate(nextDate)}
        aria-label={t("desktop.calendar.nextDate")}
        title={t("desktop.calendar.nextDate")}
      >
        ▼
      </button>
    </div>
  );
}
