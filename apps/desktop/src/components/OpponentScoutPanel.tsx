// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo, type CSSProperties } from "react";
import { estimateOpponentTactics } from "../scout/opponentTacticsEstimate";
import type { ClubView, FixtureView } from "../worker/messages";
import { TacticsBoard } from "./TacticsBoard";

interface OpponentScoutPanelProps {
  opponent: ClubView;
  fixture: FixtureView;
}

/** Opponent scout using the same tactics board layout (read-only, foggy axes). */
export function OpponentScoutPanel({ opponent, fixture }: OpponentScoutPanelProps) {
  const estimate = useMemo(
    () => estimateOpponentTactics(opponent.tacticsAxes, `${fixture.id}|${opponent.id}`),
    [fixture.id, opponent.id, opponent.tacticsAxes],
  );

  const scoutAxes = useMemo(
    () => ({
      mentality: estimate.axes.mentality.estimate,
      pressing: estimate.axes.pressing.estimate,
      defensiveLine: estimate.axes.defensiveLine.estimate,
      width: estimate.axes.width.estimate,
      verticalSpread: estimate.axes.verticalSpread.estimate,
    }),
    [estimate.axes],
  );

  const themeStyle = {
    "--club-primary": opponent.graphics.primary,
    "--club-secondary": opponent.graphics.secondary,
    "--club-accent": opponent.graphics.accent,
  } as CSSProperties;

  return (
    <div className="match-prep-board opponent-scout" style={themeStyle}>
      <TacticsBoard
        lineup={opponent.preferredLineup}
        squad={opponent.squad}
        benchIds={opponent.preferredBench}
        strategyId={estimate.approachId}
        tacticsAxes={scoutAxes}
        axisRanges={{
          mentality: estimate.axes.mentality,
          pressing: estimate.axes.pressing,
          defensiveLine: estimate.axes.defensiveLine,
          width: estimate.axes.width,
          verticalSpread: estimate.axes.verticalSpread,
        }}
        editable={false}
        busy={false}
        onSetTactics={() => undefined}
        onSetMatchdaySquad={() => undefined}
        onOpenRole={() => undefined}
      />
    </div>
  );
}
