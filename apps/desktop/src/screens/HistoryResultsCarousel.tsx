// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import { ClubCountryFlag } from "../components/ClubCountryFlag";
import { ClubNameCell } from "../components/ClubNameCell";
import { cupPhaseId, cupPhaseMessageKey, cupPhaseTeamsRemaining } from "../fixtures/cupPhaseLabel";
import { useLocale } from "../i18n/LocaleProvider";
import { clubDivisionById } from "../league/clubDivision";
import { formatFixtureDate } from "../state/types";
import type { CompetitionView, SeasonHistoryFixture, SeasonView } from "../worker/messages";

interface HistoryResultsCarouselProps {
  season: SeasonView;
  competitionId: string;
  fixtures: SeasonHistoryFixture[];
  onOpenClub: (clubId: string) => void;
}

interface ResultSubgroup {
  key: string;
  label: string | null;
  fixtures: SeasonHistoryFixture[];
  ties: SeasonHistoryFixture[][] | null;
}

interface ResultGroup {
  key: string;
  label: string;
  knockout: boolean;
  date: string;
  round: number;
  fixtures: SeasonHistoryFixture[];
  subgroups: ResultSubgroup[];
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

function tieKey(fixture: SeasonHistoryFixture): string {
  const a = fixture.homeId;
  const b = fixture.awayId;
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function tieCount(fixtures: SeasonHistoryFixture[]): number {
  return new Set(fixtures.map(tieKey)).size;
}

function byDate(left: SeasonHistoryFixture, right: SeasonHistoryFixture): number {
  return left.date.localeCompare(right.date) || left.homeName.localeCompare(right.homeName);
}

function earliestDate(fixtures: SeasonHistoryFixture[]): string {
  return fixtures.reduce(
    (earliest, fixture) => (fixture.date < earliest ? fixture.date : earliest),
    fixtures[0]?.date ?? "",
  );
}

function tiesOf(fixtures: SeasonHistoryFixture[]): SeasonHistoryFixture[][] {
  const ties = new Map<string, SeasonHistoryFixture[]>();
  for (const fixture of [...fixtures].sort(byDate)) {
    const key = tieKey(fixture);
    const list = ties.get(key) ?? [];
    list.push(fixture);
    ties.set(key, list);
  }
  return [...ties.values()];
}

function sameTieSet(left: SeasonHistoryFixture[], right: SeasonHistoryFixture[]): boolean {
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
}: HistoryResultsCarouselProps) {
  const { t, locale } = useLocale();
  const [index, setIndex] = useState(0);

  const competition =
    season.competitions.find((item) => item.id === competitionId) ??
    season.competitions.find((item) => item.id === baseCompetitionId(competitionId));
  const continental = Boolean(
    competition?.pyramidId?.trim().toLowerCase().startsWith("continental:"),
  );

  const groups = useMemo(() => {
    const parentKnockout = isKnockoutFormat(competition?.format, competition?.kind);
    const cup = competition?.kind === "knockout" || parentKnockout || continental;

    const knockoutOf = (fixture: SeasonHistoryFixture) => {
      const phaseName = phaseNameFromCompetitionId(fixture.competitionId);
      const configuredPhase = phaseName
        ? competition?.calendar?.phases.find((phase) => phase.name === phaseName)
        : undefined;
      const child = season.competitions.find((item) => item.id === fixture.competitionId);
      if (fixture.competitionId.includes("__GROUP__")) return false;
      if (configuredPhase) {
        return configuredPhase.format === "knockout" || configuredPhase.format === "single_match";
      }
      if (!fixture.competitionId.includes("__PHASE__")) return parentKnockout;
      if (child) return isKnockoutFormat(child.format, child.kind);
      return phaseName
        ? /mata|knockout|repescagem|playoff|final|oitavas|quartas|semi/i.test(phaseName)
        : false;
    };

    const groupStageOf = (fixture: SeasonHistoryFixture) =>
      fixture.competitionId.includes("__GROUP__");

    const buckets = new Map<string, SeasonHistoryFixture[]>();
    for (const fixture of fixtures) {
      const phaseName = phaseNameFromCompetitionId(fixture.competitionId);
      const phaseKey = phaseName
        ? `${baseCompetitionId(fixture.competitionId)}__PHASE__${phaseName}`
        : fixture.competitionId;
      const key = groupStageOf(fixture) ? phaseKey : `${phaseKey}:R${fixture.round}`;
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
        label = phaseName ?? "";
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
        const sections = new Map<string, SeasonHistoryFixture[]>();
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

    result.sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        left.round - right.round ||
        left.key.localeCompare(right.key),
    );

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

    return result;
  }, [competition, continental, fixtures, season.competitions, t]);

  useEffect(() => {
    setIndex(0);
  }, [competitionId, fixtures]);

  if (groups.length === 0) {
    return <p className="empty">{t("desktop.history.noResults")}</p>;
  }

  const currentIndex = Math.min(index, groups.length - 1);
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

  const renderFixture = (fixture: SeasonHistoryFixture, fixtureIndex: number) => (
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
          {fixture.homeScore} x {fixture.awayScore}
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
          onClick={() => setIndex((value) => Math.max(0, value - 1))}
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
          onClick={() => setIndex((value) => Math.min(groups.length - 1, value + 1))}
        >
          ›
        </button>
      </div>

      {current.subgroups.map((subgroup) => (
        <section key={subgroup.key} className="history-results-subgroup">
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
