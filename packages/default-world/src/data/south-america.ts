// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  southAmericaDensityFor,
  type BrazilRelativeScale,
  brazilRelativeScaleFor,
} from "../geo/population-scale.js";
import {
  divisionSizeForTier,
  type NationalDivisionTier,
  type TierDensitySpec,
} from "../geo/tiers.js";
import type { CompetitionNameSpec, CountryPackDef, CultureId } from "../types.js";

type SaNationMeta = {
  code: string;
  name: string;
  shortName: string;
  fullName: string;
  culture: CultureId;
  startMonth?: number;
  endMonth?: number;
  cupStartMonth?: number;
  cupEndMonth?: number;
  /** Cup identity (names stay curated; division ladder is density-driven). */
  cup: CompetitionNameSpec;
  /** Optional hand-authored division labels (Brazil Séries). Others are generated. */
  divisions?: Partial<Record<`div${NationalDivisionTier}`, CompetitionNameSpec>>;
};

/**
 * Curated geographic division titles (no club/league trademarks).
 * Index 0 = top flight; further entries open only when density requires them.
 */
const SA_DIVISION_TITLES: Readonly<
  Record<string, readonly { name: string; shortName: string; code: string }[]>
> = {
  ARG: [
    { name: "Primera División Argentina", shortName: "Primera", code: "AR1" },
    { name: "Primera Nacional Argentina", shortName: "Nacional", code: "AR2" },
    { name: "Primera B Metropolitana", shortName: "Primera B", code: "AR3" },
    { name: "Primera C Argentina", shortName: "Primera C", code: "AR4" },
  ],
  COL: [
    { name: "Primera A de Colombia", shortName: "Primera A", code: "CO1" },
    { name: "Primera B de Colombia", shortName: "Primera B", code: "CO2" },
    { name: "Primera C de Colombia", shortName: "Primera C", code: "CO3" },
    { name: "Primera D de Colombia", shortName: "Primera D", code: "CO4" },
  ],
  CHI: [
    { name: "Primera División de Chile", shortName: "Primera", code: "CL1" },
    { name: "Primera B de Chile", shortName: "Primera B", code: "CL2" },
    { name: "Segunda División de Chile", shortName: "Segunda", code: "CL3" },
  ],
  URU: [
    { name: "Primera División Uruguaya", shortName: "Primera", code: "UY1" },
    { name: "Segunda División Uruguaya", shortName: "Segunda", code: "UY2" },
    { name: "Primera C Uruguaya", shortName: "Primera C", code: "UY3" },
  ],
  ECU: [
    { name: "Primera División del Ecuador", shortName: "Primera", code: "EC1" },
    { name: "Segunda División del Ecuador", shortName: "Segunda", code: "EC2" },
    { name: "Segunda Categoría del Ecuador", shortName: "Segunda", code: "EC3" },
  ],
  PAR: [
    { name: "Primera División Paraguaya", shortName: "Primera", code: "PY1" },
    { name: "División Intermedia Paraguaya", shortName: "Intermedia", code: "PY2" },
    { name: "Primera B Paraguaya", shortName: "Primera B", code: "PY3" },
  ],
  PER: [
    { name: "Liga 1 del Perú", shortName: "Liga 1", code: "PE1" },
    { name: "Liga 2 del Perú", shortName: "Liga 2", code: "PE2" },
    { name: "Liga 3 del Perú", shortName: "Liga 3", code: "PE3" },
  ],
  BOL: [
    { name: "División Profesional de Bolivia", shortName: "Profesional", code: "BO1" },
    { name: "Nacional B de Bolivia", shortName: "Nacional B", code: "BO2" },
    { name: "Primera A de Bolivia", shortName: "Primera A", code: "BO3" },
  ],
  VEN: [
    { name: "Primera División Venezolana", shortName: "Primera", code: "VE1" },
    { name: "Segunda División Venezolana", shortName: "Segunda", code: "VE2" },
    { name: "Tercera División Venezolana", shortName: "Tercera", code: "VE3" },
  ],
  GUY: [
    { name: "Guyana First Division", shortName: "Div. 1", code: "GY1" },
    { name: "Guyana Second Division", shortName: "Div. 2", code: "GY2" },
    { name: "Guyana Third Division", shortName: "Div. 3", code: "GY3" },
  ],
  SUR: [
    { name: "Suriname First Division", shortName: "Div. 1", code: "SR1" },
    { name: "Suriname Second Division", shortName: "Div. 2", code: "SR2" },
    { name: "Suriname Third Division", shortName: "Div. 3", code: "SR3" },
  ],
};

