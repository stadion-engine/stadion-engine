// SPDX-License-Identifier: AGPL-3.0-or-later
import { FOOTBALL_BENCH_SIZE } from "@stadion-engine/football";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "../i18n/LocaleProvider";
import { formatFixtureDate } from "../state/types";
import { competitionFieldSizes } from "../fixtures/cupPhaseLabel";
import { formatFixtureFirstLeg, formatFixturePens } from "../fixtures/formatScore";
import { clubDivisionById } from "../league/clubDivision";
import { FixtureGrid } from "../widgets/FixtureGrid";
import type {
  ClubView,
  FixtureView,
  LineupSlotView,
  SeasonView,
  SquadPlayerView,
} from "../worker/messages";
import { ClubCrest } from "./ClubCrest";
import { CompetitionMark } from "./CompetitionMark";
import { FixtureDateStack } from "./FixtureDateStack";
import { OpponentScoutPanel } from "./OpponentScoutPanel";
import { SquadRoleDialog, type SquadRole, type SquadRoleEditTarget } from "./SquadRoleDialog";
import { TacticsBoard } from "./TacticsBoard";

export type MatchDayFlowPhase = "prep" | "playing" | "result";
type PrepTabId = "us" | "opponent";

const PREP_TABS: { id: PrepTabId; key: string }[] = [
  { id: "us", key: "desktop.match.prepViewUs" },
  { id: "opponent", key: "desktop.match.prepViewOpponent" },
];

export interface MatchDayFlowState {
  phase: MatchDayFlowPhase;
  fixtureId: string;
  matchDate: string;
}

type SquadRow = SquadPlayerView & { role: SquadRole; slotPosition?: string };

interface MatchDayModalProps {
  flow: MatchDayFlowState;
  season: SeasonView;
  /** Results from the day that was just simulated, after the calendar moved on. */
  playedFixtures?: FixtureView[] | null;
  /** Today's fixtures, used when the shell is browsing another date. */
  todayFixtures?: FixtureView[] | null;
  busy: boolean;
  strategyByClubId: Record<string, string>;
  onCancel: () => void;
  onConfirm: () => void;
  onClose: () => void;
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
  onSetMatchdaySquad: (clubId: string, slots: LineupSlotView[], benchAthleteIds: string[]) => void;
}

function clubById(season: SeasonView, id: string): ClubView | null {
  return season.clubs.find((club) => club.id === id) ?? null;
}

function buildSquadRows(club: ClubView): SquadRow[] {
  const byId = new Map(club.squad.map((player) => [player.athleteId, player]));
  const startingIds = new Set(
    club.preferredLineup.map((slot) => slot.athleteId).filter((id) => Boolean(id)),
  );
  const benchIds = new Set(club.preferredBench);
  const starters: SquadRow[] = club.preferredLineup.flatMap((slot) => {
    const player = byId.get(slot.athleteId);
    if (!player) return [];
    return [{ ...player, role: "starter" as const, slotPosition: slot.position }];
  });
  const bench: SquadRow[] = club.preferredBench.flatMap((athleteId) => {
    if (startingIds.has(athleteId)) return [];
    const player = byId.get(athleteId);
    if (!player) return [];
    return [{ ...player, role: "bench" as const }];
  });
  const reserves: SquadRow[] = club.squad
    .filter((player) => !startingIds.has(player.athleteId) && !benchIds.has(player.athleteId))
    .sort(
      (a, b) =>
        b.currentAbility - a.currentAbility ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    )
    .map((player) => ({ ...player, role: "reserve" as const }));
  return [...starters, ...bench, ...reserves];
}

/** Find today's featured fixture for the match-day modal. */
export function resolveMatchDayFixture(
  season: SeasonView,
  fixtures: readonly FixtureView[] = season.fixtures,
): FixtureView | null {
  const day = season.currentDate;
  const managed = season.managedClubId;
  const todays = fixtures.filter(
    (fixture) => fixture.scheduledOn === day && fixture.homeScore === null,
  );
  if (todays.length === 0 || !managed) return null;
  return todays.find((fixture) => fixture.homeId === managed || fixture.awayId === managed) ?? null;
}

