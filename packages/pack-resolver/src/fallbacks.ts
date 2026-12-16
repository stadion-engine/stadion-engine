// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackAthleteRow, DataPackTeamRow } from "@stadion-engine/data";
import { createRng } from "@stadion-engine/kernel";

const FALLBACK_ROLES = [
  "gk",
  "gk",
  "df",
  "df",
  "df",
  "df",
  "df",
  "df",
  "mf",
  "mf",
  "mf",
  "mf",
  "mf",
  "mf",
  "fw",
  "fw",
  "fw",
  "fw",
] as const;

/**
 * Deterministically synthesizes an 18-player football squad for a fallback team
 * declared in an upper pack when its linked lower scope is not loaded.
 */
export function buildFallbackSquad(
  team: DataPackTeamRow,
  seed: number,
  seasonYear: number,
): DataPackAthleteRow[] {
  const rng = createRng(seed >>> 0);
  const baseCa = Math.round(Math.min(185, Math.max(40, 45 + (team.reputation / 9999) * 130)));
  const contractExpires = `${seasonYear + 2}-06-30`;

  return FALLBACK_ROLES.map((pos, idx) => {
    const jitter = Math.round((rng.next() - 0.5) * 16);
    const currentAbility = Math.min(195, Math.max(35, baseCa + jitter));
    const potentialAbility = Math.min(
      200,
      Math.max(currentAbility, currentAbility + Math.round(rng.next() * 14)),
    );
    const age = 19 + Math.floor(rng.next() * 14);
    const birthYear = seasonYear - age;
    const wage = Math.max(500, Math.round(currentAbility * currentAbility * 3));
    const attrBase = Math.max(5, Math.min(20, Math.round(currentAbility / 10)));

    return {
      id: `${team.id}__fb_${idx + 1}`,
      teamId: team.id,
      name: `${team.shortName ?? team.code ?? team.name} #${idx + 1}`,
      birthDate: `${birthYear}-05-15`,
      positions: [pos],
      currentAbility,
      potentialAbility,
      wage,
      contractExpires,
      ...(team.countryId !== undefined ? { nationalityCountryId: team.countryId } : {}),
      attributes: {
        pace: attrBase,
        shooting: pos === "fw" ? Math.min(20, attrBase + 2) : attrBase,
        passing: pos === "mf" ? Math.min(20, attrBase + 2) : attrBase,
        defending:
          pos === "df" || pos === "gk" ? Math.min(20, attrBase + 2) : Math.max(4, attrBase - 2),
      },
    };
  });
}
