// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  FOOTBALL_FORMATION_IDS,
  FOOTBALL_STRATEGY_PRESETS,
  PITCH_LENGTH,
  PITCH_WIDTH,
  getFootballFormation,
  inferFormationId,
  remapLineupToFormation,
  shapeFormationSlotsForTactics,
  tacticsFromStrategyId,
  type FootballFormationId,
  type FootballPosition,
} from "@stadion-engine/football";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import type { ClubTacticsAxesView, LineupSlotView, SquadPlayerView } from "../worker/messages";
import { PlayerStatChips } from "./PlayerStatChips";
import { Select } from "./Select";
import type { SquadRole, SquadRoleEditTarget } from "./SquadRoleDialog";

interface TacticsBoardProps {
  lineup: LineupSlotView[];
  squad: SquadPlayerView[];
  benchIds: string[];
  strategyId: string;
  tacticsAxes: ClubTacticsAxesView;
  editable: boolean;
  busy: boolean;
  onSetTactics: (strategyId: string, tactics: ClubTacticsAxesView) => void;
  onSetLineup: (slots: LineupSlotView[]) => void;
  onOpenRole: (target: SquadRoleEditTarget) => void;
}

const TACTIC_SLIDERS: {
  key: keyof ClubTacticsAxesView;
  labelKey: string;
  id: string;
}[] = [
  { key: "mentality", labelKey: "desktop.tactics.mentality", id: "club-tactic-mentality" },
  { key: "pressing", labelKey: "desktop.tactics.pressing", id: "club-tactic-pressing" },
  { key: "defensiveLine", labelKey: "desktop.tactics.defensiveLine", id: "club-tactic-line" },
  { key: "width", labelKey: "desktop.tactics.horizontalSpread", id: "club-amplitude-horizontal" },
  {
    key: "verticalSpread",
    labelKey: "desktop.tactics.verticalSpread",
    id: "club-amplitude-vertical",
  },
];

const PRESET_IDS = Object.keys(FOOTBALL_STRATEGY_PRESETS);

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] ?? name;
}

function sortByAbility(a: SquadPlayerView, b: SquadPlayerView): number {
  return (
    b.currentAbility - a.currentAbility ||
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
  );
}

