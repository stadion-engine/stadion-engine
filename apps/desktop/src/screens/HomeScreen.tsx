// SPDX-License-Identifier: AGPL-3.0-or-later
import { ClubNameCell } from "../components/ClubNameCell";
import { ReputationStars } from "../components/ReputationStars";
import { useLocale } from "../i18n/LocaleProvider";
import { CalendarStrip } from "../widgets/CalendarStrip";
import { FixtureGrid } from "../widgets/FixtureGrid";
import { Widget, WidgetGrid } from "../widgets/Widget";
import type { ClubView, FixtureView, SeasonView } from "../worker/messages";

interface HomeScreenProps {
  season: SeasonView;
  focusedClub: ClubView | null;
  nextFixtures: FixtureView[];
  latestFixtures: FixtureView[];
  inboxCount: number;
  onOpenMatch: () => void;
  onOpenInbox: () => void;
  onOpenClub: (clubId: string) => void;
}

export function HomeScreen({
  season,
  focusedClub,
  nextFixtures,
  latestFixtures,
  inboxCount,
  onOpenMatch,
  onOpenInbox,
  onOpenClub,
}: HomeScreenProps) {
  const { t } = useLocale();
  const preview = nextFixtures.slice(0, 8);
  const standing = focusedClub
    ? season.standings.find((row) => row.participantId === focusedClub.id)
    : undefined;

  const nextState =
    season.phase !== "playing" ? "empty" : preview.length === 0 ? "empty" : "normal";

  return (
    <div className="screen home-screen">
      <h2 className="screen-title">{t("desktop.home.title")}</h2>
      <p className="meta">
        {t("desktop.home.overview")}
        {focusedClub ? t("desktop.home.focusing", { club: focusedClub.name }) : ""}
      </p>

      <WidgetGrid>
        <Widget
          id="home.next-matchday"
          title={t("desktop.home.nextMatchday")}
          state={nextState}
          emptyMessage={
            season.phase !== "playing"
              ? t("desktop.home.seasonFinished")
              : t("desktop.home.noFixtures")
          }
          actions={
            season.phase === "playing" ? (
              <button type="button" className="btn btn-compact btn-secondary" onClick={onOpenMatch}>
                {t("desktop.home.matchCentre")}
              </button>
            ) : null
          }
        >
          <CalendarStrip fixtures={season.fixtures} currentDate={season.currentDate} maxDays={6} />
          <FixtureGrid fixtures={preview} clubs={season.clubs} onOpenClub={onOpenClub} />
          {nextFixtures.length > preview.length ? (
            <p className="muted fixtures-hint">
              {t("desktop.home.moreFixtures", { count: nextFixtures.length - preview.length })}
            </p>
          ) : null}
        </Widget>

        <Widget
          id="home.focus-club"
          title={t("desktop.home.focusClub")}
          state={focusedClub && standing ? "normal" : "empty"}
          emptyMessage={t("desktop.home.selectFocus")}
        >
          {focusedClub && standing ? (
            <div className="home-club-stats">
              <p>
                <ClubNameCell
                  name={focusedClub.name}
                  crest={focusedClub.graphics.crest}
                  clubId={focusedClub.id}
                  onOpenClub={onOpenClub}
                />
              </p>
              <ReputationStars reputation={focusedClub.reputation} size="sm" />
              <p className="muted">
                {t("desktop.table.p")} {standing.played} · {t("desktop.table.w")} {standing.won} ·{" "}
                {t("desktop.table.d")} {standing.drawn} · {t("desktop.table.l")} {standing.lost} ·{" "}
                <span className="pts">
                  {standing.points} {t("desktop.table.pts")}
                </span>
              </p>
              <p className="muted">
                {t("desktop.table.gf")} {standing.scoreFor} · {t("desktop.table.ga")}{" "}
                {standing.scoreAgainst} ·{" "}
                {t("desktop.home.strategy", {
                  id: t(`desktop.tactics.presets.${focusedClub.strategyId}`),
                })}
              </p>
            </div>
          ) : null}
        </Widget>

        <Widget
          id="home.latest-results"
          title={t("desktop.home.latestResults")}
          state={latestFixtures.length === 0 ? "empty" : "normal"}
          emptyMessage={t("desktop.home.noMatchesYet")}
        >
          <FixtureGrid
            fixtures={latestFixtures}
            clubs={season.clubs}
            groupBy="round"
            showScores
            onOpenClub={onOpenClub}
          />
        </Widget>

        <Widget id="home.pulse" title={t("desktop.home.pulse")}>
          <ul className="home-pulse">
            <li>{t("desktop.home.marketLog", { count: season.marketEvents.length })}</li>
            <li>
              <button type="button" className="linkish" onClick={onOpenInbox}>
                {t("desktop.home.inboxItems", { count: inboxCount })}
              </button>
            </li>
          </ul>
        </Widget>
      </WidgetGrid>
    </div>
  );
}
