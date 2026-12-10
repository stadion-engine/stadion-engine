// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CSSProperties } from "react";
import { ClubColorChips, ClubCrest } from "../components/ClubCrest";
import { ClubNameCell } from "../components/ClubNameCell";
import { ReputationStars } from "../components/ReputationStars";
import { ScreenHelp } from "../components/ScreenHelp";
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

  const themeStyle = focusedClub
    ? ({
        "--club-primary": focusedClub.graphics.primary,
        "--club-secondary": focusedClub.graphics.secondary,
        "--club-accent": focusedClub.graphics.accent,
      } as CSSProperties)
    : undefined;

  const helpTips = [t("desktop.help.home"), t("desktop.home.overview")];

  const statusLine = focusedClub
    ? `${t("desktop.home.overview")}${t("desktop.home.focusing", { club: focusedClub.name })}`
    : t("desktop.home.overview");

  return (
    <div
      className={`screen home-screen${focusedClub ? " home-screen--themed" : ""}`}
      style={themeStyle}
    >
      <header className="home-hero">
        <ScreenHelp className="hero-help-btn" title={t("desktop.home.title")} tips={helpTips} />
        <div className="home-hero-top">
          <div className="home-hero-main">
            {focusedClub ? (
              <ClubCrest crest={focusedClub.graphics.crest} name={focusedClub.name} size="lg" />
            ) : null}
            <div className="home-hero-meta">
              <p className="home-hero-eyebrow muted">
                {focusedClub?.name ?? t("desktop.nav.home")}
              </p>
              <h2 className="home-hero-name">{t("desktop.home.title")}</h2>
              {focusedClub ? <ReputationStars reputation={focusedClub.reputation} /> : null}
              <div className="home-hero-extras">
                {focusedClub ? (
                  <ClubColorChips
                    primary={focusedClub.graphics.primary}
                    secondary={focusedClub.graphics.secondary}
                    accent={focusedClub.graphics.accent}
                  />
                ) : null}
                <p className="meta home-hero-status">{statusLine}</p>
              </div>
            </div>
          </div>
        </div>
        <div className="home-hero-bottom">
          {season.phase === "playing" ? (
            <button type="button" className="btn btn-compact btn-secondary" onClick={onOpenMatch}>
              {t("desktop.home.matchCentre")}
            </button>
          ) : (
            <span className="muted">{t("desktop.home.seasonFinished")}</span>
          )}
        </div>
      </header>

      <div className="home-view-body">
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
                <button
                  type="button"
                  className="btn btn-compact btn-secondary"
                  onClick={onOpenMatch}
                >
                  {t("desktop.home.matchCentre")}
                </button>
              ) : null
            }
          >
            <CalendarStrip
              fixtures={season.fixtures}
              currentDate={season.currentDate}
              maxDays={6}
            />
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
    </div>
  );
}