export function MatchDayModal({
  flow,
  season,
  playedFixtures = null,
  todayFixtures = null,
  busy,
  strategyByClubId,
  onCancel,
  onConfirm,
  onClose,
  onSetTactics,
  onSetMatchdaySquad,
}: MatchDayModalProps) {
  const { t, locale } = useLocale();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const [roleEdit, setRoleEdit] = useState<SquadRoleEditTarget | null>(null);
  const [prepTab, setPrepTab] = useState<PrepTabId>("us");
  const competitionKindById = useMemo(
    () =>
      Object.fromEntries(
        season.competitions.map((competition) => [competition.id, competition.kind]),
      ),
    [season.competitions],
  );
  const divisionByClubId = useMemo(() => clubDivisionById(season), [season]);

  const resultFixtures =
    playedFixtures && playedFixtures.length > 0 ? playedFixtures : season.fixtures;
  const prepFixtures = todayFixtures && todayFixtures.length > 0 ? todayFixtures : season.fixtures;
  const featured =
    resultFixtures.find((fixture) => fixture.id === flow.fixtureId) ??
    prepFixtures.find((fixture) => fixture.id === flow.fixtureId) ??
    season.fixtures.find((fixture) => fixture.id === flow.fixtureId) ??
    (flow.phase === "prep" ? resolveMatchDayFixture(season, prepFixtures) : null);
  const featuredCompetition = featured
    ? season.competitions.find(
        (competition) =>
          competition.id === featured.competitionId ||
          featured.competitionId.startsWith(`${competition.id}__`),
      )
    : undefined;
  const competitionById = useMemo(
    () =>
      Object.fromEntries(season.competitions.map((competition) => [competition.id, competition])),
    [season.competitions],
  );

  const homeClub = featured ? clubById(season, featured.homeId) : null;
  const awayClub = featured ? clubById(season, featured.awayId) : null;
  const managedClubId = season.managedClubId ?? null;
  const managedClub = managedClubId ? clubById(season, managedClubId) : null;
  const managedIsHome = Boolean(featured && managedClubId && featured.homeId === managedClubId);
  const opponentClub =
    featured && managedClubId ? (featured.homeId === managedClubId ? awayClub : homeClub) : null;
  const themeClub = managedClub ?? homeClub;

  useEffect(() => {
    if (flow.phase === "prep") setPrepTab("us");
  }, [flow.phase, flow.fixtureId]);

  const dayFixtures = useMemo(
    () =>
      resultFixtures.filter(
        (fixture) =>
          fixture.scheduledOn === flow.matchDate &&
          (flow.phase === "result" ? fixture.homeScore !== null : true),
      ),
    [resultFixtures, flow.matchDate, flow.phase],
  );

  const otherResults = useMemo(
    () =>
      dayFixtures.filter((fixture) => fixture.id !== flow.fixtureId && fixture.homeScore !== null),
    [dayFixtures, flow.fixtureId],
  );

  const prepDayFixtures = useMemo(
    () => prepFixtures.filter((fixture) => fixture.scheduledOn === flow.matchDate),
    [prepFixtures, flow.matchDate],
  );

  const strategyId = managedClubId
    ? (strategyByClubId[managedClubId] ?? managedClub?.strategyId ?? "balanced")
    : "balanced";

  const squadRows = useMemo(() => (managedClub ? buildSquadRows(managedClub) : []), [managedClub]);
  const starterPlayers = useMemo(
    () => squadRows.filter((row) => row.role === "starter"),
    [squadRows],
  );
  const benchPlayers = useMemo(() => squadRows.filter((row) => row.role === "bench"), [squadRows]);
  const fillXiCandidates = useMemo(
    () => squadRows.filter((row) => row.role !== "starter"),
    [squadRows],
  );

  function applyRoleChange(result: { role: SquadRole; replaceAthleteId?: string }) {
    if (!managedClub || !managedClubId || !roleEdit) return;

    const playerId = roleEdit.athleteId;
    const fromRole = roleEdit.role;
    const toRole = result.role;
    if (fromRole === toRole) {
      setRoleEdit(null);
      return;
    }

    const lineup: LineupSlotView[] = managedClub.preferredLineup.map((slot) => ({ ...slot }));
    let bench = managedClub.preferredBench.filter(
      (id) => !lineup.some((slot) => slot.athleteId === id),
    );

    const removeFromBench = (id: string) => {
      bench = bench.filter((athleteId) => athleteId !== id);
    };

    if (toRole === "starter") {
      const outId = result.replaceAthleteId;
      if (!outId) return;
      const slotIndex = lineup.findIndex((slot) => slot.athleteId === outId);
      if (slotIndex < 0) return;
      const slot = lineup[slotIndex]!;
      lineup[slotIndex] = { ...slot, athleteId: playerId };
      removeFromBench(playerId);
      if (fromRole === "bench") removeFromBench(outId);
      if (fromRole !== "starter") {
        const outStillStarting = lineup.some((entry) => entry.athleteId === outId);
        if (!outStillStarting && !bench.includes(outId)) {
          bench = [...bench, outId].slice(0, FOOTBALL_BENCH_SIZE);
        }
      }
    } else if (toRole === "bench") {
      if (fromRole === "starter") {
        const fillId = result.replaceAthleteId;
        if (!fillId) return;
        const slotIndex = lineup.findIndex((slot) => slot.athleteId === playerId);
        if (slotIndex < 0) return;
        const slot = lineup[slotIndex]!;
        lineup[slotIndex] = { ...slot, athleteId: fillId };
        removeFromBench(fillId);
        if (!bench.includes(playerId)) bench = [...bench, playerId];
      } else {
        removeFromBench(playerId);
        if (!bench.includes(playerId)) bench = [...bench, playerId];
      }
      bench = bench.slice(0, FOOTBALL_BENCH_SIZE);
    } else {
      if (fromRole === "starter") {
        const fillId = result.replaceAthleteId;
        if (!fillId) return;
        const slotIndex = lineup.findIndex((slot) => slot.athleteId === playerId);
        if (slotIndex < 0) return;
        const slot = lineup[slotIndex]!;
        lineup[slotIndex] = { ...slot, athleteId: fillId };
        removeFromBench(fillId);
      } else {
        removeFromBench(playerId);
      }
    }

    const startingIds = new Set(lineup.map((slot) => slot.athleteId));
    bench = bench.filter((id) => !startingIds.has(id)).slice(0, FOOTBALL_BENCH_SIZE);

    setRoleEdit(null);
    onSetMatchdaySquad(managedClubId, lineup, bench);
  }

  useEffect(() => {
    if (flow.phase !== "prep") return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flow.phase, onCancel]);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>("button, [href], [tabindex]")?.focus();
  }, [flow.phase]);

  const themeStyle = themeClub
    ? ({
        "--club-primary": themeClub.graphics.primary,
        "--club-secondary": themeClub.graphics.secondary,
        "--club-accent": themeClub.graphics.accent,
      } as CSSProperties)
    : undefined;

  const title =
    flow.phase === "result"
      ? t("desktop.matchDay.resultTitle")
      : flow.phase === "playing"
        ? t("desktop.matchDay.playing")
        : t("desktop.matchDay.title");

  return createPortal(
    <div className="match-day-backdrop" role="presentation" style={themeStyle}>
      <div
        ref={dialogRef}
        className={`match-day-modal match-day-modal--${flow.phase}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="match-day-header">
          <div className="match-day-header-text">
            <h2 id={titleId} className="match-day-title">
              {title}
            </h2>
            {featured ? (
              <p className="match-day-subtitle muted">
                {featuredCompetition ? (
                  <CompetitionMark competition={featuredCompetition} size="sm" />
                ) : null}
                {featured.competitionName}
                {" · "}
                {formatFixtureDate(flow.matchDate, locale)}
                {managedClubId
                  ? ` · ${managedIsHome ? t("desktop.match.venueHome") : t("desktop.match.venueAway")}`
                  : ""}
              </p>
            ) : null}
          </div>
          {flow.phase === "prep" ? (
            <button
              type="button"
              className="btn btn-compact btn-secondary"
              onClick={onCancel}
              disabled={busy}
            >
              {t("desktop.matchDay.cancel")}
            </button>
          ) : null}
        </header>

        {featured && homeClub && awayClub ? (
          <div className="match-day-fixture-banner">
            <div className="match-day-side">
              <ClubCrest crest={homeClub.graphics.crest} name={homeClub.name} size="md" />
              <span className="match-day-side-name">{homeClub.name}</span>
            </div>
            {flow.phase === "result" &&
            featured.homeScore !== null &&
            featured.awayScore !== null ? (
              <div className="match-day-score-block">
                {formatFixtureFirstLeg(featured) ? (
                  <div className="match-day-agg">{formatFixtureFirstLeg(featured)}</div>
                ) : null}
                <div className="match-day-score" aria-label={t("desktop.matchDay.resultTitle")}>
                  <span>{featured.homeScore}</span>
                  <span className="match-day-score-sep">–</span>
                  <span>{featured.awayScore}</span>
                </div>
                {formatFixturePens(featured) ? (
                  <div className="match-day-pens">{formatFixturePens(featured)}</div>
                ) : null}
              </div>
            ) : (
              <div className="match-day-vs">
                <div className="match-day-vs-meta">
                  <FixtureDateStack iso={flow.matchDate} locale={locale} />
                  {formatFixtureFirstLeg(featured) ? (
                    <div className="match-day-agg">{formatFixtureFirstLeg(featured)}</div>
                  ) : null}
                </div>
                <span className="muted">vs</span>
              </div>
            )}
            <div className="match-day-side match-day-side--away">
              <span className="match-day-side-name">{awayClub.name}</span>
              <ClubCrest crest={awayClub.graphics.crest} name={awayClub.name} size="md" />
            </div>
          </div>
        ) : null}

        <div className="match-day-body">
          {flow.phase === "prep" && managedClub && managedClubId ? (
            <>
              <div
                className="sub-nav match-day-prep-tabs"
                role="tablist"
                aria-label={t("desktop.matchDay.title")}
              >
                {PREP_TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="tab"
                    role="tab"
                    aria-selected={prepTab === item.id}
                    onClick={() => setPrepTab(item.id)}
                  >
                    {t(item.key)}
                  </button>
                ))}
              </div>
              {prepTab === "us" ? (
                <div className="match-day-prep-board">
                  <TacticsBoard
                    lineup={managedClub.preferredLineup}
                    squad={managedClub.squad}
                    benchIds={managedClub.preferredBench}
                    strategyId={strategyId}
                    editable={!busy}
                    busy={busy}
                    onSetTactics={(nextStrategy, tactics) =>
                      onSetTactics(managedClubId, nextStrategy, tactics)
                    }
                    tacticsAxes={managedClub.tacticsAxes}
                    onSetMatchdaySquad={(slots, nextBench) =>
                      onSetMatchdaySquad(managedClubId, slots, nextBench)
                    }
                    onOpenRole={setRoleEdit}
                  />
                </div>
              ) : opponentClub && featured ? (
                <div className="match-day-prep-board">
                  <OpponentScoutPanel opponent={opponentClub} fixture={featured} />
                </div>
              ) : (
                <p className="empty muted">{t("desktop.match.scoutUnavailable")}</p>
              )}
            </>
          ) : null}

          {flow.phase === "prep" && !managedClubId ? (
            <FixtureGrid
              fixtures={prepDayFixtures}
              clubs={season.clubs}
              groupBy="competition"
              showScores={false}
              competitionKindById={competitionKindById}
              competitionById={competitionById}
              fieldSizeByCompetitionId={competitionFieldSizes(season.competitions)}
              divisionByClubId={divisionByClubId}
            />
          ) : null}

          {flow.phase === "playing" ? (
            <p className="match-day-playing muted">{t("desktop.matchDay.playing")}</p>
          ) : null}

          {flow.phase === "result" ? (
            <section className="match-day-other" aria-label={t("desktop.matchDay.otherResults")}>
              <h3 className="match-day-other-title">{t("desktop.matchDay.otherResults")}</h3>
              {otherResults.length === 0 ? (
                <p className="empty muted">{t("desktop.matchDay.noOtherResults")}</p>
              ) : (
                <FixtureGrid
                  fixtures={otherResults}
                  clubs={season.clubs}
                  groupBy="competition"
                  showScores
                  competitionKindById={competitionKindById}
                  competitionById={competitionById}
                  fieldSizeByCompetitionId={competitionFieldSizes(season.competitions)}
                  divisionByClubId={divisionByClubId}
                />
              )}
            </section>
          ) : null}
        </div>

        <footer className="match-day-footer">
          {flow.phase === "prep" ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onCancel}
                disabled={busy}
              >
                {t("desktop.matchDay.cancel")}
              </button>
              <button type="button" className="btn" onClick={onConfirm} disabled={busy}>
                {t("desktop.matchDay.confirm")}
              </button>
            </>
          ) : null}
          {flow.phase === "playing" ? (
            <button type="button" className="btn" disabled>
              {t("desktop.working")}
            </button>
          ) : null}
          {flow.phase === "result" ? (
            <button type="button" className="btn" onClick={onClose}>
              {t("desktop.matchDay.close")}
            </button>
          ) : null}
        </footer>

        <SquadRoleDialog
          open={Boolean(roleEdit)}
          player={roleEdit}
          starters={starterPlayers}
          bench={benchPlayers}
          fillXiCandidates={fillXiCandidates}
          onClose={() => setRoleEdit(null)}
          onApply={applyRoleChange}
        />
      </div>
    </div>,
    document.body,
  );
}
