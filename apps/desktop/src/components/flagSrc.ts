// SPDX-License-Identifier: AGPL-3.0-or-later

const BRA_STATE_FILES: Readonly<Record<string, string>> = {
  ac: "BRA_acre",
  al: "BRA_alagoas",
  am: "BRA_amazonas",
  ap: "BRA_amapa",
  ba: "BRA_bahia",
  ce: "BRA_ceara",
  df: "BRA_federal-district",
  es: "BRA_espirito-santo",
  go: "BRA_goias",
  ma: "BRA_maranhao",
  mg: "BRA_minas-gerais",
  ms: "BRA_mato-grosso-do-sul",
  mt: "BRA_mato-grosso",
  pa: "BRA_para",
  pb: "BRA_paraiba",
  pe: "BRA_pernambuco",
  pi: "BRA_piaui",
  pr: "BRA_parana",
  rj: "BRA_rio-de-janeiro",
  rn: "BRA_rio-grande-do-norte",
  ro: "BRA_rondonia",
  rr: "BRA_roraima",
  rs: "BRA_rio-grande-do-sul",
  sc: "BRA_santa-catarina",
  se: "BRA_sergipe",
  sp: "BRA_sao-paulo",
  to: "BRA_tocantins",
};

const USA_STATE_FILES: Readonly<Record<string, string>> = {
  ak: "alaska",
  al: "alabama",
  ar: "arkansas",
  az: "arizona",
  ca: "california",
  co: "colorado",
  ct: "connecticut",
  de: "delaware",
  fl: "florida",
  ga: "georgia",
  hi: "hawaii",
  ia: "iowa",
  id: "idaho",
  il: "illinois",
  in: "indiana",
  ks: "kansas",
  ky: "kentucky",
  la: "louisiana",
  ma: "massachusetts",
  md: "maryland",
  me: "maine",
  mi: "michigan",
  mn: "minnesota",
  mo: "missouri",
  ms: "mississippi",
  mt: "montana",
  nc: "north-carolina",
  nd: "north-dakota",
  ne: "nebraska",
  nh: "new-hampshire",
  nj: "new-jersey",
  nm: "new-mexico",
  nv: "nevada",
  ny: "new-york",
  oh: "ohio",
  ok: "oklahoma",
  or: "oregon",
  pa: "pennsylvania",
  ri: "rhode-island",
  sc: "south-carolina",
  sd: "south-dakota",
  tn: "tennessee",
  tx: "texas",
  ut: "utah",
  va: "virginia",
  vt: "vermont",
  wa: "washington",
  wi: "wisconsin",
  wv: "west-virginia",
  wy: "wyoming",
};

const GB_NATION_FILES: Readonly<Record<string, string>> = {
  eng: "eng",
  sct: "sco",
  wls: "wal",
  nir: "nir",
};

/** Maps flag URLs from the previous folder layout and file format to the current one. */
export function currentFlagSrc(src: string): string {
  const brazil = /^\/flags\/states\/br-([a-z]{2})\.(?:svg|webp)$/.exec(src);
  if (brazil?.[1] && BRA_STATE_FILES[brazil[1]]) {
    return `/flags/regions/BRA/${BRA_STATE_FILES[brazil[1]]}.webp`;
  }
  const usa = /^\/flags\/subdivisions\/us\/us-([a-z]{2})\.(?:svg|webp)$/.exec(src);
  if (usa?.[1] && USA_STATE_FILES[usa[1]]) {
    return `/flags/regions/USA/USA_${USA_STATE_FILES[usa[1]]}.webp`;
  }
  const gb = /^\/flags\/subdivisions\/gb\/gb-([a-z]{3})\.(?:svg|webp)$/.exec(src);
  if (gb?.[1] && GB_NATION_FILES[gb[1]]) {
    return `/flags/countries/${GB_NATION_FILES[gb[1]]}.webp`;
  }
  if (/^\/flags\/(?:countries|regions)\//.test(src) && src.endsWith(".svg")) {
    return `${src.slice(0, -".svg".length)}.webp`;
  }
  if (src.startsWith("/competitions/") && src.endsWith(".png")) {
    return `${src.slice(0, -".png".length)}.webp`;
  }
  return src;
}
