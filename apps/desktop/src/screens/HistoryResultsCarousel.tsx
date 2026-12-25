// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import { ClubCountryFlag } from "../components/ClubCountryFlag";
import { ClubNameCell } from "../components/ClubNameCell";
import { cupPhaseId, cupPhaseMessageKey, cupPhaseTeamsRemaining } from "../fixtures/cupPhaseLabel";
import { useLocale } from "../i18n/useLocale";
import { clubDivisionById } from "../league/clubDivision";
import {
  isKnockoutPhaseFormat,
  isPrelimPhase,
  openingCompetitionPhase,
} from "../league/competitionPhases";
import { formatFixtureDate } from "../state/types";
import { CupDrawPanel } from "../components/CupDrawPanel";
import type {
  CompetitionView,
  CupDrawDayView,
  SeasonHistoryFixture,
  SeasonView,
} from "../worker/messages";

export type CarouselFixture = Omit<SeasonHistoryFixture, "homeScore" | "awayScore"> & {
  homeScore: number | null;
  awayScore: number | null;
};

interface HistoryResultsCarouselProps {
  season: SeasonView;
  competitionId: string;
  fixtures: CarouselFixture[];
  onOpenClub: (clubId: string) => void;
  /** Cup draws shown as their own slides, in date order. */
  draws?: readonly CupDrawDayView[];
  onWatchCupDraw?: () => void;
  /** Open on the round closest to the current date instead of the first round. */
  focusCurrent?: boolean;
  emptyMessage?: string;
  /** Hide the round/phase arrows when a parent carousel already chose the slide. */
  hideNav?: boolean;
  /** Keep group-stage rounds as separate carousel slides. */
  splitGroupRounds?: boolean;
}

interface ResultSubgroup {
  key: string;
  label: string | null;
  fixtures: CarouselFixture[];
  ties: CarouselFixture[][] | null;
}

interface ResultGroup {
  key: string;
  label: string;
  knockout: boolean;
  date: string;
  round: number;
  fixtures: CarouselFixture[];
  subgroups: ResultSubgroup[];
  draws?: CupDrawDayView[];
}

function phaseNameFromCompetitionId(competitionId: string): string | null {
  const idx = competitionId.indexOf("__PHASE__");
  if (idx === -1) return null;
  const rest = competitionId.slice(idx + "__PHASE__".length);
  const groupIdx = rest.indexOf("__GROUP__");
  const name = groupIdx === -1 ? rest : rest.slice(0, groupIdx);
  return name.length > 0 ? name : null;
}

