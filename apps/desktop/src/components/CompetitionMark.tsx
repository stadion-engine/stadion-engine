// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  competitionFlagSrc,
  competitionLogoSrc,
  type CompetitionLogoSize,
} from "../league/competitionLogo";
import type { CompetitionView } from "../worker/messages";
import { currentFlagSrc } from "./flagSrc";

interface CompetitionMarkProps {
  competition: Pick<
    CompetitionView,
    "id" | "name" | "kind" | "tier" | "format" | "pyramidId" | "nationCode"
  >;
  size?: "sm" | "md" | "lg";
  /** `stack` puts the flag under the logo; `row` places them side by side. */
  layout?: "stack" | "row";
  className?: string;
}

const LOGO_SIZE: Record<NonNullable<CompetitionMarkProps["size"]>, CompetitionLogoSize> = {
  sm: 64,
  md: 128,
  lg: 256,
};

/** Generic competition logo with the country or region flag. */
export function CompetitionMark({
  competition,
  size = "md",
  layout = "stack",
  className,
}: CompetitionMarkProps) {
  const flagSrc = competitionFlagSrc(competition);
  const classes = [
    "competition-mark",
    `competition-mark--${size}`,
    layout === "row" ? "competition-mark--row" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={classes} role="img" aria-label={competition.name}>
      <img
        className="competition-mark-logo"
        src={competitionLogoSrc(competition, LOGO_SIZE[size])}
        alt=""
        draggable={false}
        loading="lazy"
        decoding="async"
      />
      {flagSrc ? (
        <img
          className="competition-mark-flag"
          src={currentFlagSrc(flagSrc)}
          alt=""
          draggable={false}
          loading="lazy"
          decoding="async"
        />
      ) : null}
    </span>
  );
}
