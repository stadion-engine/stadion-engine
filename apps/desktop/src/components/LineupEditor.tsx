// SPDX-License-Identifier: AGPL-3.0-or-later
import { FOOTBALL_STARTING_SHAPE } from "@stadion-engine/football";
import { useEffect, useState } from "react";
import { useLocale } from "../i18n/LocaleProvider";
import type { LineupSlotView, SquadPlayerView } from "../worker/messages";
import { Select } from "./Select";

interface LineupEditorProps {
  slots: LineupSlotView[];
  squad: SquadPlayerView[];
  editable: boolean;
  busy: boolean;
  hasCustomLineup: boolean;
  onSave: (slots: LineupSlotView[]) => void;
}

export function LineupEditor({
  slots,
  squad,
  editable,
  busy,
  hasCustomLineup,
  onSave,
}: LineupEditorProps) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<LineupSlotView[]>(slots);

  useEffect(() => {
    setDraft(slots);
  }, [slots]);

  const used = new Set(draft.map((slot) => slot.athleteId));

  function setSlot(index: number, athleteId: string) {
    setDraft((current) => {
      const next = current.map((slot) => ({ ...slot }));
      const shape = FOOTBALL_STARTING_SHAPE[index] ?? "mf";
      // If athlete already in another slot, swap
      const existingIndex = next.findIndex((slot) => slot.athleteId === athleteId);
      const previous = next[index];
      if (existingIndex >= 0 && previous) {
        next[existingIndex] = {
          athleteId: previous.athleteId,
          position: FOOTBALL_STARTING_SHAPE[existingIndex] ?? previous.position,
        };
      }
      next[index] = { athleteId, position: shape };
      return next;
    });
  }

  return (
    <div className="lineup-editor">
      <h3 className="home-panel-title">{t("desktop.club.lineupEditor")}</h3>
      {!hasCustomLineup ? <p className="muted">{t("desktop.lineupAutoWarning")}</p> : null}
      <div className="lineup-slots">
        {FOOTBALL_STARTING_SHAPE.map((position, index) => {
          const slot = draft[index];
          return (
            <div className="field lineup-slot" key={`${position}-${index}`}>
              <label htmlFor={`lineup-slot-${index}`}>
                {t("desktop.lineupSlot", { position: position.toUpperCase() })}
              </label>
              <Select
                id={`lineup-slot-${index}`}
                value={slot?.athleteId ?? ""}
                disabled={!editable || busy}
                options={squad.map((player) => ({
                  value: player.athleteId,
                  label: `${player.position.toUpperCase()} · ${player.name} · ${player.age} · CA ${player.currentAbility} · PA ${player.potentialAbility}`,
                  disabled: used.has(player.athleteId) && player.athleteId !== slot?.athleteId,
                }))}
                onChange={(value) => setSlot(index, value)}
              />
            </div>
          );
        })}
      </div>
      {editable ? (
        <button
          className="btn btn-secondary"
          type="button"
          disabled={busy || draft.length !== 11}
          onClick={() => onSave(draft)}
        >
          {t("desktop.lineupSave")}
        </button>
      ) : null}
    </div>
  );
}
