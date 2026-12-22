// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClubCrestView } from "../worker/messages";
import { currentFlagSrc } from "./flagSrc";
import { flagTooltipForSrc } from "./flagTooltip";

interface ClubCrestProps {
  crest: ClubCrestView;
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/** Renders a crest from inline SVG markup or a pack image (data URL / URL). */
export function ClubCrest({ crest, name, size = "md", className }: ClubCrestProps) {
  const classes = ["club-crest", `club-crest--${size}`, className].filter(Boolean).join(" ");
  if (crest.kind === "image") {
    const flagName = flagTooltipForSrc(crest.src);
    return (
      <span
        className={classes}
        role="img"
        aria-label={flagName ? `${name} · ${flagName}` : name}
        title={flagName}
      >
        <img
          className="club-crest-img"
          src={currentFlagSrc(crest.src)}
          alt=""
          title={flagName}
          draggable={false}
          loading="lazy"
          decoding="async"
        />
      </span>
    );
  }
  return (
    <span
      className={classes}
      role="img"
      aria-label={name}
      dangerouslySetInnerHTML={{ __html: crest.markup }}
    />
  );
}

interface ClubColorChipsProps {
  primary: string;
  secondary: string;
  accent: string;
  className?: string;
}

export function ClubColorChips({ primary, secondary, accent, className }: ClubColorChipsProps) {
  const classes = ["club-color-chips", className].filter(Boolean).join(" ");
  return (
    <span className={classes} aria-hidden="true">
      <span className="club-color-chip" style={{ background: primary }} />
      <span className="club-color-chip" style={{ background: secondary }} />
      <span className="club-color-chip" style={{ background: accent }} />
    </span>
  );
}
