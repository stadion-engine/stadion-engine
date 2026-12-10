// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { ClubNameCell } from "../components/ClubNameCell";
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import type { ClubView, FixtureView } from "../worker/messages";

interface FixtureGridProps {
  fixtures: FixtureView[];
  clubs?: ClubView[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Default: round — header carries the round; rows stay team-focused. */
  groupBy?: "round" | "date" | "none";
  emptyMessage?: string;
  showScores?: boolean;
  /** When set, show each club's league division badge (cup lists). */
  divisionByClubId?: Record<string, number>;
  /** With groupBy="date", append round number(s) beside the date heading. */
  showRoundWithDate?: boolean;
  onOpenClub?: (clubId: string) => void;
}

function crestFor(clubs: ClubView[] | undefined, clubId: string) {
  return clubs?.find((club) => club.id === clubId)?.graphics.crest;
}

function DayStack({ iso, locale }: { iso: string | undefined; locale: string }) {
  if (!iso) {
    return (
      <span className="fixture-date-stack" aria-hidden>
        <span className="fixture-date-day">—</span>
      </span>
    );
  }
  const tag = dateLocaleTag(locale);
  const date = new Date(`${iso}T12:00:00.000Z`);
  const day = date.toLocaleDateString(tag, { day: "2-digit" });
  const month = date.toLocaleDateString(tag, { month: "short" }).replace(/\./g, "").slice(0, 3);
  return (
    <span className="fixture-date-stack" title={formatFixtureDate(iso, locale)}>
      <span className="fixture-date-day">{day}</span>
      <span className="fixture-date-month">{month}</span>
    </span>
  );
}

/** Dense fixture rows; prefer grouping by round so R# is not repeated per row. */
export function FixtureGrid({
  fixtures,
  clubs,
  selectedId,
  onSelect,
  groupBy = "round",
  emptyMessage,
  showScores = false,
  divisionByClubId,
  showRoundWithDate = false,
  onOpenClub,
}: FixtureGridProps) {
  const { t, locale } = useLocale();
  const showRowDate = groupBy !== "date";

  function divisionBadge(clubId: string): string | undefined {
    const tier = divisionByClubId?.[clubId];
    if (tier === undefined) return undefined;
    return t("desktop.league.tierShort", { tier });
  }

  function divisionTitle(clubId: string): string | undefined {
    const tier = divisionByClubId?.[clubId];
    if (tier === undefined) return undefined;
    return t("desktop.league.tierLabel", { tier });
  }

  const groups = useMemo(() => {
    if (groupBy === "none") {
      return [{ key: "all", label: null as string | null, items: fixtures }];
    }
    if (groupBy === "round") {
      const map = new Map<number, FixtureView[]>();
      for (const fixture of fixtures) {
        const list = map.get(fixture.round) ?? [];
        list.push(fixture);
        map.set(fixture.round, list);
      }
      return [...map.entries()]
        .sort(([a], [b]) => a - b)
        .map(([round, items]) => ({
          key: `R${round}`,
          label: t("desktop.fixtureGrid.round", { round }),
          items,
        }));
    }
    const map = new Map<string, FixtureView[]>();
    for (const fixture of fixtures) {
      const key = fixture.scheduledOn ?? `R${fixture.round}`;
      const list = map.get(key) ?? [];
      list.push(fixture);
      map.set(key, list);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, items]) => {
        const dateLabel = key.includes("-") ? formatFixtureDate(key, locale) : key;
        if (!showRoundWithDate) {
          return { key, label: dateLabel, items };
        }
        const rounds = [...new Set(items.map((fixture) => fixture.round))].sort((a, b) => a - b);
        if (rounds.length === 0) {
          return { key, label: dateLabel, items };
        }
        const roundLabel = rounds
          .map((round) => t("desktop.fixtureGrid.round", { round }))
          .join(" · ");
        return { key, label: `${dateLabel} · ${roundLabel}`, items };
      });
  }, [fixtures, groupBy, locale, showRoundWithDate, t]);

  if (fixtures.length === 0) {
    return <p className="empty">{emptyMessage ?? t("desktop.fixtureGrid.empty")}</p>;
  }

  return (
    <div className="fixture-grid">
      {groups.map((group) => (
        <div
          className="fixture-grid-group"
          key={group.key}
          {...(groupBy === "date" && group.key.includes("-")
            ? { "data-fixture-date": group.key, id: `fixture-date-${group.key}` }
            : {})}
        >
          {group.label ? <h4 className="fixture-grid-group-title">{group.label}</h4> : null}
          <ul className="fixture-grid-list">
            {group.items.map((fixture) => {
              const selected = selectedId === fixture.id;
              const score =
                showScores && fixture.homeScore !== null
                  ? `${fixture.homeScore}–${fixture.awayScore}`
                  : null;
              const showDivisions = Boolean(divisionByClubId);
              const homeDivision = divisionBadge(fixture.homeId);
              const awayDivision = divisionBadge(fixture.awayId);
              const rowClass = [
                "fixture-grid-row",
                showRowDate ? "has-date" : "",
                showDivisions ? "has-divisions" : "",
                selected ? "is-selected" : "",
              ]
                .filter(Boolean)
                .join(" ");
              const content = (
                <>
                  {showRowDate ? <DayStack iso={fixture.scheduledOn} locale={locale} /> : null}
                  {showDivisions ? (
                    <span
                      className={`fixture-division fixture-division--home${homeDivision ? "" : " is-empty"}`}
                      title={divisionTitle(fixture.homeId)}
                    >
                      {homeDivision ?? ""}
                    </span>
                  ) : null}
                  <span className="fixture-home">
                    <ClubNameCell
                      name={fixture.homeName}
                      crest={crestFor(clubs, fixture.homeId)}
                      clubId={fixture.homeId}
                      onOpenClub={onOpenClub}
                    />
                  </span>
                  {score ? (
                    <strong className="fixture-grid-score">{score}</strong>
                  ) : (
                    <span className="fixture-grid-vs">vs</span>
                  )}
                  <span className="fixture-away">
                    <ClubNameCell
                      name={fixture.awayName}
                      crest={crestFor(clubs, fixture.awayId)}
                      clubId={fixture.awayId}
                      onOpenClub={onOpenClub}
                    />
                  </span>
                  {showDivisions ? (
                    <span
                      className={`fixture-division fixture-division--away${awayDivision ? "" : " is-empty"}`}
                      title={divisionTitle(fixture.awayId)}
                    >
                      {awayDivision ?? ""}
                    </span>
                  ) : null}
                </>
              );

              return (
                <li key={fixture.id}>
                  <div
                    className={rowClass}
                    role={onSelect ? "button" : undefined}
                    tabIndex={onSelect ? 0 : undefined}
                    onClick={onSelect ? () => onSelect(fixture.id) : undefined}
                    onKeyDown={
                      onSelect
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              onSelect(fixture.id);
                            }
                          }
                        : undefined
                    }
                  >
                    {content}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