export function TacticsBoard({
  lineup,
  squad,
  benchIds,
  strategyId,
  tacticsAxes,
  editable,
  busy,
  onSetTactics,
  onSetLineup,
  onOpenRole,
}: TacticsBoardProps) {
  const { t } = useLocale();
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [draft, setDraft] = useState<ClubTacticsAxesView>(tacticsAxes);
  const draftRef = useRef(tacticsAxes);

  useEffect(() => {
    setDraft(tacticsAxes);
    draftRef.current = tacticsAxes;
  }, [tacticsAxes, strategyId]);

  const tactics = draft;

  const formationId = useMemo(
    () => inferFormationId(lineup.map((slot) => ({ position: slot.position as FootballPosition }))),
    [lineup],
  );

  const byId = useMemo(() => new Map(squad.map((player) => [player.athleteId, player])), [squad]);
  const formation = getFootballFormation(formationId);

  const pitchSlots = useMemo(
    () => shapeFormationSlotsForTactics(formation.slots, formation.shape, tactics),
    [formation, tactics],
  );

  const startingIds = useMemo(() => new Set(lineup.map((slot) => slot.athleteId)), [lineup]);
  const benchIdSet = useMemo(() => new Set(benchIds), [benchIds]);

  const benchPlayers = useMemo(
    () =>
      benchIds
        .flatMap((id) => {
          if (startingIds.has(id)) return [];
          const player = byId.get(id);
          return player ? [player] : [];
        })
        .sort(sortByAbility),
    [benchIds, byId, startingIds],
  );

  const reservePlayers = useMemo(
    () =>
      squad
        .filter((player) => !startingIds.has(player.athleteId) && !benchIdSet.has(player.athleteId))
        .sort(sortByAbility),
    [benchIdSet, squad, startingIds],
  );

  function commitTactics(next: ClubTacticsAxesView, nextStrategyId = strategyId) {
    if (!editable || busy) return;
    onSetTactics(nextStrategyId, next);
  }

  function patchAxis(key: keyof ClubTacticsAxesView, value: number) {
    const next = { ...draftRef.current, [key]: value };
    draftRef.current = next;
    setDraft(next);
  }

  function changeFormation(nextId: string) {
    if (!editable || busy) return;
    const remapped = remapLineupToFormation(
      lineup.map((slot) => ({
        athleteId: slot.athleteId,
        position: slot.position as FootballPosition,
      })),
      nextId as FootballFormationId,
    );
    setSelectedSlot(null);
    onSetLineup(remapped.map((slot) => ({ athleteId: slot.athleteId, position: slot.position })));
  }

  function onSlotClick(index: number) {
    if (!editable || busy) return;
    if (selectedSlot === null) {
      setSelectedSlot(index);
      return;
    }
    if (selectedSlot === index) {
      setSelectedSlot(null);
      return;
    }
    const next = lineup.map((slot) => ({ ...slot }));
    const a = next[selectedSlot];
    const b = next[index];
    if (!a || !b) return;
    next[selectedSlot] = { athleteId: b.athleteId, position: a.position };
    next[index] = { athleteId: a.athleteId, position: b.position };
    setSelectedSlot(null);
    onSetLineup(next);
  }

  function openRolePopover(
    event: MouseEvent<HTMLButtonElement>,
    player: SquadPlayerView,
    role: SquadRole,
  ) {
    if (!editable || busy) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setSelectedSlot(null);
    onOpenRole({
      athleteId: player.athleteId,
      name: player.name,
      role,
      anchor: {
        top: rect.top,
        left: rect.left,
        bottom: rect.bottom,
        right: rect.right,
      },
    });
  }

  const selectedPlayer =
    selectedSlot !== null ? byId.get(lineup[selectedSlot]?.athleteId ?? "") : undefined;

  function renderPool(titleKey: string, players: SquadPlayerView[], role: SquadRole) {
    return (
      <div className="tactics-pool">
        <h3 className="tactics-assign-title">
          {t(titleKey)}
          <span className="tactics-pool-count">{players.length}</span>
        </h3>
        {players.length === 0 ? (
          <p className="muted tactics-pool-empty">{t("desktop.club.roleNoCandidates")}</p>
        ) : (
          <ul className="tactics-assign-list">
            {players.map((player) => (
              <li key={player.athleteId}>
                <button
                  type="button"
                  className={`tactics-assign-row${editable && !busy ? "" : " is-static"}`}
                  disabled={!editable || busy}
                  title={
                    editable ? t("desktop.club.roleDialogTitle", { name: player.name }) : undefined
                  }
                  onClick={(event) => openRolePopover(event, player, role)}
                >
                  <span className="pos">{player.position.toUpperCase()}</span>
                  <span>{player.name}</span>
                  <PlayerStatChips
                    compact
                    age={player.age}
                    currentAbility={player.currentAbility}
                    potentialAbility={player.potentialAbility}
                    form={player.form}
                    fatigue={player.fatigue}
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="tactics-board">
      <p className="status">
        {editable ? t("desktop.club.tacticsEditable") : t("desktop.club.tacticsReadonly")}
      </p>

      <div className="tactics-board-layout">
        <div className="tactics-board-side">
          {renderPool("desktop.club.bench", benchPlayers, "bench")}
          {renderPool("desktop.club.reserves", reservePlayers, "reserve")}
        </div>

        <div className="tactics-board-controls-col">
          <div className="tactics-board-controls">
            <div className="field">
              <label htmlFor="club-formation">{t("desktop.club.formation")}</label>
              <Select
                id="club-formation"
                value={formationId}
                disabled={busy || !editable}
                options={FOOTBALL_FORMATION_IDS.map((id) => ({ value: id, label: id }))}
                onChange={changeFormation}
              />
            </div>
            <div className="field">
              <label htmlFor="club-tactic-preset">{t("desktop.club.preset")}</label>
              <Select
                id="club-tactic-preset"
                value={strategyId}
                disabled={busy || !editable}
                options={PRESET_IDS.map((id) => ({
                  value: id,
                  label: t(`desktop.tactics.presets.${id}`),
                }))}
                onChange={(value) => {
                  if (!editable) return;
                  const preset = { ...tacticsFromStrategyId(value) };
                  setDraft(preset);
                  draftRef.current = preset;
                  commitTactics(preset, value);
                }}
              />
            </div>
          </div>

          <div className="tactics-amplitude-controls">
            {TACTIC_SLIDERS.map(({ key, labelKey, id }) => (
              <div className="field tactics-amplitude-field" key={key}>
                <label htmlFor={id}>
                  <span>{t(labelKey)}</span>
                  <span className="tactics-amplitude-value">{draft[key]}</span>
                </label>
                <input
                  id={id}
                  type="range"
                  min={0}
                  max={100}
                  value={draft[key]}
                  disabled={busy || !editable}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={draft[key]}
                  onChange={(event) => patchAxis(key, Number(event.target.value))}
                  onPointerUp={() => commitTactics(draftRef.current)}
                  onKeyUp={() => commitTactics(draftRef.current)}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="tactics-mini-pitch-wrap">
          <svg
            className="tactics-mini-pitch"
            viewBox={`0 0 ${PITCH_WIDTH} ${PITCH_LENGTH}`}
            role="img"
            aria-label={t("desktop.club.tacticsPitch", { formation: formationId })}
          >
            <rect x="0" y="0" width={PITCH_WIDTH} height={PITCH_LENGTH} className="pitch-grass" />
            <rect
              x="0.5"
              y="0.5"
              width={PITCH_WIDTH - 1}
              height={PITCH_LENGTH - 1}
              className="pitch-lines"
            />
            <line
              x1="0"
              y1={PITCH_LENGTH / 2}
              x2={PITCH_WIDTH}
              y2={PITCH_LENGTH / 2}
              className="pitch-lines"
            />
            <circle cx={PITCH_WIDTH / 2} cy={PITCH_LENGTH / 2} r="9.15" className="pitch-lines" />
            <rect
              x={(PITCH_WIDTH - 40.32) / 2}
              y={PITCH_LENGTH - 16.5}
              width="40.32"
              height="16"
              className="pitch-lines"
            />
            <rect
              x={(PITCH_WIDTH - 40.32) / 2}
              y="0.5"
              width="40.32"
              height="16"
              className="pitch-lines"
            />

            {lineup.map((slot, index) => {
              const role = (formation.shape[index] ?? slot.position) as FootballPosition;
              const point = pitchSlots[index] ?? { x: 40, y: 34 };
              const player = byId.get(slot.athleteId);
              const position = role.toUpperCase();
              const label = player ? lastName(player.name) : position;
              const cx = point.y;
              const cy = PITCH_LENGTH - point.x;
              const selected = selectedSlot === index;
              return (
                <g
                  key={`${slot.athleteId}-${index}`}
                  className={`tactics-slot${selected ? " is-selected" : ""}${editable && !busy ? " is-interactive" : ""}`}
                  onClick={() => onSlotClick(index)}
                  role={editable ? "button" : undefined}
                  tabIndex={editable && !busy ? 0 : undefined}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSlotClick(index);
                    }
                  }}
                  aria-label={`${position} · ${player?.name ?? ""}`}
                >
                  <circle cx={cx} cy={cy} r="4.2" className="tactics-slot-dot" />
                  <text x={cx} y={cy + 0.6} className="tactics-slot-pos" textAnchor="middle">
                    {position}
                  </text>
                  <text x={cx} y={cy + 7.2} className="tactics-slot-name" textAnchor="middle">
                    {label}
                  </text>
                </g>
              );
            })}
          </svg>
          {editable ? (
            <p className="muted tactics-board-hint">
              {selectedSlot === null
                ? t("desktop.club.tacticsPickHint")
                : t("desktop.club.tacticsSwapHint", {
                    name: selectedPlayer?.name ?? "—",
                  })}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