const HISPANIC_FALLBACK = [
  { full: "Primera División", short: "Primera" },
  { full: "Segunda División", short: "Segunda" },
  { full: "Tercera División", short: "Tercera" },
  { full: "Cuarta División", short: "Cuarta" },
  { full: "Quinta División", short: "Quinta" },
  { full: "Sexta División", short: "Sexta" },
] as const;

function fallbackDivision(
  culture: CultureId,
  code: string,
  countryLabel: string,
  tier: NationalDivisionTier,
): CompetitionNameSpec {
  const lower = code.toLowerCase();
  const prefix = code.slice(0, 2);
  if (culture === "english") {
    const labels = [
      ["First Division", "Div. 1"],
      ["Second Division", "Div. 2"],
      ["Third Division", "Div. 3"],
      ["Fourth Division", "Div. 4"],
      ["Fifth Division", "Div. 5"],
      ["Regional League", "Regional"],
    ] as const;
    const [name, shortName] = labels[tier - 1] ?? labels[5]!;
    return {
      id: `${lower}_div_${tier}`,
      name: `${countryLabel} ${name}`,
      shortName,
      code: `${prefix}${tier}`,
    };
  }
  if (culture === "dutch") {
    const labels = [
      ["First Division", "Div. 1"],
      ["Second Division", "Div. 2"],
      ["Third Division", "Div. 3"],
      ["Fourth Division", "Div. 4"],
      ["Fifth Division", "Div. 5"],
      ["Sixth Division", "Div. 6"],
    ] as const;
    const [name, shortName] = labels[tier - 1] ?? labels[5]!;
    return {
      id: `${lower}_div_${tier}`,
      name: `${countryLabel} ${name}`,
      shortName,
      code: `${prefix}${tier}`,
    };
  }
  const fb = HISPANIC_FALLBACK[tier - 1] ?? HISPANIC_FALLBACK[5]!;
  return {
    id: `${lower}_div_${tier}`,
    name: `${fb.full} de ${countryLabel}`,
    shortName: fb.short,
    code: `${prefix}${tier}`,
  };
}

function divisionTitleFor(
  culture: CultureId,
  code: string,
  countryLabel: string,
  tier: NationalDivisionTier,
): CompetitionNameSpec {
  const curated = SA_DIVISION_TITLES[code]?.[tier - 1];
  if (curated) {
    return {
      id: `${code.toLowerCase()}_div_${tier}`,
      name: curated.name,
      shortName: curated.shortName,
      code: curated.code,
    };
  }
  return fallbackDivision(culture, code, countryLabel, tier);
}

