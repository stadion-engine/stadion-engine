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
