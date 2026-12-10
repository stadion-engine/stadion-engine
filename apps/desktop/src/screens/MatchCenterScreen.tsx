// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, useState, type CSSProperties } from "react";
import { FOOTBALL_STRATEGY_PRESETS, tacticsFromStrategyId } from "@stadion-engine/football";
import { ClubColorChips, ClubCrest } from "../components/ClubCrest";
import { LineupEditor } from "../components/LineupEditor";
import { ReputationStars } from "../components/ReputationStars";
import { ScreenHelp } from "../components/ScreenHelp";
import { Select } from "../components/Select";
import { useLocale } from "../i18n/LocaleProvider";
import { PitchView } from "../PitchView";
import { CalendarStrip } from "../widgets/CalendarStrip";
import { FixtureGrid } from "../widgets/FixtureGrid";
import { Widget, WidgetGrid } from "../widgets/Widget";
import type { ClubView, FixtureView, LineupSlotView, SeasonView } from "../worker/messages";

interface MatchCenterScreenProps {
  season: SeasonView;
  nextFixtures: FixtureView[];
  selectedFixtureId: string | null;
  onSelectFixture: (id: string) => void;
  strategyByClubId: Record<string, string>;
  seed: number;
  managedClubId?: string | null;
  focusedClub: ClubView | null;
  busy: boolean;
  onSetTactics: (
    clubId: string,
    strategyId: string,
    tactics: {
      mentality: number;
      pressing: number;
      defensiveLine: number;
      width: number;
      verticalSpread: number;
    },
  ) => void;
  onSetLineup: (clubId: string, slots: LineupSlotView[]) => void;
  strategyId: string;
  onOpenClub: (clubId: string) => void;
}

const PRESET_IDS = Object.keys(FOOTBALL_STRATEGY_PRESETS);

