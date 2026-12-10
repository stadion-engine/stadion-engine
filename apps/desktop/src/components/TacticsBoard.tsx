// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  FOOTBALL_BENCH_SIZE,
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
import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from "react";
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
  onSetMatchdaySquad: (slots: LineupSlotView[], benchIds: string[]) => void;
  onOpenRole: (target: SquadRoleEditTarget) => void;
  /** When set (scout fog), show low–high instead of a single axis value. */
  axisRanges?: Partial<Record<keyof ClubTacticsAxesView, { low: number; high: number }>>;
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
const DND_MIME = "application/x-stadion-tactics-player";

/** Equal grass margin outside touchlines, in pitch metres (same on all sides). */
const PITCH_EDGE_MARGIN = 2.5;
const PITCH_VIEW_WIDTH = PITCH_WIDTH + PITCH_EDGE_MARGIN * 2;
const PITCH_VIEW_LENGTH = PITCH_LENGTH + PITCH_EDGE_MARGIN * 2;

type DragSource =
  | { kind: "slot"; index: number; athleteId: string }
  | { kind: "pool"; role: "bench" | "reserve"; athleteId: string };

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

function readDragSource(event: DragEvent): DragSource | null {
  const raw = event.dataTransfer.getData(DND_MIME) || event.dataTransfer.getData("text/plain");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as DragSource;
    if (parsed.kind === "slot" && typeof parsed.index === "number" && parsed.athleteId) {
      return parsed;
    }
    if (
      parsed.kind === "pool" &&
      (parsed.role === "bench" || parsed.role === "reserve") &&
      parsed.athleteId
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function writeDragSource(event: DragEvent, source: DragSource) {
  const payload = JSON.stringify(source);
  event.dataTransfer.setData(DND_MIME, payload);
  event.dataTransfer.setData("text/plain", payload);
  event.dataTransfer.effectAllowed = "move";
}

/** Floating pitch-style ball used as the HTML5 drag preview. */
function setPlayerDragImage(
  event: DragEvent,
  options: { position: string; label: string },
): HTMLElement {
  const ghost = document.createElement("div");
  ghost.className = "tactics-drag-ghost";
  ghost.setAttribute("aria-hidden", "true");

  const ball = document.createElement("span");
  ball.className = "tactics-drag-ghost-ball";
  ball.textContent = options.position.slice(0, 2).toUpperCase();

  const name = document.createElement("span");
  name.className = "tactics-drag-ghost-name";
  name.textContent = options.label;

  ghost.append(ball, name);
  document.body.appendChild(ghost);
  const rect = ghost.getBoundingClientRect();
  event.dataTransfer.setDragImage(ghost, rect.width / 2, rect.height / 2);
  return ghost;
}

function slotPointToPercent(cx: number, cy: number): { left: string; top: string } {
  return {
    left: `${((cx + PITCH_EDGE_MARGIN) / PITCH_VIEW_WIDTH) * 100}%`,
    top: `${((cy + PITCH_EDGE_MARGIN) / PITCH_VIEW_LENGTH) * 100}%`,
  };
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
  onSetMatchdaySquad,
  onOpenRole,
  axisRanges,
}: TacticsBoardProps) {
  const { t } = useLocale();
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [draft, setDraft] = useState<ClubTacticsAxesView>(tacticsAxes);
  const draftRef = useRef(tacticsAxes);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const suppressClickRef = useRef(false);
  const dragGhostRef = useRef<HTMLElement | null>(null);
  const dragChromeRafRef = useRef<number | null>(null);
  const dragOverSlotRef = useRef<number | null>(null);
  const dragOverPoolTargetRef = useRef<{
    role: "bench" | "reserve";
    athleteId: string | null;
  } | null>(null);
  const poolDragDepthRef = useRef<{ bench: number; reserve: number }>({
    bench: 0,
    reserve: 0,
  });

  function clearDragGhost() {
    dragGhostRef.current?.remove();
    dragGhostRef.current = null;
  }

  /** DOM-only highlight — React setState mid-drag cancels HTML5 DnD. */
  function syncDragHighlight() {
    const board = boardRef.current;
    if (!board) return;
    const pool = dragOverPoolTargetRef.current;
    const slot = dragOverSlotRef.current;

    board
      .querySelectorAll(".is-drop-target")
      .forEach((element) => element.classList.remove("is-drop-target"));

    if (pool) {
      board.dataset.dragOverPool = pool.role;
      if (pool.athleteId) {
        board.dataset.dragOverAthlete = pool.athleteId;
        board
          .querySelector(`[data-athlete-id="${CSS.escape(pool.athleteId)}"]`)
          ?.classList.add("is-drop-target");
      } else {
        delete board.dataset.dragOverAthlete;
      }
    } else {
      delete board.dataset.dragOverPool;
      delete board.dataset.dragOverAthlete;
    }

    if (slot === null) {
      delete board.dataset.dragOverSlot;
    } else {
      board.dataset.dragOverSlot = String(slot);
      board.querySelectorAll(`[data-slot-index="${slot}"]`).forEach((element) => {
        element.classList.add("is-drop-target");
      });
    }
  }

  function setDragOverSlotHighlight(index: number | null) {
    dragOverSlotRef.current = index;
    if (index !== null) dragOverPoolTargetRef.current = null;
    syncDragHighlight();
  }

  function setDragOverPoolHighlight(
    role: "bench" | "reserve" | null,
    athleteId: string | null = null,
  ) {
    dragOverPoolTargetRef.current = role ? { role, athleteId } : null;
    if (role) dragOverSlotRef.current = null;
    syncDragHighlight();
  }

  function endPlayerDrag() {
    if (dragChromeRafRef.current !== null) {
      cancelAnimationFrame(dragChromeRafRef.current);
      dragChromeRafRef.current = null;
    }
    clearDragGhost();
    boardRef.current?.classList.remove("is-dragging-player");
    dragOverSlotRef.current = null;
    dragOverPoolTargetRef.current = null;
    poolDragDepthRef.current = { bench: 0, reserve: 0 };
    syncDragHighlight();
  }

  function beginPlayerDrag(
    event: DragEvent,
    source: DragSource,
    meta: { position: string; label: string },
  ) {
    // Avoid React setState here — re-rendering the drag source cancels HTML5 DnD.
    suppressClickRef.current = true;
    writeDragSource(event, source);
    clearDragGhost();
    dragGhostRef.current = setPlayerDragImage(event, meta);
    poolDragDepthRef.current = { bench: 0, reserve: 0 };
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.classList.add("is-dragging");
    }
    // Defer overlay chrome until the browser has claimed the drag session.
    // Free-drop pads used to reflow the pool in dragstart and cancel HTML5 DnD.
    if (dragChromeRafRef.current !== null) {
      cancelAnimationFrame(dragChromeRafRef.current);
    }
    dragChromeRafRef.current = requestAnimationFrame(() => {
      dragChromeRafRef.current = null;
      boardRef.current?.classList.add("is-dragging-player");
    });
  }

  useEffect(() => {
    setDraft(tacticsAxes);
    draftRef.current = tacticsAxes;
  }, [tacticsAxes, strategyId]);

  const tactics = draft;
  const canEdit = editable && !busy;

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

  const startingIds = useMemo(
    () => new Set(lineup.map((slot) => slot.athleteId).filter((id) => Boolean(id))),
    [lineup],
  );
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

  function commitSquad(nextLineup: LineupSlotView[], nextBench: string[]) {
    if (!canEdit) return;
    const starting = new Set(nextLineup.map((slot) => slot.athleteId).filter((id) => Boolean(id)));
    const bench = [...new Set(nextBench.filter((id) => id && !starting.has(id)))].slice(
      0,
      FOOTBALL_BENCH_SIZE,
    );
    setSelectedSlot(null);
    endPlayerDrag();
    onSetMatchdaySquad(nextLineup, bench);
  }

  function commitTactics(next: ClubTacticsAxesView, nextStrategyId = strategyId) {
    if (!canEdit) return;
    onSetTactics(nextStrategyId, next);
  }

  function patchAxis(key: keyof ClubTacticsAxesView, value: number) {
    const next = { ...draftRef.current, [key]: value };
    draftRef.current = next;
    setDraft(next);
  }

  function changeFormation(nextId: string) {
    if (!canEdit) return;
    const remapped = remapLineupToFormation(
      lineup.map((slot) => ({
        athleteId: slot.athleteId,
        position: slot.position as FootballPosition,
      })),
      nextId as FootballFormationId,
    );
    commitSquad(
      remapped.map((slot) => ({ athleteId: slot.athleteId, position: slot.position })),
      benchIds,
    );
  }

  function swapSlots(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return;
    const next = lineup.map((slot) => ({ ...slot }));
    const a = next[fromIndex];
    const b = next[toIndex];
    if (!a || !b) return;
    if (!a.athleteId && !b.athleteId) return;

    if (!b.athleteId) {
      // Free move onto a vacant pitch slot — leave the origin empty.
      next[toIndex] = { athleteId: a.athleteId, position: b.position };
      next[fromIndex] = { athleteId: "", position: a.position };
    } else if (!a.athleteId) {
      return;
    } else {
      next[fromIndex] = { athleteId: b.athleteId, position: a.position };
      next[toIndex] = { athleteId: a.athleteId, position: b.position };
    }
    commitSquad(next, benchIds);
  }

  function placePoolPlayerOnSlot(
    slotIndex: number,
    athleteId: string,
    fromRole: "bench" | "reserve",
    outgoingDestination: "bench" | "reserve" = fromRole,
  ) {
    const slot = lineup[slotIndex];
    if (!slot || slot.athleteId === athleteId) return;

    const next = lineup.map((entry) => ({ ...entry }));
    const outgoing = slot.athleteId;
    next[slotIndex] = { athleteId, position: slot.position };

    const bench = benchIds.filter((id) => id !== athleteId && (!outgoing || id !== outgoing));
    if (outgoing && outgoingDestination === "bench") {
      const insertAt =
        fromRole === "bench" ? Math.max(0, benchIds.indexOf(athleteId)) : bench.length;
      bench.splice(Math.min(insertAt, bench.length), 0, outgoing);
    }
    commitSquad(next, bench);
  }

  /** Move a starter into a pool without pulling a replacement into the vacated slot. */
  function vacateStarterToPool(slotIndex: number, pool: "bench" | "reserve") {
    const slot = lineup[slotIndex];
    if (!slot?.athleteId) return;

    const next = lineup.map((entry, index) =>
      index === slotIndex ? { athleteId: "", position: entry.position } : { ...entry },
    );
    let bench = benchIds.filter((id) => id !== slot.athleteId);
    if (pool === "bench" && bench.length < FOOTBALL_BENCH_SIZE) {
      bench = [...bench, slot.athleteId];
    }
    commitSquad(next, bench);
  }

  function applyDropOnSlot(slotIndex: number, source: DragSource) {
    if (source.kind === "slot") {
      swapSlots(source.index, slotIndex);
      return;
    }
    placePoolPlayerOnSlot(slotIndex, source.athleteId, source.role, source.role);
  }

  function applyDropOnPool(
    pool: "bench" | "reserve",
    source: DragSource,
    targetAthleteId: string | null,
  ) {
    // Starter → pool
    if (source.kind === "slot") {
      if (targetAthleteId && targetAthleteId !== source.athleteId) {
        const targetRole: "bench" | "reserve" = benchIdSet.has(targetAthleteId)
          ? "bench"
          : "reserve";
        placePoolPlayerOnSlot(source.index, targetAthleteId, targetRole, pool);
        return;
      }
      // Free drop: leave the pitch slot vacant.
      vacateStarterToPool(source.index, pool);
      return;
    }

    if (source.athleteId === targetAthleteId) return;
    if (source.role === pool && !targetAthleteId) return;

    // Bench ↔ reserves free moves (no required swap).
    if (pool === "reserve") {
      if (source.role === "bench") {
        commitSquad(
          lineup,
          benchIds.filter((id) => id !== source.athleteId),
        );
      }
      return;
    }

    // Destination: bench
    if (source.role === "bench") {
      if (!targetAthleteId) return;
      // Reorder within bench onto a specific row.
      const without = benchIds.filter((id) => id !== source.athleteId);
      const at = without.indexOf(targetAthleteId);
      if (at < 0) without.push(source.athleteId);
      else without.splice(at, 0, source.athleteId);
      commitSquad(lineup, without);
      return;
    }

    // Reserve → bench
    let bench = benchIds.filter((id) => id !== source.athleteId);
    if (targetAthleteId && benchIdSet.has(targetAthleteId)) {
      // Explicit replace of that bench seat.
      bench = bench.filter((id) => id !== targetAthleteId);
      const at = benchIds.indexOf(targetAthleteId);
      bench.splice(Math.min(Math.max(0, at), bench.length), 0, source.athleteId);
      commitSquad(lineup, bench);
      return;
    }
    if (bench.length >= FOOTBALL_BENCH_SIZE) return;
    bench.push(source.athleteId);
    commitSquad(lineup, bench);
  }

  function onSlotClick(index: number) {
    if (!canEdit || suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (selectedSlot === null) {
      setSelectedSlot(index);
      return;
    }
    if (selectedSlot === index) {
      setSelectedSlot(null);
      return;
    }
    // Vacant selection is only a target marker — re-select the clicked slot.
    if (!lineup[selectedSlot]?.athleteId) {
      setSelectedSlot(index);
      return;
    }
    swapSlots(selectedSlot, index);
  }

  function openRolePopover(
    event: MouseEvent<HTMLElement>,
    player: SquadPlayerView,
    role: SquadRole,
  ) {
    if (!canEdit || suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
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

  function armFreePoolDrop(role: "bench" | "reserve") {
    setDragOverPoolHighlight(role, null);
  }

  function renderFreeDropPad(role: "bench" | "reserve", variant: "start" | "end") {
    return (
      <div
        className={`tactics-pool-free-drop tactics-pool-free-drop--${variant}`}
        onDragOver={(event) => {
          if (!canEdit) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "move";
          armFreePoolDrop(role);
        }}
        onDrop={(event) => {
          if (!canEdit) return;
          event.preventDefault();
          event.stopPropagation();
          const source = readDragSource(event);
          if (!source) {
            endPlayerDrag();
            return;
          }
          applyDropOnPool(role, source, null);
        }}
      >
        {t("desktop.club.tacticsFreeDrop")}
      </div>
    );
  }

  function renderPool(titleKey: string, players: SquadPlayerView[], role: "bench" | "reserve") {
    return (
      <div
        className="tactics-pool"
        data-pool-role={role}
        onDragEnter={(event) => {
          if (!canEdit) return;
          event.preventDefault();
          poolDragDepthRef.current[role] += 1;
        }}
        onDragOver={(event) => {
          if (!canEdit) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          armFreePoolDrop(role);
        }}
        onDragLeave={() => {
          // HTML5 DnD fires leave when crossing children; use a depth counter.
          poolDragDepthRef.current[role] = Math.max(0, poolDragDepthRef.current[role] - 1);
          if (poolDragDepthRef.current[role] > 0) return;
          if (dragOverPoolTargetRef.current?.role === role) {
            setDragOverPoolHighlight(null);
          }
        }}
        onDrop={(event) => {
          if (!canEdit) return;
          event.preventDefault();
          const source = readDragSource(event);
          const target = dragOverPoolTargetRef.current;
          const targetId = target?.role === role ? target.athleteId : null;
          if (!source) {
            endPlayerDrag();
            return;
          }
          applyDropOnPool(role, source, targetId);
        }}
      >
        <h3 className="tactics-assign-title">
          {t(titleKey)}
          <span className="tactics-pool-count">{players.length}</span>
        </h3>
        <div className="tactics-pool-body">
          {renderFreeDropPad(role, "start")}
          {players.length === 0 ? (
            <p className="muted tactics-pool-empty">{t("desktop.club.roleNoCandidates")}</p>
          ) : (
            <ul className="tactics-assign-list">
              {players.map((player) => (
                <li key={player.athleteId}>
                  <div
                    className={`tactics-assign-row${canEdit ? " is-draggable" : " is-static"}`}
                    data-athlete-id={player.athleteId}
                    draggable={canEdit}
                    role={canEdit ? "button" : undefined}
                    tabIndex={canEdit ? 0 : undefined}
                    title={
                      canEdit ? t("desktop.club.roleDialogTitle", { name: player.name }) : undefined
                    }
                    onDragStart={(event) => {
                      if (!canEdit) {
                        event.preventDefault();
                        return;
                      }
                      beginPlayerDrag(
                        event,
                        { kind: "pool", role, athleteId: player.athleteId },
                        {
                          position: player.position,
                          label: lastName(player.name),
                        },
                      );
                    }}
                    onDragEnd={(event) => {
                      event.currentTarget.classList.remove("is-dragging");
                      endPlayerDrag();
                      window.setTimeout(() => {
                        suppressClickRef.current = false;
                      }, 0);
                    }}
                    onDragOver={(event) => {
                      if (!canEdit) return;
                      // Row body = free move; only the ball below arms a swap.
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = "move";
                      armFreePoolDrop(role);
                    }}
                    onDrop={(event) => {
                      if (!canEdit) return;
                      event.preventDefault();
                      event.stopPropagation();
                      const source = readDragSource(event);
                      if (!source) {
                        endPlayerDrag();
                        return;
                      }
                      applyDropOnPool(role, source, null);
                    }}
                    onClick={(event) => openRolePopover(event, player, role)}
                    onKeyDown={(event) => {
                      if (!canEdit) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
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
                    }}
                  >
                    <span
                      className="tactics-player-ball"
                      aria-hidden="true"
                      onDragOver={(event) => {
                        if (!canEdit) return;
                        event.preventDefault();
                        event.stopPropagation();
                        event.dataTransfer.dropEffect = "move";
                        setDragOverPoolHighlight(role, player.athleteId);
                      }}
                      onDrop={(event) => {
                        if (!canEdit) return;
                        event.preventDefault();
                        event.stopPropagation();
                        const source = readDragSource(event);
                        if (!source) {
                          endPlayerDrag();
                          return;
                        }
                        applyDropOnPool(role, source, player.athleteId);
                      }}
                    >
                      {player.position.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="tactics-assign-meta">
                      <span className="tactics-assign-name">{player.name}</span>
                      <PlayerStatChips
                        compact
                        age={player.age}
                        currentAbility={player.currentAbility}
                        potentialAbility={player.potentialAbility}
                        form={player.form}
                        fatigue={player.fatigue}
                      />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {renderFreeDropPad(role, "end")}
        </div>
      </div>
    );
  }

  const scoutMode = Boolean(axisRanges);

  return (
    <div className={`tactics-board${scoutMode ? " tactics-board--scout" : ""}`} ref={boardRef}>
      <div className="tactics-board-layout">
        <div className="tactics-pitch-panel">
          <div className="tactics-mini-pitch-wrap">
            <div className="tactics-mini-pitch-frame">
              <svg
                className="tactics-mini-pitch"
                viewBox={`${-PITCH_EDGE_MARGIN} ${-PITCH_EDGE_MARGIN} ${PITCH_VIEW_WIDTH} ${PITCH_VIEW_LENGTH}`}
                role="img"
                aria-label={
                  scoutMode
                    ? t("desktop.match.possibleLineup")
                    : t("desktop.club.tacticsPitch", { formation: formationId })
                }
              >
                <rect
                  x={-PITCH_EDGE_MARGIN}
                  y={-PITCH_EDGE_MARGIN}
                  width={PITCH_VIEW_WIDTH}
                  height={PITCH_VIEW_LENGTH}
                  className="pitch-grass"
                />
                <rect
                  x="0"
                  y="0"
                  width={PITCH_WIDTH}
                  height={PITCH_LENGTH}
                  className="pitch-lines"
                />
                <line
                  x1="0"
                  y1={PITCH_LENGTH / 2}
                  x2={PITCH_WIDTH}
                  y2={PITCH_LENGTH / 2}
                  className="pitch-lines"
                />
                <circle
                  cx={PITCH_WIDTH / 2}
                  cy={PITCH_LENGTH / 2}
                  r="9.15"
                  className="pitch-lines"
                />
                <rect
                  x={(PITCH_WIDTH - 40.32) / 2}
                  y={PITCH_LENGTH - 16.5}
                  width="40.32"
                  height="16.5"
                  className="pitch-lines"
                />
                <rect
                  x={(PITCH_WIDTH - 40.32) / 2}
                  y="0"
                  width="40.32"
                  height="16.5"
                  className="pitch-lines"
                />

                {lineup.map((slot, index) => {
                  const role = (formation.shape[index] ?? slot.position) as FootballPosition;
                  const point = pitchSlots[index] ?? { x: 40, y: 34 };
                  const player = slot.athleteId ? byId.get(slot.athleteId) : undefined;
                  const vacant = !slot.athleteId;
                  const position = role.toUpperCase();
                  const label = vacant ? "—" : player ? lastName(player.name) : position;
                  const cx = point.y;
                  const cy = PITCH_LENGTH - point.x;
                  const selected = selectedSlot === index;
                  return (
                    <g
                      key={`${slot.athleteId || "empty"}-${index}`}
                      className={`tactics-slot${selected ? " is-selected" : ""}${vacant ? " is-empty" : ""}`}
                      data-slot-index={index}
                      transform={`translate(${cx} ${cy})`}
                      pointerEvents="none"
                    >
                      <circle r="4.2" className="tactics-slot-dot" />
                      <text y="0.6" className="tactics-slot-pos" textAnchor="middle">
                        {position}
                      </text>
                      <text y="7.2" className="tactics-slot-name" textAnchor="middle">
                        {label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div className="tactics-slot-layer" aria-hidden={!canEdit}>
                {lineup.map((slot, index) => {
                  const role = (formation.shape[index] ?? slot.position) as FootballPosition;
                  const point = pitchSlots[index] ?? { x: 40, y: 34 };
                  const player = slot.athleteId ? byId.get(slot.athleteId) : undefined;
                  const vacant = !slot.athleteId;
                  const cx = point.y;
                  const cy = PITCH_LENGTH - point.x;
                  const pos = slotPointToPercent(cx, cy);
                  const selected = selectedSlot === index;
                  const canDrag = canEdit && !vacant;
                  return (
                    <button
                      key={`hit-${slot.athleteId || "empty"}-${index}`}
                      type="button"
                      className={`tactics-slot-handle${selected ? " is-selected" : ""}${canDrag ? " is-draggable" : ""}${vacant ? " is-empty" : ""}`}
                      data-slot-index={index}
                      style={{ left: pos.left, top: pos.top }}
                      disabled={!canEdit}
                      draggable={canDrag}
                      aria-label={
                        vacant
                          ? t("desktop.club.tacticsEmptySlot", { position: role.toUpperCase() })
                          : `${role.toUpperCase()} · ${player?.name ?? ""}`
                      }
                      onClick={() => onSlotClick(index)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSlotClick(index);
                        }
                      }}
                      onDragStart={(event) => {
                        if (!canDrag || !slot.athleteId) {
                          event.preventDefault();
                          return;
                        }
                        beginPlayerDrag(
                          event,
                          { kind: "slot", index, athleteId: slot.athleteId },
                          {
                            position: role,
                            label: player ? lastName(player.name) : role.toUpperCase(),
                          },
                        );
                      }}
                      onDragEnd={(event) => {
                        event.currentTarget.classList.remove("is-dragging");
                        endPlayerDrag();
                        window.setTimeout(() => {
                          suppressClickRef.current = false;
                        }, 0);
                      }}
                      onDragOver={(event) => {
                        if (!canEdit) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        setDragOverSlotHighlight(index);
                      }}
                      onDragLeave={() => {
                        if (dragOverSlotRef.current === index) setDragOverSlotHighlight(null);
                      }}
                      onDrop={(event) => {
                        if (!canEdit) return;
                        event.preventDefault();
                        const source = readDragSource(event);
                        if (!source) {
                          endPlayerDrag();
                          return;
                        }
                        applyDropOnSlot(index, source);
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div className="tactics-board-side">
            {renderPool("desktop.club.bench", benchPlayers, "bench")}
            {renderPool("desktop.club.reserves", reservePlayers, "reserve")}
          </div>
        </div>

        <div className="tactics-board-controls-col">
          <div className="tactics-board-controls">
            <div className="field">
              <label htmlFor="club-formation">
                {scoutMode
                  ? t("desktop.match.probableFormationLabel")
                  : t("desktop.club.formation")}
              </label>
              <Select
                id="club-formation"
                value={formationId}
                disabled={busy || !editable}
                options={FOOTBALL_FORMATION_IDS.map((id) => ({ value: id, label: id }))}
                onChange={changeFormation}
              />
            </div>
            <div className="field">
              <label htmlFor="club-tactic-preset">
                {scoutMode ? t("desktop.match.probableApproachLabel") : t("desktop.club.preset")}
              </label>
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
            {scoutMode ? (
              <p className="meta tactics-scout-axes-hint">{t("desktop.match.tacticsEstimate")}</p>
            ) : null}
            {TACTIC_SLIDERS.map(({ key, labelKey, id }) => {
              const range = axisRanges?.[key];
              const valueLabel = range
                ? t("desktop.match.tacticsRangeApprox", {
                    low: range.low,
                    high: range.high,
                  })
                : String(draft[key]);
              const bandLeft = range ? range.low : draft[key];
              const bandWidth = range ? Math.max(range.high - range.low, 1) : 0;
              return (
                <div
                  className={`field tactics-amplitude-field${range ? " is-scout-range" : ""}`}
                  key={key}
                >
                  <label htmlFor={id}>
                    <span>{t(labelKey)}</span>
                    <span className="tactics-amplitude-value">{valueLabel}</span>
                  </label>
                  {range ? (
                    <div
                      className="tactics-scout-meter"
                      role="meter"
                      aria-label={t(labelKey)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={draft[key]}
                      aria-valuetext={valueLabel}
                    >
                      <div className="tactics-scout-meter-track">
                        <span
                          className="tactics-scout-meter-band"
                          style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
                        />
                        <span
                          className="tactics-scout-meter-mid"
                          style={{ left: `${draft[key]}%` }}
                          title={String(draft[key])}
                        />
                      </div>
                    </div>
                  ) : (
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
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
