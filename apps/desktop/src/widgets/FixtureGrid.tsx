// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { ClubNameCell } from "../components/ClubNameCell";
import { FixtureDateStack } from "../components/FixtureDateStack";
import {
  countKnockoutTies,
  cupPhaseId,
  cupPhaseMessageKey,
  cupPhaseTeamsRemaining,
} from "../fixtures/cupPhaseLabel";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import type { ClubView, CompetitionView, FixtureView } from "../worker/messages";

interface FixtureGridProps {
  fixtures: FixtureView[];
  clubs?: ClubView[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Default: round — header carries the round; rows stay team-focused. */
  groupBy?: "round" | "date" | "competition" | "none";
  emptyMessage?: string;
  showScores?: boolean;
  /** Show competition name on each row (when not grouping by competition). */
  showCompetition?: boolean;
  /** When set, show each club's league division badge (cup lists). */
  divisionByClubId?: Record<string, number>;
  /** Map competition id → kind so cup groups use phase names instead of “Round N”. */
  competitionKindById?: Record<string, CompetitionView["kind"]>;
  /** With groupBy="date", append round/phase beside the date heading. */
  showRoundWithDate?: boolean;
  onOpenClub?: (clubId: string) => void;
}

function crestFor(clubs: ClubView[] | undefined, clubId: string) {
  return clubs?.find((club) => club.id === clubId)?.graphics.crest;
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
  showCompetition = false,
  divisionByClubId,
  competitionKindById,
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

  function phaseOrRoundLabel(items: FixtureView[]): string {
    const first = items[0];
    if (!first) return "";
    const kind = competitionKindById?.[first.competitionId];
    if (kind === "knockout") {
      const ties = countKnockoutTies(items);
      const teams = cupPhaseTeamsRemaining(ties);
      const phase = cupPhaseId(teams);
      if (phase === "roundOf") {
        return t(cupPhaseMessageKey(phase), { teams });
      }
      return t(cupPhaseMessageKey(phase));
    }
    return t("desktop.fixtureGrid.round", { round: first.round });
  }

  const groups = useMemo(() => {
    if (groupBy === "none") {
      return [{ key: "all", label: null as string | null, items: fixtures }];
    }
    if (groupBy === "round") {
      const map = new Map<string, FixtureView[]>();
      for (const fixture of fixtures) {
        const key = `${fixture.competitionId}:R${fixture.round}`;
        const list = map.get(key) ?? [];
        list.push(fixture);
        map.set(key, list);
      }
      const multiCompetition = new Set(fixtures.map((fixture) => fixture.competitionId)).size > 1;
      return [...map.entries()]
        .sort(([, a], [, b]) => {
          const a0 = a[0]!;
          const b0 = b[0]!;
          const byComp = a0.competitionName.localeCompare(b0.competitionName, undefined, {
            sensitivity: "base",
          });
          return byComp !== 0 ? byComp : a0.round - b0.round;
        })
        .map(([key, items]) => {
          const first = items[0];
          const stage = phaseOrRoundLabel(items);
          const kind = first ? competitionKindById?.[first.competitionId] : undefined;
          // Cups always show competition · phase; leagues only when mixed.
          const label = !first
            ? stage
            : kind === "knockout" || multiCompetition
              ? `${first.competitionName} · ${stage}`
              : stage;
          return {
            key,
            label,
            items,
          };
        });
    }
    if (groupBy === "competition") {
      const map = new Map<string, { name: string; items: FixtureView[] }>();
      for (const fixture of fixtures) {
        const entry = map.get(fixture.competitionId) ?? {
          name: fixture.competitionName,
          items: [],
        };
        entry.items.push(fixture);
        map.set(fixture.competitionId, entry);
      }
      return [...map.entries()]
        .sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
        .map(([id, entry]) => ({
          key: id,
          label: entry.name,
          items: entry.items,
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
        // One label per competition+round on this date (cup → phase name).
        const stageKeys = new Map<string, FixtureView[]>();
        for (const fixture of items) {
          const stageKey = `${fixture.competitionId}:R${fixture.round}`;
          const list = stageKeys.get(stageKey) ?? [];
          list.push(fixture);
          stageKeys.set(stageKey, list);
        }
        const stageLabels = [...stageKeys.values()].map((stageItems) =>
          phaseOrRoundLabel(stageItems),
        );
        const uniqueStages = [...new Set(stageLabels)];
        if (uniqueStages.length === 0) {
          return { key, label: dateLabel, items };
        }
        return { key, label: `${dateLabel} · ${uniqueStages.join(" · ")}`, items };
      });
  }, [competitionKindById, fixtures, groupBy, locale, showRoundWithDate, t]);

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
                showCompetition ? "has-competition" : "",
                showDivisions ? "has-divisions" : "",
                selected ? "is-selected" : "",
              ]
                .filter(Boolean)
                .join(" ");
              const content = (
                <>
                  {showRowDate ? (
                    <FixtureDateStack iso={fixture.scheduledOn} locale={locale} />
                  ) : null}
                  {showCompetition ? (
                    <span className="fixture-competition" title={fixture.competitionName}>
                      {fixture.competitionName}
                    </span>
                  ) : null}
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