export function MatchCenterScreen({
  season,
  nextFixtures,
  selectedFixtureId,
  onSelectFixture,
  strategyByClubId,
  seed,
  managedClubId,
  focusedClub,
  busy,
  onSetTactics,
  onSetLineup,
  strategyId,
  onOpenClub,
}: MatchCenterScreenProps) {
  const { t } = useLocale();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const day = selectedDate ?? season.currentDate;

  const filtered = useMemo(
    () => season.fixtures.filter((fixture) => fixture.scheduledOn === day),
    [season.fixtures, day],
  );

  const selected =
    filtered.find((fixture) => fixture.id === selectedFixtureId) ??
    filtered[0] ??
    nextFixtures[0] ??
    null;

  let pitchClubs: { home: ClubView; away: ClubView } | null = null;
  if (selected) {
    const home = season.clubs.find((club) => club.id === selected.homeId);
    const away = season.clubs.find((club) => club.id === selected.awayId);
    if (home && away) pitchClubs = { home, away };
  }

  const selectedIsUpcoming = selected !== null && selected.homeScore === null;
  const involvesManaged =
    Boolean(managedClubId) &&
    selectedIsUpcoming &&
    selected &&
    (selected.homeId === managedClubId || selected.awayId === managedClubId);

  const prepClub =
    (managedClubId ? season.clubs.find((club) => club.id === managedClubId) : null) ?? focusedClub;
  const themeClub =
    (managedClubId ? season.clubs.find((club) => club.id === managedClubId) : null) ?? focusedClub;
  const prepStrategyId = managedClubId
    ? (strategyByClubId[managedClubId] ?? prepClub?.strategyId ?? strategyId)
    : strategyId;

  const emptyMessage =
    season.fixtures.length === 0
      ? t("desktop.match.noFixtures")
      : t("desktop.match.noFixturesOnDay", { date: day });
  const dayMeta =
    day === season.currentDate
      ? t("desktop.todayFixtures", { date: day })
      : t("desktop.fixturesOnDate", { date: day });

  const themeStyle = themeClub
    ? ({
        "--club-primary": themeClub.graphics.primary,
        "--club-secondary": themeClub.graphics.secondary,
        "--club-accent": themeClub.graphics.accent,
      } as CSSProperties)
    : undefined;

  const helpTips = [
    t("desktop.match.prepHint"),
    t("desktop.lineupAutoWarning"),
    t("desktop.help.match"),
  ];

  return (
    <div
      className={`screen match-screen${themeClub ? " match-screen--themed" : ""}`}
      style={themeStyle}
    >
      <header className="match-hero">
        <ScreenHelp className="hero-help-btn" title={t("desktop.match.title")} tips={helpTips} />
        <div className="match-hero-top">
          <div className="match-hero-main">
            {themeClub ? (
              <ClubCrest crest={themeClub.graphics.crest} name={themeClub.name} size="lg" />
            ) : null}
            <div className="match-hero-meta">
              <p className="match-hero-eyebrow muted">{t("desktop.nav.match")}</p>
              <h2 className="match-hero-name">{t("desktop.match.title")}</h2>
              {themeClub ? <ReputationStars reputation={themeClub.reputation} /> : null}
              <div className="match-hero-extras">
                {themeClub ? (
                  <ClubColorChips
                    primary={themeClub.graphics.primary}
                    secondary={themeClub.graphics.secondary}
                    accent={themeClub.graphics.accent}
                  />
                ) : null}
                <p className="meta match-hero-status">
                  {dayMeta}
                  {" · "}
                  {t("desktop.match.preview", {
                    round: season.nextRound,
                    total: season.totalRounds,
                  })}
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <WidgetGrid className="match-widget-grid">
        <Widget
          id="match.fixtures"
          title={t("desktop.match.title")}
          state={season.fixtures.length === 0 ? "empty" : "normal"}
          emptyMessage={emptyMessage}
          className="match-fixtures-widget"
        >
          <CalendarStrip
            fixtures={season.fixtures}
            currentDate={season.currentDate}
            selectedDate={day}
            onSelectDate={setSelectedDate}
          />
          {filtered.length === 0 ? (
            <p className="empty">{emptyMessage}</p>
          ) : (
            <div className="results-layout">
              <div className="results-side">
                <FixtureGrid
                  fixtures={filtered}
                  clubs={season.clubs}
                  selectedId={selected?.id ?? null}
                  onSelect={onSelectFixture}
                  groupBy="round"
                  showScores
                  onOpenClub={onOpenClub}
                />
              </div>
              {selected && pitchClubs ? (
                <PitchView
                  homeName={selected.homeName}
                  awayName={selected.awayName}
                  homeId={selected.homeId}
                  awayId={selected.awayId}
                  homeStrategy={strategyByClubId[pitchClubs.home.id] ?? pitchClubs.home.strategyId}
                  awayStrategy={strategyByClubId[pitchClubs.away.id] ?? pitchClubs.away.strategyId}
                  homeLineup={pitchClubs.home.lineup}
                  awayLineup={pitchClubs.away.lineup}
                  seed={seed + selected.round * 97}
                  onOpenClub={onOpenClub}
                />
              ) : null}
            </div>
          )}
        </Widget>

        {involvesManaged && prepClub && managedClubId ? (
          <Widget id="match.prep" title={t("desktop.match.prep")}>
            <div className="field">
              <label htmlFor="match-tactic-preset">{t("desktop.club.preset")}</label>
              <Select
                id="match-tactic-preset"
                value={prepStrategyId}
                disabled={busy}
                options={PRESET_IDS.map((id) => ({
                  value: id,
                  label: t(`desktop.tactics.presets.${id}`),
                }))}
                onChange={(value) => {
                  const preset = tacticsFromStrategyId(value);
                  onSetTactics(managedClubId, value, { ...preset });
                }}
              />
            </div>
            <LineupEditor
              slots={prepClub.preferredLineup}
              squad={prepClub.squad}
              editable
              busy={busy}
              hasCustomLineup={prepClub.hasCustomLineup}
              onSave={(slots) => onSetLineup(managedClubId, slots)}
            />
          </Widget>
        ) : null}
      </WidgetGrid>
    </div>
  );
}
