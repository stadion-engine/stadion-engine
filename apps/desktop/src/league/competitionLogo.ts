// SPDX-License-Identifier: AGPL-3.0-or-later
import { flagSrcForCode } from "@stadion-engine/default-world";
import type { CompetitionView } from "../worker/messages";

export type CompetitionLogoSize = 64 | 128 | 256;

type CompetitionLogoInput = Pick<
  CompetitionView,
  "id" | "kind" | "tier" | "format" | "pyramidId" | "nationCode"
>;

function pyramidScope(pyramidId: string | undefined): { kind: string; scope: string } | null {
  if (!pyramidId) return null;
  const split = pyramidId.indexOf(":");
  if (split <= 0) return null;
  return { kind: pyramidId.slice(0, split), scope: pyramidId.slice(split + 1) };
}

function isRegionalScope(competition: CompetitionLogoInput): boolean {
  const parsed = pyramidScope(competition.pyramidId);
  if (parsed) return parsed.kind === "region" || parsed.kind === "local";
  return competition.id.includes("-");
}

function logoStem(competition: CompetitionLogoInput): string {
  const format = competition.format ?? "";
  if (format === "super_cup") return "supercopa";
  if (format === "league_cup_hybrid") return "copa-liga";
  const knockout =
    competition.kind === "knockout" || format.includes("knockout") || format === "pure_knockout";
  if (knockout) {
    return isRegionalScope(competition) ? "copa-regional" : "copa-nacional";
  }
  const tier = Math.min(6, Math.max(1, competition.tier ?? 1));
  return `divisao-${tier}`;
}

/** Public URL of the generic logo for this competition. */
export function competitionLogoSrc(
  competition: CompetitionLogoInput,
  size: CompetitionLogoSize = 128,
): string {
  return `/competitions/${logoStem(competition)}-${size}.webp`;
}

function flagFromScope(scope: string): string | null {
  const direct = flagSrcForCode(scope);
  if (direct) return direct;
  const country = scope.split("-")[0];
  return country ? flagSrcForCode(country) : null;
}

/** Country flag, or the region flag when the competition belongs to a region. */
export function competitionFlagSrc(competition: CompetitionLogoInput): string | null {
  const parsed = pyramidScope(competition.pyramidId);
  if (parsed?.kind === "region") return flagFromScope(parsed.scope);
  if (parsed?.kind === "local") {
    const parts = parsed.scope.split("-");
    const region = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : parsed.scope;
    return flagFromScope(region);
  }
  if (parsed?.kind === "country") return flagFromScope(parsed.scope);
  // Continent codes such as SA are not country codes. SA is also the ISO code of Saudi Arabia.
  if (parsed?.kind === "continental" || parsed?.kind === "world") return null;
  if (competition.nationCode) return flagSrcForCode(competition.nationCode);
  const prefix = competition.id.split("_")[0];
  return prefix ? flagFromScope(prefix) : null;
}
