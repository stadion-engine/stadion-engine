// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { competitionFieldSizes, cupPhaseId, cupPhaseMessageKey } from "../fixtures/cupPhaseLabel";
import { useLocale } from "../i18n/LocaleProvider";
import { clubDivisionById } from "../league/clubDivision";
import { CUP_DRAW_TIE_MS } from "../sim/cupDraw";
import { FixtureGrid } from "../widgets/FixtureGrid";
import type {
  ClubView,
  CompetitionView,
  CupDrawClubView,
  CupDrawDayView,
  CupDrawPotView,
  CupDrawTieView,
  FixtureView,
  SeasonView,
} from "../worker/messages";
import { ClubCrest } from "./ClubCrest";
import { ClubCountryFlag } from "./ClubCountryFlag";
import { CompetitionMark } from "./CompetitionMark";

export interface CupDrawCeremonyProps {
  season: SeasonView;
  draws: readonly CupDrawDayView[];
  busy: boolean;
  onRunDraw: () => Promise<void>;
  onClose: () => void;
}

function clubCrest(clubs: ClubView[], clubId: string) {
  return clubs.find((club) => club.id === clubId)?.graphics.crest;
}

function potTitle(
  pot: { index: number; divisionName?: string },
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (pot.divisionName) {
    return t("desktop.cupDraw.potNamed", { index: pot.index, name: pot.divisionName });
  }
  return t("desktop.cupDraw.pot", { index: pot.index });
}

function phaseLabel(
  draw: CupDrawDayView,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const teams = draw.entrantCount && draw.entrantCount >= 2 ? draw.entrantCount : 2;
  const phase = cupPhaseId(teams);
  if (phase === "roundOf") {
    return t("desktop.fixtureGrid.cupPhase.roundOf", { teams });
  }
  return t(cupPhaseMessageKey(phase));
}

function tieFixtureId(draw: CupDrawDayView, tie: CupDrawTieView): string {
  return `${draw.competitionId}-r${draw.round}-${tie.homeId}-${tie.awayId}`;
}

function oppositePotPairings(
  pots: readonly CupDrawPotView[] | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): string | null {
  const rows = [...(pots ?? [])]
    .map((pot) => ({ index: pot.index, left: pot.clubs.length }))
    .sort((left, right) => left.index - right.index);
  if (rows.length < 2) return null;
  const pairings: string[] = [];
  let low = 0;
  let high = rows.length - 1;
  while (low < high) {
    const strong = rows[low];
    const weak = rows[high];
    if (!strong || !weak) break;
    pairings.push(t("desktop.cupDraw.potPair", { high: weak.index, low: strong.index }));
    const paired = Math.min(strong.left, weak.left);
    strong.left -= paired;
    weak.left -= paired;
    if (strong.left === 0) low += 1;
    if (weak.left === 0) high -= 1;
  }
  const middle = rows[low];
  if (low === high && middle !== undefined && middle.left >= 2) {
    pairings.push(t("desktop.cupDraw.potPairSame", { index: middle.index }));
  }
  return pairings.join("; ");
}

function tieToFixture(draw: CupDrawDayView, tie: CupDrawTieView): FixtureView {
  return {
    id: tieFixtureId(draw, tie),
    competitionId: draw.competitionId,
    competitionName: draw.competitionName,
    round: draw.round,
    homeId: tie.homeId,
    awayId: tie.awayId,
    homeName: tie.homeName,
    awayName: tie.awayName,
    homeScore: null,
    awayScore: null,
    leg: (draw.legs ?? 1) >= 2 ? 1 : null,
  };
}

