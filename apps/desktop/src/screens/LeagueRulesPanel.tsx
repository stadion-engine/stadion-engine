// SPDX-License-Identifier: AGPL-3.0-or-later
import { cupPhaseLabelForRound } from "../fixtures/cupPhaseLabel";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import type { CompetitionRulesView, CompetitionView } from "../worker/messages";

interface LeagueRulesPanelProps {
  competition: CompetitionView;
}

export function LeagueRulesPanel({ competition }: LeagueRulesPanelProps) {
  const { t, locale } = useLocale();
  const rules = competition.rules;
  if (!rules) {
    return <p className="empty">{t("desktop.league.rulesMissing")}</p>;
  }

  const league = competition.kind !== "knockout";
  return (
    <div className="league-rules">
      <section className="league-rules-card">
        <h3>{t("desktop.league.rulesTitle")}</h3>
        <dl className="league-rules-list">
          <RuleRow label={t("desktop.league.rulesFormat")} value={formatLabel(competition, t)} />
          <RuleRow label={t("desktop.league.rulesClubs")} value={String(rules.clubCount)} />
          {league ? (
            <RuleRow
              label={t("desktop.league.rulesLegs")}
              value={
                rules.legs >= 2
                  ? t("desktop.league.rulesLegsHomeAway")
                  : t("desktop.league.rulesLegsSingle")
              }
            />
          ) : null}
          {league ? (
            <RuleRow
              label={t("desktop.league.rulesPoints")}
              value={t("desktop.league.rulesPointsValue", {
                win: rules.pointsWin,
                draw: rules.pointsDraw,
                loss: rules.pointsLoss,
              })}
            />
          ) : null}
        </dl>
      </section>

      {league ? (
        <section className="league-rules-card">
          <h3>{t("desktop.league.rulesTiebreak")}</h3>
          <ol className="league-rules-tiebreak">
            {rules.tiebreakers.map((item) => (
              <li key={item}>{tiebreakLabel(item, t)}</li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="league-rules-card">
        <h3>{t("desktop.league.rulesCalendar")}</h3>
        <dl className="league-rules-list">
          <RuleRow
            label={t("desktop.league.rulesWindow")}
            value={`${formatFixtureDate(rules.startDate, locale)} – ${formatFixtureDate(rules.endDate, locale)}`}
          />
          <RuleRow
            label={t("desktop.league.rulesPreferredDay")}
            value={weekdayLabel(rules.preferredWeekday, t)}
          />
          <RuleRow label={t("desktop.league.rulesSpread")} value={String(rules.weekdaySpread)} />
          <RuleRow
            label={t("desktop.league.rulesWeekCap")}
            value={String(rules.maxMatchesPerWeek)}
          />
          {rules.lastRoundSameDay ? (
            <RuleRow
              label={t("desktop.league.rulesLastRound")}
              value={t("desktop.league.rulesLastRoundSameDay")}
            />
          ) : null}
          {(rules.mondayMatches ?? 0) > 0 ? (
            <RuleRow
              label={t("desktop.league.rulesRoundShape")}
              value={t("desktop.league.rulesRoundShapeValue", {
                monday: rules.mondayMatches ?? 0,
                leadMin: rules.sundayLeadMin ?? 1,
                leadMax: rules.sundayLeadMax ?? 2,
                fridayMax: rules.fridayOverflowMax ?? 0,
              })}
            />
          ) : null}
          {rules.startAfterName || rules.startAfter ? (
            <RuleRow
              label={t("desktop.league.rulesStartAfter")}
              value={`${rules.startAfterName ?? rules.startAfter} · ${t("desktop.league.rulesStartOffset", { days: rules.startOffsetDays })}`}
            />
          ) : null}
          {rules.endWeekLast && rules.endWeekday !== undefined ? (
            <RuleRow
              label={t("desktop.league.rulesEndAnchor")}
              value={t("desktop.league.rulesEndLastWeek", {
                weekday: weekdayLabel(rules.endWeekday, t),
                offset: rules.endOffsetDays,
              })}
            />
          ) : null}
        </dl>
        {rules.roundMonths && rules.roundMonths.length > 0 ? (
          <>
            <h4>{t("desktop.league.rulesRoundMonths")}</h4>
            <ul className="league-rules-months">
              {rules.roundMonths.map((month, index) => {
                const round = index + 1;
                return (
                  <li key={`${month}-${round}`}>
                    {t("desktop.league.rulesRoundMonth", {
                      phase: league
                        ? t("desktop.fixtureGrid.round", { round })
                        : cupPhaseLabelForRound(rules.clubCount, round, t),
                      month: monthLabel(month, t),
                    })}
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
      </section>

      {league ? (
        <section className="league-rules-card">
          <h3>{t("desktop.league.rulesPromotion")}</h3>
          {rules.promotionSlots === 0 && rules.relegationSlots === 0 ? (
            <p>{t("desktop.league.rulesNoMovement")}</p>
          ) : (
            <dl className="league-rules-list">
              {rules.promotionSlots > 0 ? (
                <RuleRow
                  label={t("desktop.league.rulesPromotionSlots", { count: rules.promotionSlots })}
                  value={
                    rules.promotionTo
                      ? t("desktop.league.rulesPromotionTo", { name: rules.promotionTo })
                      : String(rules.promotionSlots)
                  }
                />
              ) : null}
              {rules.relegationSlots > 0 ? (
                <RuleRow
                  label={t("desktop.league.rulesRelegationSlots", {
                    count: rules.relegationSlots,
                  })}
                  value={
                    rules.relegationTo
                      ? t("desktop.league.rulesRelegationTo", { name: rules.relegationTo })
                      : String(rules.relegationSlots)
                  }
                />
              ) : null}
            </dl>
          )}
        </section>
      ) : null}

      {rules.cupDraw ? <CupRulesCard rules={rules} /> : null}
    </div>
  );
}

function CupRulesCard({ rules }: { rules: CompetitionRulesView }) {
  const { t } = useLocale();
  const draw = rules.cupDraw;
  if (!draw) return null;
  return (
    <section className="league-rules-card">
      <h3>{t("desktop.league.rulesCup")}</h3>
      <dl className="league-rules-list">
        <RuleRow
          label={t("desktop.league.rulesShuffle")}
          value={draw.shuffle ? t("desktop.league.rulesYes") : t("desktop.league.rulesNo")}
        />
        {draw.avoidSameRegionUntilTeams > 0 ? (
          <RuleRow
            label={t("desktop.league.rulesAvoidRegion", {
              count: draw.avoidSameRegionUntilTeams,
            })}
            value={t("desktop.league.rulesYes")}
          />
        ) : null}
        {draw.avoidSameDivisionUntilTeams > 0 ? (
          <RuleRow
            label={t("desktop.league.rulesAvoidDivision", {
              count: draw.avoidSameDivisionUntilTeams,
            })}
            value={t("desktop.league.rulesYes")}
          />
        ) : null}
        <RuleRow
          label={t("desktop.league.rulesOppositeDivisions")}
          value={
            draw.oppositeDivisions ? t("desktop.league.rulesYes") : t("desktop.league.rulesNo")
          }
        />
        <RuleRow
          label={t("desktop.league.rulesPenalties")}
          value={draw.penaltiesOnDraw ? t("desktop.league.rulesYes") : t("desktop.league.rulesNo")}
        />
        <RuleRow
          label={t("desktop.league.rulesDrawDelay", { days: draw.drawDelayDays })}
          value={String(draw.drawDelayDays)}
        />
      </dl>
      {rules.roundLegs && rules.roundLegs.length > 0 ? (
        <p className="muted">
          {rules.roundLegs
            .map((legs, index) =>
              t("desktop.league.rulesRoundMonth", {
                phase: cupPhaseLabelForRound(rules.clubCount, index + 1, t),
                month:
                  legs >= 2
                    ? t("desktop.league.rulesLegsHomeAway")
                    : t("desktop.league.rulesLegsSingle"),
              }),
            )
            .join(" · ")}
        </p>
      ) : null}
    </section>
  );
}

function RuleRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="league-rules-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function formatLabel(
  competition: CompetitionView,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (competition.kind === "knockout") return t("desktop.league.kindCup");
  return t("desktop.league.kindLeague");
}

function tiebreakLabel(
  item: string,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (item === "goalDifference") return t("desktop.league.rulesTiebreakGoalDifference");
  if (item === "goalsFor") return t("desktop.league.rulesTiebreakGoalsFor");
  return t("desktop.league.rulesTiebreakPoints");
}

function weekdayLabel(
  weekday: number,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  return t(`desktop.league.rulesWeekday${weekday}`);
}

function monthLabel(
  month: number,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  return t(`desktop.league.rulesMonth${month}`);
}