function groupNumberFromCompetitionId(competitionId: string): number | null {
  const idx = competitionId.indexOf("__GROUP__");
  if (idx === -1) return null;
  const raw = Number(competitionId.slice(idx + "__GROUP__".length));
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

function baseCompetitionId(competitionId: string): string {
  const idx = competitionId.indexOf("__");
  return idx === -1 ? competitionId : competitionId.slice(0, idx);
}

function isKnockoutFormat(format: string | undefined, kind: CompetitionView["kind"] | undefined) {
  if (kind === "knockout") return true;
  const value = format ?? "";
  return value.includes("knockout") || value === "super_cup" || value === "playoff_range";
}

function tieKey(fixture: CarouselFixture): string {
  const a = fixture.homeId;
  const b = fixture.awayId;
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function tieCount(fixtures: CarouselFixture[]): number {
  return new Set(fixtures.map(tieKey)).size;
}

function byDate(left: CarouselFixture, right: CarouselFixture): number {
  return left.date.localeCompare(right.date) || left.homeName.localeCompare(right.homeName);
}

function earliestDate(fixtures: CarouselFixture[]): string {
  return fixtures.reduce(
    (earliest, fixture) => (fixture.date < earliest ? fixture.date : earliest),
    fixtures[0]?.date ?? "",
  );
}

function tiesOf(fixtures: CarouselFixture[]): CarouselFixture[][] {
  const ties = new Map<string, CarouselFixture[]>();
  for (const fixture of [...fixtures].sort(byDate)) {
    const key = tieKey(fixture);
    const list = ties.get(key) ?? [];
    list.push(fixture);
    ties.set(key, list);
  }
  return [...ties.values()];
}

function sameTieSet(left: CarouselFixture[], right: CarouselFixture[]): boolean {
  const leftTies = new Set(left.map(tieKey));
  const rightTies = new Set(right.map(tieKey));
  if (leftTies.size === 0 || leftTies.size !== rightTies.size) return false;
  return [...leftTies].every((key) => rightTies.has(key));
}

export function HistoryResultsCarousel({
  season,
  competitionId,
  fixtures,
  onOpenClub,
  draws,
  onWatchCupDraw,
  focusCurrent = false,
  emptyMessage,
  hideNav = false,
  splitGroupRounds = false,
}: HistoryResultsCarouselProps) {
  const { t, locale } = useLocale();
  const [index, setIndex] = useState<number | null>(null);

  const competition =
    season.competitions.find((item) => item.id === competitionId) ??
    season.competitions.find((item) => item.id === baseCompetitionId(competitionId));
  const continental = Boolean(
    competition?.pyramidId?.trim().toLowerCase().startsWith("continental:"),
  );

  const groups = useMemo(() => {
    const parentKnockout = isKnockoutFormat(competition?.format, competition?.kind);
    const cup = competition?.kind === "knockout" || parentKnockout || continental;

    const knockoutOf = (fixture: CarouselFixture) => {
      const phaseName = phaseNameFromCompetitionId(fixture.competitionId);
      const configuredPhase = phaseName
        ? competition?.calendar?.phases.find((phase) => phase.name === phaseName)
        : undefined;
      const child = season.competitions.find((item) => item.id === fixture.competitionId);
      if (fixture.competitionId.includes("__GROUP__")) return false;
      // Preliminary children stay off the competition list, so the phase name decides.
      if (phaseName && isPrelimPhase(phaseName)) return true;
      if (configuredPhase) {
        return isKnockoutPhaseFormat(configuredPhase.format);
      }
      if (!fixture.competitionId.includes("__PHASE__")) {
        const opening = openingCompetitionPhase(competition?.calendar?.phases ?? []);
        if (opening) return isKnockoutPhaseFormat(opening.format);
        return parentKnockout;
      }
      if (child) return isKnockoutFormat(child.format, child.kind);
      return phaseName
        ? /mata|knockout|repescagem|playoff|final|oitavas|quartas|semi/i.test(phaseName)
        : false;
    };

    const groupStageOf = (fixture: CarouselFixture) => fixture.competitionId.includes("__GROUP__");

    const buckets = new Map<string, CarouselFixture[]>();
    for (const fixture of fixtures) {
      const phaseName = phaseNameFromCompetitionId(fixture.competitionId);
      const phaseKey = phaseName
        ? `${baseCompetitionId(fixture.competitionId)}__PHASE__${phaseName}`
        : fixture.competitionId;
      const key =
        groupStageOf(fixture) && !splitGroupRounds ? phaseKey : `${phaseKey}:R${fixture.round}`;
      const list = buckets.get(key) ?? [];
      list.push(fixture);
      buckets.set(key, list);
    }

    let result: ResultGroup[] = [...buckets.entries()].map(([key, items]) => {
      const first = items[0]!;
      const phaseName = phaseNameFromCompetitionId(first.competitionId);
      const knockout = knockoutOf(first);
      const groupStage = groupStageOf(first);
      const genericPhase = phaseName
        ? /^(mata-mata|knockout|knockout stage|eliminatórias|eliminatorias)$/i.test(phaseName)
        : false;

      let label: string;
      if (groupStage) {
        const roundText = t("desktop.fixtureGrid.round", { round: first.round });
        label = splitGroupRounds
          ? phaseName
            ? `${phaseName} · ${roundText}`
            : roundText
          : (phaseName ?? "");
      } else if (knockout) {
        if (phaseName && !genericPhase) {
          label = phaseName;
        } else {
          const teams = cupPhaseTeamsRemaining(tieCount(items));
          const phase = cupPhaseId(teams);
          label =
            phase === "roundOf"
              ? t(cupPhaseMessageKey(phase), { teams })
              : t(cupPhaseMessageKey(phase));
        }
      } else if (cup && phaseName) {
        label = phaseName;
      } else {
        const roundText = t("desktop.fixtureGrid.round", { round: first.round });
        label = phaseName ? `${phaseName} · ${roundText}` : roundText;
      }

      const subgroups: ResultSubgroup[] = [];
      if (groupStage) {
        const sections = new Map<string, CarouselFixture[]>();
        for (const fixture of items) {
          const sectionKey = `${groupNumberFromCompetitionId(fixture.competitionId) ?? 0}:R${fixture.round}`;
          const list = sections.get(sectionKey) ?? [];
          list.push(fixture);
          sections.set(sectionKey, list);
        }
        const ordered = [...sections.entries()].sort(([, left], [, right]) => {
          const groupDiff =
            (groupNumberFromCompetitionId(left[0]!.competitionId) ?? 0) -
            (groupNumberFromCompetitionId(right[0]!.competitionId) ?? 0);
          return groupDiff || left[0]!.round - right[0]!.round;
        });
        for (const [sectionKey, sectionFixtures] of ordered) {
          const sectionFirst = sectionFixtures[0]!;
          const groupNumber = groupNumberFromCompetitionId(sectionFirst.competitionId);
          const roundText = t("desktop.fixtureGrid.round", { round: sectionFirst.round });
          const groupText =
            groupNumber === null ? null : t("desktop.league.groupLabel", { group: groupNumber });
          subgroups.push({
            key: sectionKey,
            label: groupText ? `${groupText} - ${roundText}` : roundText,
            fixtures: [...sectionFixtures].sort(byDate),
            ties: null,
          });
        }
      } else if (knockout) {
        subgroups.push({
          key: "ties",
          label: null,
          fixtures: [...items].sort(byDate),
          ties: tiesOf(items),
        });
      } else {
        subgroups.push({
          key: "all",
          label: null,
          fixtures: [...items].sort(byDate),
          ties: null,
        });
      }

      return {
        key,
        label,
        knockout,
        date: earliestDate(items),
        round: Math.min(...items.map((fixture) => fixture.round)),
        fixtures: items,
        subgroups,
      };
    });

    result.sort((left, right) => {
      const leftPhase = left.key.replace(/:R\d+$/, "");
      const rightPhase = right.key.replace(/:R\d+$/, "");
      if (
        focusCurrent &&
        !left.knockout &&
        !right.knockout &&
        leftPhase === rightPhase &&
        left.round !== right.round
      ) {
        return left.round - right.round;
      }
      return (
        left.date.localeCompare(right.date) ||
        left.round - right.round ||
        left.key.localeCompare(right.key)
      );
    });

    const merged: ResultGroup[] = [];
    for (const group of result) {
      const previous = merged[merged.length - 1];
      const previousPhase = phaseNameFromCompetitionId(previous?.fixtures[0]?.competitionId ?? "");
      const phase = phaseNameFromCompetitionId(group.fixtures[0]?.competitionId ?? "");
      if (
        previous &&
        previous.knockout &&
        group.knockout &&
        previousPhase === phase &&
        sameTieSet(previous.fixtures, group.fixtures)
      ) {
        const fixturesOfTie = [...previous.fixtures, ...group.fixtures];
        previous.fixtures = fixturesOfTie;
        previous.subgroups = [
          {
            key: "ties",
            label: null,
            fixtures: [...fixturesOfTie].sort(byDate),
            ties: tiesOf(fixturesOfTie),
          },
        ];
        continue;
      }
      merged.push(group);
    }
    result = merged;

    if (draws && draws.length > 0) {
      const drawGroups = new Map<string, CupDrawDayView[]>();
      for (const draw of draws) {
        const list = drawGroups.get(draw.date) ?? [];
        list.push(draw);
        drawGroups.set(draw.date, list);
      }
      const orderedDraws = [...drawGroups.entries()].sort(([left], [right]) =>
        left.localeCompare(right),
      );
      for (const [date, items] of orderedDraws) {
        const drawGroup: ResultGroup = {
          key: `draw:${date}`,
          label: `${t("desktop.calendar.draw")} · ${formatFixtureDate(date, locale)}`,
          knockout: true,
          date,
          round: Math.min(...items.map((draw) => draw.round)),
          fixtures: [],
          subgroups: [],
          draws: items,
        };
        const next = result.findIndex((group) => !group.draws && group.date > date);
        if (next === -1) result.push(drawGroup);
        else result.splice(next, 0, drawGroup);
      }
    }

    return result;
  }, [
    competition,
    continental,
    draws,
    fixtures,
    focusCurrent,
    locale,
    season.competitions,
    splitGroupRounds,
    t,
  ]);

  const initialIndex = useMemo(() => {
    if (!focusCurrent || groups.length === 0) return 0;
    const currentDate = season.currentDate;
    let chosen = -1;
    groups.forEach((group, groupIndex) => {
      const reached =
        group.date <= currentDate || group.fixtures.some((fixture) => fixture.homeScore !== null);
      if (reached && group.date <= currentDate) chosen = groupIndex;
    });
    if (chosen >= 0) return chosen;
    let played = -1;
    groups.forEach((group, groupIndex) => {
      if (group.fixtures.some((fixture) => fixture.homeScore !== null)) played = groupIndex;
    });
    return played >= 0 ? played : 0;
  }, [focusCurrent, groups, season.currentDate]);

  useEffect(() => {
    setIndex(null);
  }, [competitionId]);

  useEffect(() => {
    if (!focusCurrent) setIndex(0);
  }, [competitionId, fixtures, focusCurrent]);

  if (groups.length === 0) {
    return <p className="empty">{emptyMessage ?? t("desktop.history.noResults")}</p>;
  }

  const currentIndex = Math.min(index ?? initialIndex, groups.length - 1);
  const current = groups[currentIndex]!;
  const knockoutCarousel =
    groups.some((group) => group.knockout) ||
    competition?.kind === "knockout" ||
    continental ||
    groups.some((group) =>
      group.fixtures.some((fixture) => fixture.competitionId.includes("__PHASE__")),
    );

  const crestOf = (clubId: string) =>
    season.clubs.find((item) => item.id === clubId)?.graphics.crest;
  const cup =
    competition?.kind === "knockout" ||
    continental ||
    isKnockoutFormat(competition?.format, competition?.kind) ||
    groups.some((group) => group.knockout);
  const divisionByClubId = cup ? clubDivisionById(season) : {};

  const divisionBadge = (clubId: string, side: "home" | "away") => {
    if (!cup) return null;
    const tier = divisionByClubId[clubId];
    if (tier === undefined) {
      return (
        <span
          className={`fixture-division fixture-division--${side} is-empty`}
          aria-hidden="true"
        />
      );
    }
    return (
      <span
        className={`fixture-division fixture-division--${side}`}
        title={t("desktop.league.tierLabel", { tier })}
      >
        {t("desktop.league.tierShort", { tier })}
      </span>
    );
  };
  const nationOf = (clubId: string) =>
    continental ? season.clubs.find((item) => item.id === clubId)?.nationId : undefined;

  const renderFixture = (fixture: CarouselFixture, fixtureIndex: number) => (
    <li
      key={`${fixture.competitionId}-${fixture.date}-${fixture.homeId}-${fixture.awayId}-${fixtureIndex}`}
      className="history-result-row"
    >
      <time className="history-result-date" dateTime={fixture.date}>
        {formatFixtureDate(fixture.date, locale)}
      </time>
      <span className="history-result">
        <span className="history-result-club history-result-club--home">
          {divisionBadge(fixture.homeId, "home")}
          {nationOf(fixture.homeId) ? (
            <span className="history-result-country">
              <ClubCountryFlag code={nationOf(fixture.homeId)} />
            </span>
          ) : null}
          <ClubNameCell
            name={fixture.homeName}
            crest={crestOf(fixture.homeId)}
            clubId={fixture.homeId}
            onOpenClub={onOpenClub}
          />
        </span>
        <span className="history-score">
          {fixture.homeScore !== null && fixture.awayScore !== null
            ? `${fixture.homeScore} x ${fixture.awayScore}`
            : "vs"}
          {fixture.homePens != null && fixture.awayPens != null
            ? ` (${fixture.homePens}–${fixture.awayPens})`
            : ""}
        </span>
        <span className="history-result-club history-result-club--away">
          <ClubNameCell
            name={fixture.awayName}
            crest={crestOf(fixture.awayId)}
            clubId={fixture.awayId}
            onOpenClub={onOpenClub}
          />
          {nationOf(fixture.awayId) ? (
            <span className="history-result-country">
              <ClubCountryFlag code={nationOf(fixture.awayId)} />
            </span>
          ) : null}
          {divisionBadge(fixture.awayId, "away")}
        </span>
      </span>
      <span className="history-result-spacer" aria-hidden="true" />
    </li>
  );

  return (
    <div className="history-results-carousel">
      {hideNav ? null : (
        <div className="history-carousel-nav">
          <button
            type="button"
            className="history-carousel-arrow"
            aria-label={t(
              knockoutCarousel ? "desktop.history.previousPhase" : "desktop.history.previousRound",
            )}
            title={t(
              knockoutCarousel ? "desktop.history.previousPhase" : "desktop.history.previousRound",
            )}
            disabled={currentIndex === 0}
            onClick={() => setIndex(Math.max(0, currentIndex - 1))}
          >
            ‹
          </button>
          <div className="history-carousel-title">
            <strong>{current.label}</strong>
            <span className="meta">
              {t("desktop.history.carouselPosition", {
                current: currentIndex + 1,
                total: groups.length,
              })}
            </span>
          </div>
          <button
            type="button"
            className="history-carousel-arrow"
            aria-label={t(
              knockoutCarousel ? "desktop.history.nextPhase" : "desktop.history.nextRound",
            )}
            title={t(knockoutCarousel ? "desktop.history.nextPhase" : "desktop.history.nextRound")}
            disabled={currentIndex >= groups.length - 1}
            onClick={() => setIndex(Math.min(groups.length - 1, currentIndex + 1))}
          >
            ›
          </button>
        </div>
      )}

      {current.draws ? (
        <CupDrawPanel
          draws={current.draws}
          {...(onWatchCupDraw ? { onWatch: onWatchCupDraw } : {})}
        />
      ) : null}

      {current.subgroups.map((subgroup) => (
        <section
          key={subgroup.key}
          className="history-results-subgroup"
          data-fixture-group={
            groupNumberFromCompetitionId(subgroup.fixtures[0]?.competitionId ?? "") ?? undefined
          }
        >
          {subgroup.label ? (
            <h4 className="history-results-group-title">{subgroup.label}</h4>
          ) : null}
          {subgroup.ties ? (
            <div className="history-ties">
              {subgroup.ties.map((tie, tieIndex) => (
                <ul
                  key={`${tieKey(tie[0]!)}-${tieIndex}`}
                  className={`history-results-list history-tie${tie.length > 1 ? " history-tie--legs" : ""}`}
                >
                  {tie.map(renderFixture)}
                </ul>
              ))}
            </div>
          ) : (
            <ul className="history-results-list">{subgroup.fixtures.map(renderFixture)}</ul>
          )}
        </section>
      ))}
    </div>
  );
}
