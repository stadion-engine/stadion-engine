// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useMemo, useState } from "react";
import {
  deriveKitPatternForClub,
  generatePlayerPortraitDna,
  type PortraitKitColors,
} from "@stadion-engine/graphics";
import { loadPortraitManifest, renderPortraitDataUrl } from "../portraits/portraitRenderer";

export interface PlayerPortraitProps {
  athleteId: string;
  name: string;
  age: number;
  nationId?: string | null;
  clubId: string;
  clubName: string;
  kitColors: { primary: string; secondary: string; accent: string };
  mode: "bust" | "profile" | "full";
  /** For `bust`, side length in px (default 36). For `profile`/`full`, width in px (default 240). */
  size?: number;
  className?: string;
}

const PROFILE_ASPECT_H_OVER_W = 814 / 376;

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export function PlayerPortrait({
  athleteId,
  name,
  age,
  nationId,
  clubId,
  clubName,
  kitColors,
  mode,
  size,
  className,
}: PlayerPortraitProps) {
  const [src, setSrc] = useState<string | null>(null);
  const width = size ?? (mode === "bust" ? 36 : mode === "profile" ? 230 : 240);
  const height =
    mode === "bust"
      ? width
      : mode === "profile"
        ? Math.round(width * PROFILE_ASPECT_H_OVER_W)
        : width * 2;
  const initials = useMemo(() => initialsOf(name), [name]);

  // Render at 2x up to sensible cap for crisp HiDPI display
  const renderW =
    mode === "bust"
      ? Math.min(256, width * 2)
      : mode === "profile"
        ? Math.min(460, width * 2)
        : Math.min(480, width * 2);
  const renderH =
    mode === "bust"
      ? renderW
      : mode === "profile"
        ? Math.round(renderW * PROFILE_ASPECT_H_OVER_W)
        : renderW * 2;

  useEffect(() => {
    let cancelled = false;
    loadPortraitManifest().then((manifest) => {
      if (cancelled || !manifest) return;
      const dna = generatePlayerPortraitDna({ athleteId, name, age, nationId, clubId }, manifest);
      const kit: PortraitKitColors = {
        primary: kitColors.primary,
        secondary: kitColors.secondary,
        trim: kitColors.accent,
        shorts: kitColors.secondary,
        socks: kitColors.primary,
        style: deriveKitPatternForClub(clubId, clubName, manifest),
      };
      renderPortraitDataUrl({
        manifest,
        dna,
        kit,
        mode,
        width: renderW,
        height: renderH,
      }).then((url) => {
        if (!cancelled && url) setSrc(url);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    athleteId,
    name,
    age,
    nationId,
    clubId,
    clubName,
    kitColors.primary,
    kitColors.secondary,
    kitColors.accent,
    mode,
    renderW,
    renderH,
  ]);

  const cls = `player-portrait player-portrait--${mode}${className ? ` ${className}` : ""}`;
  return (
    <span className={cls} style={{ width: `${width}px`, height: `${height}px` }} aria-label={name}>
      {src ? (
        <img src={src} alt={name} draggable={false} />
      ) : (
        <span className="player-portrait-fallback" aria-hidden="true">
          {initials}
        </span>
      )}
    </span>
  );
}
