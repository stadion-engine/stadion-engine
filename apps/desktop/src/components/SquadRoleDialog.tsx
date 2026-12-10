// SPDX-License-Identifier: AGPL-3.0-or-later
import { FOOTBALL_BENCH_SIZE } from "@stadion-engine/football";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "../i18n/LocaleProvider";
import type { SquadPlayerView } from "../worker/messages";
import { PlayerStatChips } from "./PlayerStatChips";

export type SquadRole = "starter" | "bench" | "reserve";

export interface SquadRoleAnchor {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

export interface SquadRoleEditTarget {
  athleteId: string;
  name: string;
  role: SquadRole;
  anchor: SquadRoleAnchor;
}

interface SquadRoleDialogProps {
  open: boolean;
  player: SquadRoleEditTarget | null;
  starters: SquadPlayerView[];
  bench: SquadPlayerView[];
  /** Non-starters excluding the player — used when a starter is demoted. */
  fillXiCandidates: SquadPlayerView[];
  onClose: () => void;
  onApply: (result: { role: SquadRole; replaceAthleteId?: string }) => void;
}

type Step = "role" | "replaceStarter" | "replaceBench" | "fillXi";

const POPOVER_GAP = 6;
const VIEW_PAD = 8;

function placePopover(
  anchor: SquadRoleAnchor,
  width: number,
  height: number,
): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = anchor.right + POPOVER_GAP;
  if (left + width > vw - VIEW_PAD) {
    left = anchor.left - width - POPOVER_GAP;
  }
  left = Math.min(Math.max(VIEW_PAD, left), Math.max(VIEW_PAD, vw - width - VIEW_PAD));

  let top = anchor.top;
  if (top + height > vh - VIEW_PAD) {
    top = anchor.bottom - height;
  }
  top = Math.min(Math.max(VIEW_PAD, top), Math.max(VIEW_PAD, vh - height - VIEW_PAD));

  return { top, left };
}

/**
 * Compact role popover anchored to the clicked flag for fast T/B/R swaps.
 */
export function SquadRoleDialog({
  open,
  player,
  starters,
  bench,
  fillXiCandidates,
  onClose,
  onApply,
}: SquadRoleDialogProps) {
  const { t } = useLocale();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [step, setStep] = useState<Step>("role");
  const [pendingRole, setPendingRole] = useState<SquadRole | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep("role");
    setPendingRole(null);
  }, [open, player?.athleteId]);

  useLayoutEffect(() => {
    if (!open || !player || !panelRef.current) {
      setCoords(null);
      return;
    }
    const panel = panelRef.current;
    const sync = () => {
      const rect = panel.getBoundingClientRect();
      setCoords(placePopover(player.anchor, rect.width, rect.height));
    };
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [open, player, step]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !player) return null;

  function chooseRole(role: SquadRole) {
    if (role === player!.role) {
      onClose();
      return;
    }

    if (role === "starter") {
      setPendingRole("starter");
      setStep("replaceStarter");
      return;
    }

    if (role === "bench") {
      if (player!.role === "starter") {
        setPendingRole("bench");
        setStep("fillXi");
        return;
      }
      if (bench.length >= FOOTBALL_BENCH_SIZE) {
        setPendingRole("bench");
        setStep("replaceBench");
        return;
      }
      onApply({ role });
      return;
    }

    if (player!.role === "starter") {
      setPendingRole("reserve");
      setStep("fillXi");
      return;
    }
    onApply({ role });
  }

  const hint =
    step === "replaceStarter"
      ? t("desktop.club.roleReplaceStarter")
      : step === "replaceBench"
        ? t("desktop.club.roleReplaceBench")
        : step === "fillXi"
          ? t("desktop.club.roleFillXi")
          : null;

  const pickList =
    step === "replaceStarter"
      ? starters
      : step === "replaceBench"
        ? bench
        : fillXiCandidates.filter((candidate) => candidate.athleteId !== player.athleteId);

  const fallback = placePopover(player.anchor, 120, 44);

  return createPortal(
    <div
      className="squad-role-backdrop squad-role-backdrop--popover"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="squad-role-popover"
        role="dialog"
        aria-modal="true"
        aria-label={t("desktop.club.roleDialogTitle", { name: player.name })}
        style={{
          top: coords?.top ?? fallback.top,
          left: coords?.left ?? fallback.left,
          visibility: coords ? "visible" : "hidden",
        }}
      >
        {step === "role" ? (
          <div className="squad-role-flag-row" role="group">
            {(
              [
                ["starter", "desktop.club.starterShort", "desktop.club.starters"],
                ["bench", "desktop.club.benchShort", "desktop.club.bench"],
                ["reserve", "desktop.club.reserveShort", "desktop.club.reserves"],
              ] as const
            ).map(([role, shortKey, labelKey]) => (
              <button
                key={role}
                type="button"
                className={`lineup-role-flag lineup-role-flag--${role} squad-role-quick${player.role === role ? " is-current" : ""}`}
                title={t(labelKey)}
                aria-label={t(labelKey)}
                onClick={() => chooseRole(role)}
              >
                {t(shortKey)}
              </button>
            ))}
          </div>
        ) : (
          <>
            {hint ? <p className="squad-role-hint muted">{hint}</p> : null}
            {pickList.length === 0 ? (
              <p className="empty">{t("desktop.club.roleNoCandidates")}</p>
            ) : (
              <ul className="squad-role-pick-list">
                {pickList.map((candidate) => (
                  <li key={candidate.athleteId}>
                    <button
                      type="button"
                      className="squad-role-pick-row"
                      onClick={() => {
                        if (!pendingRole) return;
                        onApply({ role: pendingRole, replaceAthleteId: candidate.athleteId });
                      }}
                    >
                      <span className="pos">{candidate.position.toUpperCase()}</span>
                      <span>{candidate.name}</span>
                      <PlayerStatChips
                        compact
                        age={candidate.age}
                        currentAbility={candidate.currentAbility}
                        potentialAbility={candidate.potentialAbility}
                        form={candidate.form}
                        fatigue={candidate.fatigue}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