/** Build div1…divN from Brazil-coefficient density for a South American nation. */
export function saDivisionsFromDensity(
  meta: Pick<SaNationMeta, "code" | "name" | "shortName" | "culture" | "divisions">,
  density: TierDensitySpec,
): Pick<CountryPackDef, "div1" | "div2" | "div3" | "div4" | "div5" | "div6"> {
  const countryLabel =
    meta.code === "COL"
      ? "Colombia"
      : meta.code === "PAR"
        ? "Paraguay"
        : meta.code === "URU"
          ? "Uruguay"
          : meta.code === "ECU"
            ? "Ecuador"
            : meta.code === "BOL"
              ? "Bolivia"
              : meta.code === "PER"
                ? "Perú"
                : meta.code === "GUY"
                  ? "Guyana"
                  : meta.name;

  const out: Partial<Record<`div${NationalDivisionTier}`, CompetitionNameSpec>> = {};
  for (const tier of [1, 2, 3, 4, 5, 6] as const) {
    if (divisionSizeForTier(density, tier) <= 0) continue;
    const key = `div${tier}` as const;
    out[key] =
      meta.divisions?.[key] ?? divisionTitleFor(meta.culture, meta.code, countryLabel, tier);
  }
  if (!out.div1) {
    throw new Error(`SA density for ${meta.code} opened no Div. 1`);
  }
  return {
    div1: out.div1,
    ...(out.div2 ? { div2: out.div2 } : {}),
    ...(out.div3 ? { div3: out.div3 } : {}),
    ...(out.div4 ? { div4: out.div4 } : {}),
    ...(out.div5 ? { div5: out.div5 } : {}),
    ...(out.div6 ? { div6: out.div6 } : {}),
  };
}

function saNation(meta: SaNationMeta): CountryPackDef {
  const density = southAmericaDensityFor(meta.code);
  if (!density) {
    throw new Error(`Missing SA density for ${meta.code}`);
  }
  const divisions = saDivisionsFromDensity(meta, density);
  return {
    code: meta.code,
    name: meta.name,
    shortName: meta.shortName,
    fullName: meta.fullName,
    continent: "SA",
    culture: meta.culture,
    calendarType: "calendar_year",
    startMonth: meta.startMonth ?? 2,
    endMonth: meta.endMonth ?? 11,
    cupStartMonth: meta.cupStartMonth ?? 3,
    cupEndMonth: meta.cupEndMonth ?? 11,
    ...divisions,
    cup: meta.cup,
    ...(density.promotionSlots > 0 ? { promotionSlots: density.promotionSlots } : {}),
    continentalSlots: density.continentalSlots,
    // City-clubs are filled by buildCountryPack from seed cities + density sizes.
    clubs: [],
  };
}

const SA_PYRAMID_CODES = [
  "BRA",
  "COL",
  "ARG",
  "PER",
  "VEN",
  "CHI",
  "ECU",
  "BOL",
  "PAR",
  "URU",
  "GUY",
  "SUR",
] as const;

/** Snapshot of SA pyramid sizing vs Brazil (for tooling / docs). */
export function southAmericaPyramidTable(): BrazilRelativeScale[] {
  return SA_PYRAMID_CODES.map((code) => brazilRelativeScaleFor(code)!);
}

/**
 * South America curated nation packs.
 * Division ladders are created from the Brazil population coefficient.
 */
