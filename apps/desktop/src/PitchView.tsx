// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import {
  createBalancedLineup,
  createFootballLevel3Engine,
  PITCH_LENGTH,
  PITCH_WIDTH,
  tacticsFromStrategyId,
  type FootballLineupPlayer,
  type FootballPosition,
  type FootballTickMatchResult,
} from "@stadion-engine/football";
import { athleteId, createRng, participantId } from "@stadion-engine/kernel";
import type { LineupPlayerView } from "./worker/messages";

interface PitchViewProps {
  homeStrategy: string;
  awayStrategy: string;
  seed: number;
  homeName?: string;
  awayName?: string;
  homeId?: string;
  awayId?: string;
  homeLineup?: LineupPlayerView[];
  awayLineup?: LineupPlayerView[];
  onOpenClub?: (clubId: string) => void;
}

function toEngineLineup(
  view: LineupPlayerView[] | undefined,
  side: "home" | "away",
): FootballLineupPlayer[] {
  if (!view || view.length === 0) {
    return createBalancedLineup(side);
  }
  return view.map((player) => ({
    athleteId: athleteId(player.athleteId),
    position: player.position as FootballPosition,
    attributes: {
      finishing: player.attributes.finishing ?? 10,
      shooting: player.attributes.shooting ?? 10,
      passing: player.attributes.passing ?? 10,
      tackling: player.attributes.tackling ?? 10,
      positioning: player.attributes.positioning ?? 10,
      pace: player.attributes.pace ?? 10,
      stamina: player.attributes.stamina ?? 10,
    },
    form: player.form,
  }));
}

export function PitchView({
  homeId,
  awayId,
  onOpenClub,
  homeStrategy,
  awayStrategy,
  seed,
  homeName = "Home",
  awayName = "Away",
  homeLineup,
  awayLineup,
}: PitchViewProps) {
  const [minute, setMinute] = useState(1);
  const [playing, setPlaying] = useState(false);

  const match: FootballTickMatchResult = useMemo(() => {
    const engine = createFootballLevel3Engine();
    return engine.simulate(
      {
        participants: [participantId("home"), participantId("away")],
        sheet: {
          home: toEngineLineup(homeLineup, "home"),
          away: toEngineLineup(awayLineup, "away"),
          homeTactics: tacticsFromStrategyId(homeStrategy),
          awayTactics: tacticsFromStrategyId(awayStrategy),
        },
      },
      createRng(seed),
    );
  }, [awayLineup, awayStrategy, homeLineup, homeStrategy, seed]);

  useEffect(() => {
    setMinute(1);
    setPlaying(false);
  }, [match]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setMinute((current) => {
        if (current >= 90) {
          setPlaying(false);
          return 90;
        }
        return current + 1;
      });
    }, 80);
    return () => window.clearInterval(id);
  }, [playing]);

  const frame = match.frames[minute - 1] ?? match.frames[0];
  const homeScore = frame?.homeScore ?? 0;
  const awayScore = frame?.awayScore ?? 0;

  return (
    <div className="pitch-panel">
      <div className="match-scoreboard" title="Level 3 match visualizer">
        {homeId && onOpenClub ? (
          <button
            type="button"
            className="match-side home club-name-cell--link"
            onClick={() => onOpenClub(homeId)}
          >
            {homeName}
          </button>
        ) : (
          <span className="match-side home">{homeName}</span>
        )}
        <span className="match-score">
          {homeScore}–{awayScore}
        </span>
        {awayId && onOpenClub ? (
          <button
            type="button"
            className="match-side away club-name-cell--link"
            onClick={() => onOpenClub(awayId)}
          >
            {awayName}
          </button>
        ) : (
          <span className="match-side away">{awayName}</span>
        )}
        <span className="match-minute">{minute}'</span>
      </div>
      <div className="pitch-toolbar">
        <span className="match-label">Match</span>
        <button
          type="button"
          className="btn btn-compact"
          onClick={() => setPlaying((value) => !value)}
        >
          {playing ? "Pause" : "Play"}
        </button>
        <input
          aria-label="Match minute"
          type="range"
          min={1}
          max={90}
          value={minute}
          onChange={(event) => setMinute(Number(event.target.value))}
        />
      </div>
      <svg
        className="pitch"
        viewBox={`0 0 ${PITCH_LENGTH} ${PITCH_WIDTH}`}
        role="img"
        aria-label="Football pitch visualization"
      >
        <rect x="0" y="0" width={PITCH_LENGTH} height={PITCH_WIDTH} className="pitch-grass" />
        <rect
          x="0.5"
          y="0.5"
          width={PITCH_LENGTH - 1}
          height={PITCH_WIDTH - 1}
          className="pitch-lines"
        />
        <line
          x1={PITCH_LENGTH / 2}
          y1="0"
          x2={PITCH_LENGTH / 2}
          y2={PITCH_WIDTH}
          className="pitch-lines"
        />
        <circle cx={PITCH_LENGTH / 2} cy={PITCH_WIDTH / 2} r="9.15" className="pitch-lines" />
        {(frame?.players ?? match.kickoffPlayers).map((player) => (
          <circle
            key={`${player.side}-${player.athleteId}`}
            cx={player.x}
            cy={player.y}
            r="1.6"
            className={player.side === "home" ? "player-home" : "player-away"}
          >
            <title>{player.position.toUpperCase()}</title>
          </circle>
        ))}
        {frame ? <circle cx={frame.ballX} cy={frame.ballY} r="1.1" className="ball" /> : null}
      </svg>
      <p className="muted pitch-meta">
        Possession: {frame?.possession ?? "—"} · {homeStrategy} vs {awayStrategy}
      </p>
    </div>
  );
}
