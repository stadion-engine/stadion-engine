// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "../i18n/LocaleProvider";
import {
  DAY_ADVANCE_VISIBLE_MATCHES,
  dayAdvanceFocusIndex,
  dayAdvanceVisibleCount,
} from "../sim/dayAdvance";
import { FixtureScore } from "./FixtureScore";
import { formatFixtureDate } from "../state/types";
import type { ClubView, CompetitionView, FixtureView } from "../worker/messages";
import { baseCompetitionIdOf } from "@stadion-engine/football";
import { ClubCrest } from "./ClubCrest";
import { ClubCountryFlag } from "./ClubCountryFlag";
import { CompetitionMark } from "./CompetitionMark";

export interface DayAdvanceModalProps {
  date: string;
  fixtures: FixtureView[];
  revealedCount: number;
  days: number;
  clubs: ClubView[];
  competitions: CompetitionView[];
  draws?: readonly string[];
}

function clubCrest(clubs: ClubView[], clubId: string) {
  return clubs.find((club) => club.id === clubId)?.graphics.crest;
}

const LINE_MS = 1400;

function readHumourLines(raw: unknown, fallback: string): string[] {
  if (Array.isArray(raw) && raw.every((line) => typeof line === "string") && raw.length > 0) {
    return raw as string[];
  }
  return [fallback];
}

function readPx(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Top drawer wait while the world simulates and the calendar day turns. */
export function DayAdvanceModal({
  date,
  fixtures,
  revealedCount,
  days,
  clubs,
  competitions,
  draws = [],
}: DayAdvanceModalProps) {
  const { t, locale } = useLocale();
  const titleId = useId();
  const dateLabel = formatFixtureDate(date, locale);
  const hasMatches = fixtures.length > 0;
  const competitionById = new Map(competitions.map((competition) => [competition.id, competition]));
  const lines = useMemo(
    () =>
      readHumourLines(
        t("desktop.dayAdvance.lines", { returnObjects: true }),
        t("desktop.dayAdvance.passing"),
      ),
    [t],
  );
  const [lineIndex, setLineIndex] = useState(() =>
    Math.floor(Math.random() * Math.max(lines.length, 1)),
  );
  const [visibleCount, setVisibleCount] = useState(DAY_ADVANCE_VISIBLE_MATCHES);
  const windowRef = useRef<HTMLDivElement>(null);
  const focusIndex = dayAdvanceFocusIndex(revealedCount, fixtures.length);
  const padCount = Math.floor((visibleCount - 1) / 2);

  useEffect(() => {
    setLineIndex(Math.floor(Math.random() * Math.max(lines.length, 1)));
  }, [date, lines.length]);

  useEffect(() => {
    if (lines.length <= 1) return;
    const timer = window.setInterval(() => {
      setLineIndex((current) => {
        if (lines.length === 1) return 0;
        let next = Math.floor(Math.random() * lines.length);
        if (next === current) next = (current + 1) % lines.length;
        return next;
      });
    }, LINE_MS);
    return () => window.clearInterval(timer);
  }, [lines.length]);

  useEffect(() => {
    const el = windowRef.current;
    if (!el || !hasMatches) return;
    const update = () => {
      const list = el.querySelector(".day-advance-list");
      const styles = list ? getComputedStyle(list) : getComputedStyle(el);
      const row = el.querySelector(".day-advance-row:not(.is-spacer)");
      const rowHeight = row instanceof HTMLElement ? row.getBoundingClientRect().height : 62;
      const gap = readPx(styles.rowGap || styles.gap, 6);
      setVisibleCount(dayAdvanceVisibleCount(el.clientHeight, rowHeight, gap));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMatches, fixtures.length]);

  const humourLine = lines[lineIndex] ?? lines[0] ?? t("desktop.dayAdvance.passing");

  return createPortal(
    <div className="day-advance-backdrop" role="presentation">
      <div
        className="day-advance-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy="true"
      >
        <div className="day-advance-head">
          <div className="day-advance-spinner" aria-hidden="true" />
          <div className="day-advance-head-text">
            <h2 id={titleId} className="day-advance-title">
              {t("desktop.dayAdvance.title")}
            </h2>
            <p className="day-advance-date">{dateLabel}</p>
            {days > 1 ? (
              <p className="day-advance-skip muted">
                {t("desktop.dayAdvance.skipping", { count: days })}
              </p>
            ) : null}
            <p className="day-advance-status muted">{humourLine}</p>
            {hasMatches ? (
              <p className="day-advance-matches muted">
                {t("desktop.dayAdvance.matches", { date: dateLabel })}
              </p>
            ) : draws.length > 0 ? (
              <p className="day-advance-matches muted">
                {draws.map((name) => t("desktop.dayAdvance.draw", { name })).join(" · ")}
              </p>
            ) : null}
            {hasMatches ? (
              <p className="day-advance-progress muted">
                {t("desktop.dayAdvance.progress", {
                  done: Math.min(revealedCount, fixtures.length),
                  total: fixtures.length,
                })}
              </p>
            ) : null}
          </div>
        </div>
        {hasMatches ? (
          <div className="day-advance-window" ref={windowRef}>
            <ul
              className="day-advance-list"
              style={{ "--day-advance-shift": focusIndex } as CSSProperties}
            >
              {Array.from({ length: padCount }, (_, index) => (
                <li
                  key={`pad-start-${index}`}
                  className="day-advance-row is-spacer"
                  aria-hidden="true"
                />
              ))}
              {fixtures.map((fixture, index) => {
                const revealed = index < revealedCount && fixture.homeScore !== null;
                const current = index === focusIndex;
                const competition =
                  competitionById.get(fixture.competitionId) ??
                  competitionById.get(baseCompetitionIdOf(fixture.competitionId));
                const continental = Boolean(
                  competition?.pyramidId?.trim().toLowerCase().startsWith("continental:"),
                );
                const countryOf = (clubId: string) =>
                  continental ? clubs.find((club) => club.id === clubId)?.nationId : undefined;
                const homeCrest = clubCrest(clubs, fixture.homeId);
                const awayCrest = clubCrest(clubs, fixture.awayId);
                return (
                  <li
                    key={fixture.id}
                    className={`day-advance-row${revealed ? " is-revealed" : ""}${current ? " is-current" : ""}`}
                  >
                    <span className="day-advance-side day-advance-side--home">
                      {competition ? (
                        <CompetitionMark competition={competition} size="sm" layout="row" />
                      ) : (
                        <span className="day-advance-mark-slot" aria-hidden="true" />
                      )}
                      <span>{fixture.homeName}</span>
                      <ClubCountryFlag code={countryOf(fixture.homeId)} />
                      {homeCrest ? (
                        <ClubCrest crest={homeCrest} name={fixture.homeName} size="sm" />
                      ) : null}
                    </span>
                    <span className="day-advance-score">
                      {revealed ? <FixtureScore fixture={fixture} /> : "vs"}
                    </span>
                    <span className="day-advance-side day-advance-side--away">
                      {awayCrest ? (
                        <ClubCrest crest={awayCrest} name={fixture.awayName} size="sm" />
                      ) : null}
                      <span>{fixture.awayName}</span>
                      <ClubCountryFlag code={countryOf(fixture.awayId)} />
                    </span>
                  </li>
                );
              })}
              {Array.from({ length: padCount }, (_, index) => (
                <li
                  key={`pad-end-${index}`}
                  className="day-advance-row is-spacer"
                  aria-hidden="true"
                />
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