export const SOUTH_AMERICA_COUNTRIES: readonly CountryPackDef[] = [
  saNation({
    code: "BRA",
    name: "Brasil",
    shortName: "Brasil",
    fullName: "República Federativa do Brasil",
    culture: "lusophone",
    startMonth: 1,
    endMonth: 11,
    cupStartMonth: 1,
    cupEndMonth: 11,
    cup: {
      id: "bra_copa",
      name: "Copa Nacional do Brasil",
      shortName: "Copa Nacional",
      code: "TBR",
    },
    divisions: {
      div1: {
        id: "bra_serie_a",
        name: "Série A do Brasil",
        shortName: "Série A",
        code: "BRA",
      },
      div2: {
        id: "bra_serie_b",
        name: "Série B do Brasil",
        shortName: "Série B",
        code: "BRB",
      },
      div3: {
        id: "bra_serie_c",
        name: "Série C do Brasil",
        shortName: "Série C",
        code: "BRC",
      },
      div4: {
        id: "bra_serie_d",
        name: "Série D do Brasil",
        shortName: "Série D",
        code: "BRD",
      },
      div5: {
        id: "bra_serie_e",
        name: "Série E do Brasil",
        shortName: "Série E",
        code: "BRE",
      },
      div6: {
        id: "bra_serie_f",
        name: "Série F do Brasil",
        shortName: "Série F",
        code: "BRF",
      },
    },
  }),
  saNation({
    code: "ARG",
    name: "Argentina",
    shortName: "Argentina",
    fullName: "República Argentina",
    culture: "hispanic_latam",
    cupStartMonth: 3,
    cupEndMonth: 11,
    cup: {
      id: "arg_copa",
      name: "Copa de la República Argentina",
      shortName: "Copa Argentina",
      code: "CAR",
    },
  }),
  saNation({
    code: "COL",
    name: "Colômbia",
    shortName: "Colômbia",
    fullName: "República de Colombia",
    culture: "hispanic_latam",
    cupStartMonth: 3,
    cupEndMonth: 11,
    cup: { id: "col_copa", name: "Copa de Colombia", shortName: "Copa Colombia", code: "CCO" },
  }),
  saNation({
    code: "CHI",
    name: "Chile",
    shortName: "Chile",
    fullName: "República de Chile",
    culture: "hispanic_latam",
    cupStartMonth: 3,
    cupEndMonth: 11,
    cup: { id: "chi_copa", name: "Copa de Chile", shortName: "Copa Chile", code: "CCL" },
  }),
  saNation({
    code: "URU",
    name: "Uruguai",
    shortName: "Uruguai",
    fullName: "República Oriental del Uruguay",
    culture: "hispanic_latam",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: {
      id: "uru_copa",
      name: "Copa Oriental del Uruguay",
      shortName: "Copa Uruguay",
      code: "CUY",
    },
  }),
  saNation({
    code: "ECU",
    name: "Equador",
    shortName: "Equador",
    fullName: "República del Ecuador",
    culture: "hispanic_latam",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: { id: "ecu_copa", name: "Copa del Ecuador", shortName: "Copa Ecuador", code: "CEC" },
  }),
  saNation({
    code: "PAR",
    name: "Paraguai",
    shortName: "Paraguai",
    fullName: "República del Paraguay",
    culture: "hispanic_latam",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: { id: "par_copa", name: "Copa del Paraguay", shortName: "Copa Paraguay", code: "CPY" },
  }),
  saNation({
    code: "PER",
    name: "Peru",
    shortName: "Peru",
    fullName: "República del Perú",
    culture: "hispanic_latam",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: { id: "per_copa", name: "Copa del Perú", shortName: "Copa Perú", code: "CPE" },
  }),
  saNation({
    code: "BOL",
    name: "Bolívia",
    shortName: "Bolívia",
    fullName: "Estado Plurinacional de Bolivia",
    culture: "hispanic_latam",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: { id: "bol_copa", name: "Copa de Bolivia", shortName: "Copa Bolivia", code: "CBO" },
  }),
  saNation({
    code: "VEN",
    name: "Venezuela",
    shortName: "Venezuela",
    fullName: "República Bolivariana de Venezuela",
    culture: "hispanic_latam",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: { id: "ven_copa", name: "Copa de Venezuela", shortName: "Copa Venezuela", code: "CVE" },
  }),
  saNation({
    code: "GUY",
    name: "Guiana",
    shortName: "Guiana",
    fullName: "Co-operative Republic of Guyana",
    culture: "english",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: { id: "guy_copa", name: "Guyana National Cup", shortName: "Guyana Cup", code: "CGY" },
  }),
  saNation({
    code: "SUR",
    name: "Suriname",
    shortName: "Suriname",
    fullName: "Republiek Suriname",
    culture: "dutch",
    cupStartMonth: 4,
    cupEndMonth: 10,
    cup: {
      id: "sur_copa",
      name: "Copa Nacional do Suriname",
      shortName: "Suriname Cup",
      code: "CSR",
    },
  }),
];
