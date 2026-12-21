// SPDX-License-Identifier: AGPL-3.0-or-later
import { dateLocaleTag } from "../i18n/dateLocaleTag";
import type { SeasonView } from "../worker/messages";

/** Top-level app flow. */
export type AppScreenId = "splash" | "lobby" | "game";

/** Lobby sub-views (clean menu + intermediate steps). */
export type LobbyStepId =
  | "menu"
  | "world-builder"
  | "club-select"
  | "playable-nations"
  | "load-saves"
  | "customize"
  | "advanced"
  | "dev";

/**
 * Stable built-in in-game navigation ids (manager-ready).
 * Future manager screens can extend this union without renaming.
 */
export type BuiltinGameScreenId = "inbox" | "league" | "club" | "match" | "market";

/** In-game screen id, including user-built custom widget screens. */
export type GameScreenId = BuiltinGameScreenId | "custom";

export type LeagueSubId = "table" | "matches" | "rules" | "history";
export type ClubSubId = "squad" | "tactics" | "finances";

/** Nav ids only — labels come from i18n (`desktop.nav.*`). */
export const GAME_NAV_IDS: readonly BuiltinGameScreenId[] = [
  "inbox",
  "league",
  "club",
  "match",
  "market",
] as const;

export function formatMoney(value: number, locale = "en"): string {
  return value.toLocaleString(dateLocaleTag(locale));
}

/** Format an ISO fixture date for the UI (`YYYY-MM-DD` → localized short date). */
export function formatFixtureDate(iso: string | undefined, locale = "en"): string {
  if (!iso) return "—";
  const tag = dateLocaleTag(locale);
  return new Date(`${iso}T12:00:00.000Z`).toLocaleDateString(tag, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Interpolation values for `desktop.seasonMeta`. */
export function seasonMetaParams(season: SeasonView): {
  year: number;
  played: number;
  total: number;
  phase: string;
  pack: string;
  date: string;
} {
  const played = season.phase === "ended" ? season.totalRounds : season.lastPlayedRound;
  return {
    year: season.seasonYear,
    played,
    total: season.totalRounds,
    phase: season.phase,
    pack: season.packName ? ` · ${season.packName}` : "",
    date: season.currentDate,
  };
}

/** English fallback for save labels when no translator is available. */
export function seasonMetaLabel(season: SeasonView): string {
  const p = seasonMetaParams(season);
  return `Season ${p.year} · ${p.date}${p.pack}`;
}

/**
 * Club context for observer / manager UI.
 * In manager mode `managedClubId` is set; focus can still browse other clubs (read-only).
 */
export interface ClubFocus {
  focusedClubId: string | null;
  managedClubId?: string | null;
}