/** Full-screen cup draw: pots, rules, automatic pairings, or reveal everything. */
export function CupDrawCeremony({ season, draws, busy, onRunDraw, onClose }: CupDrawCeremonyProps) {
  const { t } = useLocale();
  const titleId = useId();
  const [drawIndex, setDrawIndex] = useState(0);
  const [revealedCount, setRevealedCount] = useState(0);
  const [phase, setPhase] = useState<"ready" | "drawing" | "done">("ready");
  const [error, setError] = useState<string | null>(null);
  const skipRef = useRef(false);
  const startedRef = useRef(false);
  const pairingsRef = useRef<HTMLDivElement | null>(null);
  const active = draws[Math.min(drawIndex, Math.max(draws.length - 1, 0))];
  const competition = season.competitions.find((item) => item.id === active?.competitionId);
  const drawnIds = useMemo(() => {
    const ids = new Set<string>();
    for (const tie of active?.ties.slice(0, revealedCount) ?? []) {
      ids.add(tie.homeId);
      ids.add(tie.awayId);
    }
    return ids;
  }, [active?.ties, revealedCount]);
  const visibleFixtures = useMemo(
    () =>
      active ? active.ties.slice(0, revealedCount).map((tie) => tieToFixture(active, tie)) : [],
    [active, revealedCount],
  );
  const competitionKindById = useMemo(() => {
    const map: Record<string, CompetitionView["kind"]> = {};
    for (const item of season.competitions) {
      map[item.id] = item.kind;
    }
    return map;
  }, [season.competitions]);
  const competitionById = useMemo(
    () => Object.fromEntries(season.competitions.map((item) => [item.id, item])),
    [season.competitions],
  );
  const divisionByClubId = useMemo(() => clubDivisionById(season), [season]);
  const fieldSizeByCompetitionId = useMemo(
    () => competitionFieldSizes(season.competitions),
    [season.competitions],
  );

  useEffect(() => {
    const root = pairingsRef.current;
    if (!root || revealedCount === 0) return;
    const rows = root.querySelectorAll(".fixture-grid-row");
    rows[rows.length - 1]?.scrollIntoView({ block: "nearest" });
  }, [drawIndex, revealedCount]);

  useEffect(() => {
    if (draws.length === 0) return;
    if (draws.every((draw) => draw.done) && !startedRef.current) {
      skipRef.current = true;
      setPhase("drawing");
    }
  }, [draws]);

  async function beginDraw(skipAll: boolean) {
    if (startedRef.current || busy) return;
    startedRef.current = true;
    skipRef.current = skipAll;
    setPhase("drawing");
    // The pairings were prepared in advance. If an older save has none yet, draw them now.
    if (draws.some((draw) => !draw.done && draw.ties.length === 0)) {
      try {
        await onRunDraw();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setPhase("done");
      }
    }
  }

  useEffect(() => {
    if (phase !== "drawing" || !active) return;
    if (!active.done && active.ties.length === 0) return;
    if (skipRef.current) {
      setRevealedCount(active.ties.length);
      if (drawIndex + 1 < draws.length) {
        setDrawIndex((current) => current + 1);
        setRevealedCount(0);
        return;
      }
      setPhase("done");
      return;
    }
    if (revealedCount >= active.ties.length) {
      if (drawIndex + 1 < draws.length) {
        const timer = window.setTimeout(() => {
          setDrawIndex((current) => current + 1);
          setRevealedCount(0);
          setPhase("drawing");
        }, CUP_DRAW_TIE_MS);
        return () => window.clearTimeout(timer);
      }
      setPhase("done");
      return;
    }
    const delay = CUP_DRAW_TIE_MS;
    const timer = window.setTimeout(() => {
      setRevealedCount((current) => current + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [active, drawIndex, draws.length, phase, revealedCount]);

  function drawAll() {
    if (phase === "ready") {
      void beginDraw(true);
      return;
    }
    skipRef.current = true;
    if (!active?.done && (active?.ties.length ?? 0) === 0) return;
    setRevealedCount(active?.ties.length ?? 0);
    if (drawIndex + 1 >= draws.length) setPhase("done");
  }

  if (!active) return null;

  const visibleTies = active.ties.slice(0, revealedCount);
  const currentTie = visibleTies[visibleTies.length - 1];
  const canClose = phase === "done" && !busy;

  return createPortal(
    <div className="cup-draw-ceremony-backdrop" role="presentation">
      <div className="cup-draw-ceremony" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="cup-draw-ceremony-head">
          {competition ? (
            <CompetitionMark competition={competition} size="md" layout="row" />
          ) : null}
          <div>
            <p className="cup-draw-ceremony-kicker">{t("desktop.cupDraw.kicker")}</p>
            <h2 id={titleId} className="cup-draw-ceremony-title">
              {active.competitionName}
            </h2>
            <p className="muted">
              {phaseLabel(active, t)}
              {draws.length > 1
                ? ` · ${t("desktop.cupDraw.drawCount", { current: drawIndex + 1, total: draws.length })}`
                : ""}
            </p>
          </div>
        </header>

        <div className="cup-draw-ceremony-body">
          <section className="cup-draw-ceremony-card">
            <h3>{t("desktop.cupDraw.rules")}</h3>
            <DrawRules draw={active} competition={competition} />
          </section>

          <section className="cup-draw-ceremony-card cup-draw-ceremony-pots">
            <h3>{t("desktop.cupDraw.pots")}</h3>
            <div className="cup-draw-pot-grid">
              {(active.pots ?? []).map((pot) => (
                <article key={pot.index} className="cup-draw-pot">
                  <h4>{potTitle(pot, t)}</h4>
                  <ul>
                    {pot.clubs.map((club) => (
                      <PotClub
                        key={club.id}
                        club={club}
                        clubs={season.clubs}
                        drawn={drawnIds.has(club.id)}
                        showCountry={Boolean(
                          competition?.pyramidId?.trim().toLowerCase().startsWith("continental:"),
                        )}
                      />
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        </div>

        <section className="cup-draw-ceremony-pairings">
          <div className="cup-draw-ceremony-pairings-head">
            <h3>{t("desktop.cupDraw.pairings")}</h3>
            {currentTie ? (
              <p className="cup-draw-current">
                {t("desktop.cupDraw.nowDrawing", {
                  home: currentTie.homeName,
                  away: currentTie.awayName,
                })}
              </p>
            ) : null}
            {active.ties.length > 0 ? (
              <p className="muted">
                {t("desktop.cupDraw.progress", {
                  done: Math.min(revealedCount, active.ties.length),
                  total: active.ties.length,
                })}
              </p>
            ) : null}
          </div>
          <div className="cup-draw-ceremony-pairings-list" ref={pairingsRef}>
            {phase === "ready" && revealedCount === 0 ? (
              <p className="muted">{t("desktop.cupDraw.waiting")}</p>
            ) : (
              <FixtureGrid
                fixtures={visibleFixtures}
                clubs={season.clubs}
                selectedId={currentTie && active ? tieFixtureId(active, currentTie) : null}
                groupBy="round"
                showScores
                showDates={false}
                showCompetitionLabel
                competitionKindById={competitionKindById}
                competitionById={competitionById}
                competitionMarkLayout="row"
                fieldSizeByCompetitionId={fieldSizeByCompetitionId}
                divisionByClubId={divisionByClubId}
                emptyMessage={t("desktop.cupDraw.waiting")}
              />
            )}
            {phase === "done" && active.bye ? (
              <p className="muted">{t("desktop.cupDraw.bye", { name: active.bye.name })}</p>
            ) : null}
          </div>
        </section>

        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}

        <footer className="cup-draw-ceremony-foot">
          {phase === "ready" ? (
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => void beginDraw(false)}
            >
              {t("desktop.cupDraw.start")}
            </button>
          ) : null}
          <button
            className="btn btn-secondary"
            type="button"
            disabled={phase === "done" || busy}
            onClick={drawAll}
          >
            {t("desktop.cupDraw.drawAll")}
          </button>
          <button className="btn" type="button" disabled={!canClose} onClick={onClose}>
            {t("desktop.cupDraw.close")}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function DrawRules({ draw, competition }: { draw: CupDrawDayView; competition?: CompetitionView }) {
  const { t } = useLocale();
  const rules = draw.rules ?? competition?.rules?.cupDraw;
  if (!rules) return <p className="muted">{t("desktop.league.rulesMissing")}</p>;
  const field = draw.entrantCount ?? 0;
  const oppositePairings = oppositePotPairings(draw.pots, t);
  return (
    <ul className="cup-draw-rule-list">
      <li>{t("desktop.cupDraw.ruleClubs", { count: field })}</li>
      <li>
        {(draw.legs ?? 1) >= 2
          ? t("desktop.league.rulesLegsHomeAway")
          : t("desktop.league.rulesLegsSingle")}
      </li>
      {rules.shuffle ? <li>{t("desktop.league.rulesShuffle")}</li> : null}
      {rules.avoidSameRegionUntilTeams > 0 && field >= rules.avoidSameRegionUntilTeams ? (
        <li>{t("desktop.league.rulesAvoidRegion", { count: rules.avoidSameRegionUntilTeams })}</li>
      ) : null}
      {rules.avoidSameDivisionUntilTeams > 0 && field >= rules.avoidSameDivisionUntilTeams ? (
        <li>
          {t("desktop.league.rulesAvoidDivision", { count: rules.avoidSameDivisionUntilTeams })}
        </li>
      ) : null}
      {rules.oppositeDivisions ? (
        <li>
          {oppositePairings
            ? t("desktop.cupDraw.ruleOppositePots", { pairings: oppositePairings })
            : t("desktop.league.rulesOppositeDivisions")}
        </li>
      ) : null}
      {field >= 32 ? <li>{t("desktop.cupDraw.ruleLowerHosts")}</li> : null}
      {rules.penaltiesOnDraw ? <li>{t("desktop.league.rulesPenalties")}</li> : null}
    </ul>
  );
}

function PotClub({
  club,
  clubs,
  drawn,
  showCountry,
}: {
  club: CupDrawClubView;
  clubs: ClubView[];
  drawn: boolean;
  showCountry: boolean;
}) {
  const crest = clubCrest(clubs, club.id);
  const nationId = clubs.find((item) => item.id === club.id)?.nationId;
  return (
    <li className={drawn ? "is-drawn" : undefined}>
      {crest ? <ClubCrest crest={crest} name={club.name} size="sm" /> : null}
      <span>{club.name}</span>
      {showCountry ? <ClubCountryFlag code={nationId} /> : null}
    </li>
  );
}
