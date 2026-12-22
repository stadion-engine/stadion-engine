// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf } from "@stadion-engine/football";
import { useMemo } from "react";
import { ClubNameCell } from "../components/ClubNameCell";
import { CompetitionMark } from "../components/CompetitionMark";
import { FixtureDateStack } from "../components/FixtureDateStack";
import {
  cupPhaseId,
  cupPhaseMessageKey,
  teamsRemainingAtRound,
  withCupLegLabel,
} from "../fixtures/cupPhaseLabel";
import { FixtureScore } from "../components/FixtureScore";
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
  /** Prefix round/phase headers with the competition name. */
  showCompetitionLabel?: boolean;
  /** When set, show each club's league division badge (cup lists). */
  divisionByClubId?: Record<string, number>;
  /** Map competition id → kind so cup groups use phase names instead of “Round N”. */
  competitionKindById?: Record<string, CompetitionView["kind"]>;
  /** Clubs entered in each competition, so a cup phase follows the round, not the open day. */
  fieldSizeByCompetitionId?: Record<string, number>;
  /** Competitions keyed by id, so group headers can show the logo and flag. */
  competitionById?: Record<string, CompetitionView>;
  /** How the competition logo and flag sit in group headers and rows. */
  competitionMarkLayout?: "stack" | "row";
  /** With groupBy="date", append round/phase beside the date heading. */
  showRoundWithDate?: boolean;
  /** With groupBy="date", split each date into competition blocks. */
  splitDateByCompetition?: boolean;
  /** When false, rows omit the date stack even if the fixture has a day. */
  showDates?: boolean;
  onOpenClub?: (clubId: string) => void;
}

function crestFor(clubs: ClubView[] | undefined, clubId: string) {
  return clubs?.find((club) => club.id === clubId)?.graphics?.crest;
}

/** Extracts the phase name from `baseId__PHASE__Phase Name[__GROUP__N]`, or null if none. */
function phaseNameFromCompetitionId(competitionId: string): string | null {
  const idx = competitionId.indexOf("__PHASE__");
  if (idx === -1) return null;
  const rest = competitionId.slice(idx + "__PHASE__".length);
  const groupIdx = rest.indexOf("__GROUP__");
  const name = groupIdx === -1 ? rest : rest.slice(0, groupIdx);
  return name.length > 0 ? name : null;
}

