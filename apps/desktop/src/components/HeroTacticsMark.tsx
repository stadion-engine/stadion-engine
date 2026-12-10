// SPDX-License-Identifier: AGPL-3.0-or-later
import { useMemo } from "react";
import { PITCH_LENGTH, PITCH_WIDTH } from "@stadion-engine/football";
import type { LineupSlotView } from "../worker/messages";
import type { FootballTactics } from "@stadion-engine/football";

const EDGE = 5;
const CLIP_H = 5;
const VIEW_W = PITCH_WIDTH + EDGE * 2;
const VIEW_H = PITCH_LENGTH + EDGE * 2 + CLIP_H;

/** Loose magnet scatter — not the real XI, just a clipboard look. */
const MAGNETS: Array<{ x: number; y: number; color: "red" | "blue"; r: number }> = [
  { x: 18, y: 22, color: "red", r: 2.9 },
  { x: 52, y: 16, color: "blue", r: 2.6 },
  { x: 34, y: 38, color: "blue", r: 3.0 },
  { x: 12, y: 58, color: "red", r: 2.5 },
  { x: 48, y: 54, color: "red", r: 2.8 },
  { x: 26, y: 72, color: "blue", r: 2.7 },
  { x: 56, y: 78, color: "red", r: 2.4 },
];

interface HeroTacticsMarkProps {
  lineup: LineupSlotView[];
  tactics: FootballTactics;
  label: string;
  className?: string;
}

/** Compact clipboard-style mark for the Match Centre hero (decorative magnets). */
export function HeroTacticsMark({ label, className }: HeroTacticsMarkProps) {
  const classes = ["match-hero-tactics-mark", className].filter(Boolean).join(" ");
  const boardY = -EDGE + CLIP_H;

  const magnets = useMemo(() => MAGNETS, []);

  return (
    <span className={classes} role="img" aria-label={label}>
      <svg
        className="match-hero-tactics-pitch"
        viewBox={`${-EDGE} ${-EDGE} ${VIEW_W} ${VIEW_H}`}
        aria-hidden="true"
      >
        <rect
          x={-EDGE}
          y={boardY}
          width={VIEW_W}
          height={PITCH_LENGTH + EDGE * 2}
          rx="7.5"
          ry="7.5"
          className="match-hero-tactics-board"
        />
        <rect
          x={VIEW_W * 0.28 - EDGE}
          y={-EDGE}
          width={VIEW_W * 0.44}
          height={CLIP_H + 1.2}
          rx="1.6"
          className="match-hero-tactics-clip"
        />
        <rect
          x={VIEW_W * 0.42 - EDGE}
          y={-EDGE + 1.1}
          width={VIEW_W * 0.16}
          height={2.2}
          rx="1"
          className="match-hero-tactics-clip-metal"
        />

        <rect
          x={-EDGE + 1.4}
          y={boardY + 1.4}
          width={VIEW_W - 2.8}
          height={PITCH_LENGTH + EDGE * 2 - 2.8}
          rx="6"
          ry="6"
          className="match-hero-tactics-sheet"
        />

        <g transform={`translate(0 ${CLIP_H})`}>
          <rect
            x="0"
            y="0"
            width={PITCH_WIDTH}
            height={PITCH_LENGTH}
            className="match-hero-tactics-lines"
          />
          <line
            x1="0"
            y1={PITCH_LENGTH / 2}
            x2={PITCH_WIDTH}
            y2={PITCH_LENGTH / 2}
            className="match-hero-tactics-lines"
          />
          <circle
            cx={PITCH_WIDTH / 2}
            cy={PITCH_LENGTH / 2}
            r="6.5"
            className="match-hero-tactics-lines"
          />
          <rect
            x={(PITCH_WIDTH - 28) / 2}
            y="0"
            width="28"
            height="10"
            className="match-hero-tactics-lines"
          />
          <rect
            x={(PITCH_WIDTH - 28) / 2}
            y={PITCH_LENGTH - 10}
            width="28"
            height="10"
            className="match-hero-tactics-lines"
          />
          {magnets.map((magnet, index) => (
            <circle
              key={`magnet-${index}`}
              cx={magnet.x}
              cy={magnet.y}
              r={magnet.r}
              className={`match-hero-tactics-magnet match-hero-tactics-magnet--${magnet.color}`}
            />
          ))}
        </g>
      </svg>
    </span>
  );
}
