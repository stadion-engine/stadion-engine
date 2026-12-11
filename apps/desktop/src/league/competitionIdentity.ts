// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  clubInitials,
  generateClubColors,
  generateCrestSvg,
  hashSeed,
} from "@stadion-engine/graphics";
import type { CompetitionView } from "../worker/messages";

export interface CompetitionIdentity {
  primary: string;
  secondary: string;
  accent: string;
  crestMarkup: string;
  initials: string;
}

/** Deterministic palette + crest for a competition (same pipeline as club branding). */
export function competitionIdentity(competition: CompetitionView): CompetitionIdentity {
  // If the competition has a logo from the data pack, use it
  if (competition.logo) {
    if (competition.logo.kind === "svg") {
      // For SVG logos, we need colors - generate them from the competition id/name
      const seed = hashSeed(competition.id, competition.name);
      const colors = generateClubColors(seed);
      return {
        primary: colors.primary,
        secondary: colors.secondary,
        accent: colors.accent,
        crestMarkup: competition.logo.markup,
        initials: clubInitials(competition.name),
      };
    } else {
      // For image logos, we still need colors for the theme
      const seed = hashSeed(competition.id, competition.name);
      const colors = generateClubColors(seed);
      // Convert image logo to inline SVG for the hero mark
      // We'll use a simple SVG wrapper around the image
      const imageSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
        <image href="${competition.logo.src}" width="100" height="100"/>
      </svg>`;
      return {
        primary: colors.primary,
        secondary: colors.secondary,
        accent: colors.accent,
        crestMarkup: imageSvg,
        initials: clubInitials(competition.name),
      };
    }
  }

  // Fallback to procedural generation
  const seed = hashSeed(competition.id, competition.name);
  const colors = generateClubColors(seed);
  const crest = generateCrestSvg(seed, competition.name, colors);
  return {
    primary: colors.primary,
    secondary: colors.secondary,
    accent: colors.accent,
    crestMarkup: crest.markup,
    initials: clubInitials(competition.name),
  };
}
