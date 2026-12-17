// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Official-style Brazilian UF gentilics for competition titles.
 * Prefer "Gaúcho" / "Paulista" / "Carioca" — never commercial nicknames
 * like "Gauchão" or "Paulistão".
 */
export interface BraUfGentilic {
  /** Masculine adjective used in "Campeonato Gaúcho". */
  masc: string;
  /** Feminine adjective used in "Copa Gaúcha" (often identical for -ista/-ense). */
  fem: string;
}

export const BRA_UF_GENTILICS: Readonly<Record<string, BraUfGentilic>> = {
  AC: { masc: "Acreano", fem: "Acreana" },
  AL: { masc: "Alagoano", fem: "Alagoana" },
  AP: { masc: "Amapaense", fem: "Amapaense" },
  AM: { masc: "Amazonense", fem: "Amazonense" },
  BA: { masc: "Baiano", fem: "Baiana" },
  CE: { masc: "Cearense", fem: "Cearense" },
  DF: { masc: "Brasiliense", fem: "Brasiliense" },
  ES: { masc: "Capixaba", fem: "Capixaba" },
  GO: { masc: "Goiano", fem: "Goiana" },
  MA: { masc: "Maranhense", fem: "Maranhense" },
  MT: { masc: "Mato-grossense", fem: "Mato-grossense" },
  MS: { masc: "Sul-mato-grossense", fem: "Sul-mato-grossense" },
  MG: { masc: "Mineiro", fem: "Mineira" },
  PA: { masc: "Paraense", fem: "Paraense" },
  PB: { masc: "Paraibano", fem: "Paraibana" },
  PR: { masc: "Paranaense", fem: "Paranaense" },
  PE: { masc: "Pernambucano", fem: "Pernambucana" },
  PI: { masc: "Piauiense", fem: "Piauiense" },
  RJ: { masc: "Carioca", fem: "Carioca" },
  RN: { masc: "Potiguar", fem: "Potiguar" },
  RS: { masc: "Gaúcho", fem: "Gaúcha" },
  RO: { masc: "Rondoniense", fem: "Rondoniense" },
  RR: { masc: "Roraimense", fem: "Roraimense" },
  SC: { masc: "Catarinense", fem: "Catarinense" },
  SP: { masc: "Paulista", fem: "Paulista" },
  SE: { masc: "Sergipano", fem: "Sergipana" },
  TO: { masc: "Tocantinense", fem: "Tocantinense" },
};

export function braUfGentilic(regionCode: string): BraUfGentilic | null {
  const uf = regionCode.includes("-")
    ? regionCode.slice(regionCode.indexOf("-") + 1).toUpperCase()
    : regionCode.toUpperCase();
  return BRA_UF_GENTILICS[uf] ?? null;
}

/** Titles for regional leagues/cups using gentilics when available. */
export function regionCompetitionTitles(
  countryCode: string,
  regionCode: string,
  regionName: string,
  regionShortName: string,
): {
  div: (serie: "A" | "B" | "C" | "D" | "E") => { name: string; shortName: string };
  cup: { name: string; shortName: string };
} {
  if (countryCode === "BRA") {
    const g = braUfGentilic(regionCode);
    if (g) {
      return {
        div: (serie) => ({
          name: `Campeonato ${g.masc} Série ${serie}`,
          shortName: `${g.masc} ${serie}`,
        }),
        cup: {
          name: `Copa ${g.fem}`,
          shortName: `Copa ${g.fem}`,
        },
      };
    }
  }

  return {
    div: (serie) => ({
      name: `${regionName} Série ${serie}`,
      shortName: `${regionShortName} ${serie}`,
    }),
    cup: {
      name: `Copa ${regionName}`,
      shortName: `Copa ${regionShortName}`,
    },
  };
}