/** Extracts the 1-based group number when `competitionId` ends with `__GROUP__N`. */
function groupNumberFromCompetitionId(competitionId: string): number | null {
  const idx = competitionId.indexOf("__GROUP__");
  if (idx === -1) return null;
  const raw = Number(competitionId.slice(idx + "__GROUP__".length));
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

interface FixtureSubgroup {
  key: string;
  groupNumber: number | null;
  label: string | null;
  items: FixtureView[];
}

/** Splits a bucket of fixtures into per-group sections when `__GROUP__N` fixtures are present. */
function splitByStageGroup(
  items: FixtureView[],
  formatGroupLabel: (groupNumber: number) => string,
): FixtureSubgroup[] {
  const hasAnyGroup = items.some((f) => groupNumberFromCompetitionId(f.competitionId) !== null);
  if (!hasAnyGroup) {
    return [{ key: "all", groupNumber: null, label: null, items }];
  }

  const byGroup = new Map<number, FixtureView[]>();
  const ungrouped: FixtureView[] = [];
  for (const fixture of items) {
    const groupNum = groupNumberFromCompetitionId(fixture.competitionId);
    if (groupNum === null) {
      ungrouped.push(fixture);
    } else {
      const bucket = byGroup.get(groupNum) ?? [];
      bucket.push(fixture);
      byGroup.set(groupNum, bucket);
    }
  }

  const subgroups: FixtureSubgroup[] = [...byGroup.entries()]
    .sort(([a], [b]) => a - b)
    .map(([groupNum, groupItems]) => ({
      key: `group-${groupNum}`,
      groupNumber: groupNum,
      label: formatGroupLabel(groupNum),
      items: groupItems,
    }));

  if (ungrouped.length > 0) {
    subgroups.push({ key: "ungrouped", groupNumber: null, label: null, items: ungrouped });
  }
  return subgroups;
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
  showCompetitionLabel = false,
  divisionByClubId,
  competitionKindById,
  fieldSizeByCompetitionId,
  competitionById,
  competitionMarkLayout = "stack",
  showRoundWithDate = false,
  splitDateByCompetition = false,
  showDates = true,
  onOpenClub,
}: FixtureGridProps) {
  const { t, locale } = useLocale();
  const showRowDate = showDates && groupBy !== "date";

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

  function countryFlagFor(competitionId: string, clubId: string): string | undefined {
    const competition =
      competitionById?.[competitionId] ?? competitionById?.[baseCompetitionIdOf(competitionId)];
    if (!competition?.pyramidId?.trim().toLowerCase().startsWith("continental:")) {
      return undefined;
    }
    return clubs?.find((club) => club.id === clubId)?.nationId;
  }

  function kindFor(competitionId: string): CompetitionView["kind"] | undefined {
    return (
      competitionKindById?.[competitionId] ??
      competitionKindById?.[baseCompetitionIdOf(competitionId)]
    );
  }

  function phaseOrRoundLabel(items: FixtureView[]): string {
    const first = items[0];
    if (!first) return "";
    const kind = kindFor(first.competitionId);
    const phaseName = phaseNameFromCompetitionId(first.competitionId);
    const hasGroup = groupNumberFromCompetitionId(first.competitionId) !== null;
    if (kind === "knockout") {
      // Calendar-phase cups embed the explicit phase name (e.g. "Primeira Fase", "Oitavas", "Final")
      let stage: string;
      if (phaseName) {
        stage = phaseName;
      } else {
        const baseId = baseCompetitionIdOf(first.competitionId);
        const field =
          fieldSizeByCompetitionId?.[baseId] ?? fieldSizeByCompetitionId?.[first.competitionId];
        if (!field || field < 2) {
          stage = t("desktop.fixtureGrid.round", { round: first.round });
        } else {
          const teams = teamsRemainingAtRound(field, first.round);
          const phase = cupPhaseId(teams);
          stage =
            phase === "roundOf"
              ? t(cupPhaseMessageKey(phase), { teams })
              : t(cupPhaseMessageKey(phase));
        }
      }
      return withCupLegLabel(stage, items, t);
    }
    const roundText = t("desktop.fixtureGrid.round", { round: first.round });
    // For multi-phase leagues (e.g. "Quadrangular do Acesso", "Mata-Mata do Acesso"),
    // show the phase name when it is a secondary phase (round > 1 and not a regular group/league name)
    if (
      phaseName &&
      !hasGroup &&
      phaseName !== "Temporada Regular" &&
      phaseName !== "Regular Season" &&
      phaseName !== "Fase Regular" &&
      phaseName !== "Primeira Fase"
    ) {
      return `${phaseName} · ${roundText}`;
    }
    return roundText;
  }

  const groups = useMemo(() => {
    const formatGroupLabel = (groupNum: number) =>
      t("desktop.league.groupLabel", { group: groupNum });
    const withSubgroups = (
      entries: {
        key: string;
        label: string | null;
        items: FixtureView[];
        competitionId?: string;
        competitionIds?: string[];
        blocks?: {
          key: string;
          label: string;
          competitionId: string;
          items: FixtureView[];
        }[];
      }[],
    ) =>
      entries.map((entry) => ({
        ...entry,
        subgroups: splitByStageGroup(entry.items, formatGroupLabel),
        blocks: entry.blocks?.map((block) => ({
          ...block,
          subgroups: splitByStageGroup(block.items, formatGroupLabel),
        })),
      }));

    if (groupBy === "none") {
      return withSubgroups([{ key: "all", label: null as string | null, items: fixtures }]);
    }
    if (groupBy === "round") {
      const map = new Map<string, FixtureView[]>();
      for (const fixture of fixtures) {
        const baseId = baseCompetitionIdOf(fixture.competitionId);
        const key = `${baseId}:R${fixture.round}:L${fixture.leg ?? 0}`;
        const list = map.get(key) ?? [];
        list.push(fixture);
        map.set(key, list);
      }
      const multiCompetition =
        new Set(fixtures.map((fixture) => baseCompetitionIdOf(fixture.competitionId))).size > 1;
      return withSubgroups(
        [...map.entries()]
          .sort(([, a], [, b]) => {
            const a0 = a[0]!;
            const b0 = b[0]!;
            const byComp = a0.competitionName.localeCompare(b0.competitionName, undefined, {
              sensitivity: "base",
            });
            if (byComp !== 0) return byComp;
            if (a0.round !== b0.round) return a0.round - b0.round;
            return (a0.leg ?? 0) - (b0.leg ?? 0);
          })
          .map(([key, items]) => {
            const first = items[0];
            const stage = phaseOrRoundLabel(items);
            const kind = first ? kindFor(first.competitionId) : undefined;
            // Cups always show competition · phase; leagues only when mixed.
            const label = !first
              ? stage
              : kind === "knockout" || multiCompetition || showCompetitionLabel
                ? `${first.competitionName} · ${stage}`
                : stage;
            return {
              key,
              label,
              items,
              competitionId: first ? baseCompetitionIdOf(first.competitionId) : undefined,
            };
          }),
      );
    }
    if (groupBy === "competition") {
      const map = new Map<string, { name: string; items: FixtureView[] }>();
      for (const fixture of fixtures) {
        const baseId = baseCompetitionIdOf(fixture.competitionId);
        const entry = map.get(baseId) ?? {
          name: fixture.competitionName,
          items: [],
        };
        entry.items.push(fixture);
        map.set(baseId, entry);
      }
      return withSubgroups(
        [...map.entries()]
          .sort(([, a], [, b]) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
          .map(([id, entry]) => ({
            key: id,
            label: entry.name,
            items: entry.items,
            competitionId: id,
          })),
      );
    }
    const map = new Map<string, FixtureView[]>();
    for (const fixture of fixtures) {
      const key = fixture.scheduledOn ?? `R${fixture.round}`;
      const list = map.get(key) ?? [];
      list.push(fixture);
      map.set(key, list);
    }
    return withSubgroups(
      [...map.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, items]) => {
          const dateLabel = key.includes("-") ? formatFixtureDate(key, locale) : key;
          const competitionIds = [
            ...new Set(items.map((fixture) => baseCompetitionIdOf(fixture.competitionId))),
          ];
          const competitionId = competitionIds.length === 1 ? competitionIds[0] : undefined;
          if (splitDateByCompetition) {
            const byComp = new Map<string, FixtureView[]>();
            for (const fixture of items) {
              const baseId = baseCompetitionIdOf(fixture.competitionId);
              const list = byComp.get(baseId) ?? [];
              list.push(fixture);
              byComp.set(baseId, list);
            }
            const blocks = [...byComp.entries()]
              .sort(([, a], [, b]) =>
                a[0]!.competitionName.localeCompare(b[0]!.competitionName, undefined, {
                  sensitivity: "base",
                }),
              )
              .map(([id, compItems]) => ({
                key: `${key}:${id}`,
                competitionId: id,
                label: `${compItems[0]!.competitionName} · ${phaseOrRoundLabel(compItems)}`,
                items: compItems,
              }));
            return { key, label: dateLabel, items, competitionId, blocks };
          }
          if (!showRoundWithDate) {
            return { key, label: dateLabel, items, competitionId, competitionIds };
          }
          // One label per competition+round on this date (cup → phase name).
          const stageKeys = new Map<string, FixtureView[]>();
          for (const fixture of items) {
            const baseId = baseCompetitionIdOf(fixture.competitionId);
            const stageKey = `${baseId}:R${fixture.round}:L${fixture.leg ?? 0}`;
            const list = stageKeys.get(stageKey) ?? [];
            list.push(fixture);
            stageKeys.set(stageKey, list);
          }
          const stageLabels = [...stageKeys.values()].map((stageItems) => {
            const stage = phaseOrRoundLabel(stageItems);
            if (!showCompetitionLabel) return stage;
            return `${stageItems[0]!.competitionName} · ${stage}`;
          });
          const uniqueStages = [...new Set(stageLabels)];
          if (uniqueStages.length === 0) {
            return { key, label: dateLabel, items, competitionId, competitionIds };
          }
          return {
            key,
            label: `${dateLabel} · ${uniqueStages.join(" · ")}`,
            items,
            competitionId,
            competitionIds,
          };
        }),
    );
  }, [
    competitionKindById,
    fieldSizeByCompetitionId,
    fixtures,
    groupBy,
    locale,
    showCompetitionLabel,
    showRoundWithDate,
    splitDateByCompetition,
    t,
  ]);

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
          {group.label ? (
            <h4 className="fixture-grid-group-title">
              {(group.competitionIds ?? (group.competitionId ? [group.competitionId] : [])).map(
                (competitionId) =>
                  competitionById?.[competitionId] ? (
                    <CompetitionMark
                      key={competitionId}
                      competition={competitionById[competitionId]!}
                      size="sm"
                      layout={competitionMarkLayout}
                    />
                  ) : null,
              )}
              <span>{group.label}</span>
            </h4>
          ) : null}
          {(group.blocks ?? [{ key: group.key, subgroups: group.subgroups }]).map((block) => (
            <div key={block.key} className={group.blocks ? "fixture-grid-competition" : undefined}>
              {"label" in block && block.label ? (
                <h5 className="fixture-grid-competition-title">
                  {"competitionId" in block &&
                  block.competitionId &&
                  competitionById?.[block.competitionId] ? (
                    <CompetitionMark
                      competition={competitionById[block.competitionId]!}
                      size="sm"
                      layout={competitionMarkLayout}
                    />
                  ) : null}
                  <span>{block.label}</span>
                </h5>
              ) : null}
              {block.subgroups.map((subgroup) => {
                const list = (
                  <ul className="fixture-grid-list">
                    {subgroup.items.map((fixture) => {
                      const selected = selectedId === fixture.id;
                      const showScore =
                        showScores &&
                        (fixture.homeScore !== null ||
                          (fixture.leg === 2 &&
                            fixture.firstLegHome != null &&
                            fixture.firstLegAway != null));
                      const showDivisions =
                        Boolean(divisionByClubId) &&
                        (!competitionKindById || kindFor(fixture.competitionId) === "knockout");
                      const homeDivision = divisionBadge(fixture.homeId);
                      const awayDivision = divisionBadge(fixture.awayId);
                      const hasScoreExtras =
                        showScore &&
                        ((fixture.leg === 2 &&
                          fixture.firstLegHome != null &&
                          fixture.firstLegAway != null) ||
                          (fixture.homePens != null && fixture.awayPens != null));
                      const rowClass = [
                        "fixture-grid-row",
                        showRowDate ? "has-date" : "",
                        showCompetition ? "has-competition" : "",
                        hasScoreExtras ? "has-score-extras" : "",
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
                              {competitionById?.[baseCompetitionIdOf(fixture.competitionId)] ? (
                                <CompetitionMark
                                  competition={
                                    competitionById[baseCompetitionIdOf(fixture.competitionId)]!
                                  }
                                  size="sm"
                                  layout={competitionMarkLayout}
                                />
                              ) : null}
                              {fixture.competitionName}
                            </span>
                          ) : null}
                          <span className="fixture-home">
                            {showDivisions && homeDivision ? (
                              <span
                                className="fixture-division fixture-division--home"
                                title={divisionTitle(fixture.homeId)}
                              >
                                {homeDivision}
                              </span>
                            ) : null}
                            <ClubNameCell
                              name={fixture.homeName}
                              crest={crestFor(clubs, fixture.homeId)}
                              clubId={fixture.homeId}
                              onOpenClub={onOpenClub}
                              countryCode={countryFlagFor(fixture.competitionId, fixture.homeId)}
                            />
                          </span>
                          {showScore ? (
                            <strong className="fixture-grid-score">
                              <FixtureScore fixture={fixture} />
                            </strong>
                          ) : (
                            <span className="fixture-grid-vs">vs</span>
                          )}
                          <span className="fixture-away">
                            <ClubNameCell
                              name={fixture.awayName}
                              crest={crestFor(clubs, fixture.awayId)}
                              clubId={fixture.awayId}
                              onOpenClub={onOpenClub}
                              countryCode={countryFlagFor(fixture.competitionId, fixture.awayId)}
                            />
                            {showDivisions && awayDivision ? (
                              <span
                                className="fixture-division fixture-division--away"
                                title={divisionTitle(fixture.awayId)}
                              >
                                {awayDivision}
                              </span>
                            ) : null}
                          </span>
                        </>
                      );

                      return (
                        <li key={fixture.id}>
                          <div
                            className={rowClass}
                            data-scheduled-on={fixture.scheduledOn}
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
                );

                if (!subgroup.label) {
                  return <div key={subgroup.key}>{list}</div>;
                }
                return (
                  <div
                    className="fixture-grid-subgroup"
                    key={subgroup.key}
                    {...(subgroup.groupNumber !== null
                      ? { "data-fixture-group": String(subgroup.groupNumber) }
                      : {})}
                  >
                    <h5 className="fixture-grid-subgroup-title">{subgroup.label}</h5>
                    {list}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
