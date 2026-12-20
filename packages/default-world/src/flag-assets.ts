// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackCrestAsset } from "@stadion-engine/data";
import { BRA_UF_CODES } from "./geo/admin1.js";

const BRA_UF_SET = new Set(Object.values(BRA_UF_CODES));

/** FIFA / atlas nation code → public flag URL served by the desktop app. */
const NATION_FLAG_SRC: Readonly<Record<string, string>> = {
  AFG: "/flags/countries/af.svg",
  ALB: "/flags/countries/al.svg",
  ALG: "/flags/countries/dz.svg",
  AND: "/flags/countries/ad.svg",
  ANG: "/flags/countries/ao.svg",
  ARG: "/flags/countries/ar.svg",
  ARM: "/flags/countries/am.svg",
  ATG: "/flags/countries/ag.svg",
  AUS: "/flags/countries/au.svg",
  AUT: "/flags/countries/at.svg",
  AZE: "/flags/countries/az.svg",
  BAH: "/flags/countries/bs.svg",
  BAN: "/flags/countries/bd.svg",
  BDI: "/flags/countries/bi.svg",
  BEL: "/flags/countries/be.svg",
  BEN: "/flags/countries/bj.svg",
  BFA: "/flags/countries/bf.svg",
  BHR: "/flags/countries/bh.svg",
  BIH: "/flags/countries/ba.svg",
  BLR: "/flags/countries/by.svg",
  BLZ: "/flags/countries/bz.svg",
  BOL: "/flags/countries/bo.svg",
  BOT: "/flags/countries/bw.svg",
  BRA: "/flags/countries/br.svg",
  BRB: "/flags/countries/bb.svg",
  BRU: "/flags/countries/bn.svg",
  BTN: "/flags/countries/bt.svg",
  BUL: "/flags/countries/bg.svg",
  CAF: "/flags/countries/cf.svg",
  CAM: "/flags/countries/kh.svg",
  CAN: "/flags/countries/ca.svg",
  CGO: "/flags/countries/cg.svg",
  CHA: "/flags/countries/td.svg",
  CHI: "/flags/countries/cl.svg",
  CHN: "/flags/countries/cn.svg",
  CIV: "/flags/countries/ci.svg",
  CMR: "/flags/countries/cm.svg",
  COD: "/flags/countries/cd.svg",
  COL: "/flags/countries/co.svg",
  COM: "/flags/countries/km.svg",
  CPV: "/flags/countries/cv.svg",
  CRC: "/flags/countries/cr.svg",
  CRO: "/flags/countries/hr.svg",
  CUB: "/flags/countries/cu.svg",
  CYP: "/flags/countries/cy.svg",
  CZE: "/flags/countries/cz.svg",
  DEN: "/flags/countries/dk.svg",
  DJI: "/flags/countries/dj.svg",
  DMA: "/flags/countries/dm.svg",
  DOM: "/flags/countries/do.svg",
  ECU: "/flags/countries/ec.svg",
  EGY: "/flags/countries/eg.svg",
  ENG: "/flags/subdivisions/gb/gb-eng.svg",
  EQG: "/flags/countries/gq.svg",
  ERI: "/flags/countries/er.svg",
  ESP: "/flags/countries/es.svg",
  EST: "/flags/countries/ee.svg",
  ETH: "/flags/countries/et.svg",
  FIJ: "/flags/countries/fj.svg",
  FIN: "/flags/countries/fi.svg",
  FRA: "/flags/countries/fr.svg",
  FSM: "/flags/countries/fm.svg",
  GAB: "/flags/countries/ga.svg",
  GAM: "/flags/countries/gm.svg",
  GEO: "/flags/countries/ge.svg",
  GER: "/flags/countries/de.svg",
  GHA: "/flags/countries/gh.svg",
  GNB: "/flags/countries/gw.svg",
  GRE: "/flags/countries/gr.svg",
  GRN: "/flags/countries/gd.svg",
  GUA: "/flags/countries/gt.svg",
  GUI: "/flags/countries/gn.svg",
  GUY: "/flags/countries/gy.svg",
  HAI: "/flags/countries/ht.svg",
  HON: "/flags/countries/hn.svg",
  HUN: "/flags/countries/hu.svg",
  IDN: "/flags/countries/id.svg",
  IND: "/flags/countries/in.svg",
  IRL: "/flags/countries/ie.svg",
  IRN: "/flags/countries/ir.svg",
  IRQ: "/flags/countries/iq.svg",
  ISL: "/flags/countries/is.svg",
  ISR: "/flags/countries/il.svg",
  ITA: "/flags/countries/it.svg",
  JAM: "/flags/countries/jm.svg",
  JOR: "/flags/countries/jo.svg",
  JPN: "/flags/countries/jp.svg",
  KAZ: "/flags/countries/kz.svg",
  KEN: "/flags/countries/ke.svg",
  KGZ: "/flags/countries/kg.svg",
  KIR: "/flags/countries/ki.svg",
  KOR: "/flags/countries/kr.svg",
  KOS: "/flags/countries/xk.svg",
  KSA: "/flags/countries/sa.svg",
  KUW: "/flags/countries/kw.svg",
  LAO: "/flags/countries/la.svg",
  LBN: "/flags/countries/lb.svg",
  LBR: "/flags/countries/lr.svg",
  LBY: "/flags/countries/ly.svg",
  LCA: "/flags/countries/lc.svg",
  LES: "/flags/countries/ls.svg",
  LIE: "/flags/countries/li.svg",
  LTU: "/flags/countries/lt.svg",
  LUX: "/flags/countries/lu.svg",
  LVA: "/flags/countries/lv.svg",
  MAD: "/flags/countries/mg.svg",
  MAR: "/flags/countries/ma.svg",
  MAS: "/flags/countries/my.svg",
  MCO: "/flags/countries/mc.svg",
  MDA: "/flags/countries/md.svg",
  MDV: "/flags/countries/mv.svg",
  MEX: "/flags/countries/mx.svg",
  MHL: "/flags/countries/mh.svg",
  MKD: "/flags/countries/mk.svg",
  MLI: "/flags/countries/ml.svg",
  MLT: "/flags/countries/mt.svg",
  MNE: "/flags/countries/me.svg",
  MNG: "/flags/countries/mn.svg",
  MOZ: "/flags/countries/mz.svg",
  MRI: "/flags/countries/mu.svg",
  MTN: "/flags/countries/mr.svg",
  MWI: "/flags/countries/mw.svg",
  MYA: "/flags/countries/mm.svg",
  NAM: "/flags/countries/na.svg",
  NCA: "/flags/countries/ni.svg",
  NED: "/flags/countries/nl.svg",
  NEP: "/flags/countries/np.svg",
  NGA: "/flags/countries/ng.svg",
  NIG: "/flags/countries/ne.svg",
  NIR: "/flags/subdivisions/gb/gb-nir.svg",
  NOR: "/flags/countries/no.svg",
  NRU: "/flags/countries/nr.svg",
  NZL: "/flags/countries/nz.svg",
  OMA: "/flags/countries/om.svg",
  PAK: "/flags/countries/pk.svg",
  PAN: "/flags/countries/pa.svg",
  PAR: "/flags/countries/py.svg",
  PER: "/flags/countries/pe.svg",
  PHI: "/flags/countries/ph.svg",
  PLE: "/flags/countries/ps.svg",
  PLW: "/flags/countries/pw.svg",
  PNG: "/flags/countries/pg.svg",
  POL: "/flags/countries/pl.svg",
  POR: "/flags/countries/pt.svg",
  PRK: "/flags/countries/kp.svg",
  QAT: "/flags/countries/qa.svg",
  ROU: "/flags/countries/ro.svg",
  RSA: "/flags/countries/za.svg",
  RUS: "/flags/countries/ru.svg",
  RWA: "/flags/countries/rw.svg",
  SAM: "/flags/countries/ws.svg",
  SCO: "/flags/subdivisions/gb/gb-sct.svg",
  SEN: "/flags/countries/sn.svg",
  SEY: "/flags/countries/sc.svg",
  SGP: "/flags/countries/sg.svg",
  SKN: "/flags/countries/kn.svg",
  SLE: "/flags/countries/sl.svg",
  SLV: "/flags/countries/sv.svg",
  SMR: "/flags/countries/sm.svg",
  SOL: "/flags/countries/sb.svg",
  SOM: "/flags/countries/so.svg",
  SRB: "/flags/countries/rs.svg",
  SRI: "/flags/countries/lk.svg",
  SSD: "/flags/countries/ss.svg",
  STP: "/flags/countries/st.svg",
  SUD: "/flags/countries/sd.svg",
  SUI: "/flags/countries/ch.svg",
  SUR: "/flags/countries/sr.svg",
  SVK: "/flags/countries/sk.svg",
  SVN: "/flags/countries/si.svg",
  SWE: "/flags/countries/se.svg",
  SWZ: "/flags/countries/sz.svg",
  SYR: "/flags/countries/sy.svg",
  TAN: "/flags/countries/tz.svg",
  TGA: "/flags/countries/to.svg",
  THA: "/flags/countries/th.svg",
  TJK: "/flags/countries/tj.svg",
  TKM: "/flags/countries/tm.svg",
  TLS: "/flags/countries/tl.svg",
  TOG: "/flags/countries/tg.svg",
  TPE: "/flags/countries/tw.svg",
  TRI: "/flags/countries/tt.svg",
  TUN: "/flags/countries/tn.svg",
  TUR: "/flags/countries/tr.svg",
  TUV: "/flags/countries/tv.svg",
  UAE: "/flags/countries/ae.svg",
  UGA: "/flags/countries/ug.svg",
  UKR: "/flags/countries/ua.svg",
  URU: "/flags/countries/uy.svg",
  USA: "/flags/countries/us.svg",
  UZB: "/flags/countries/uz.svg",
  VAN: "/flags/countries/vu.svg",
  VEN: "/flags/countries/ve.svg",
  VIE: "/flags/countries/vn.svg",
  VIN: "/flags/countries/vc.svg",
  WAL: "/flags/subdivisions/gb/gb-wls.svg",
  YEM: "/flags/countries/ye.svg",
  ZAM: "/flags/countries/zm.svg",
  ZIM: "/flags/countries/zw.svg",
};

const ISO2_FLAG_SRC: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(NATION_FLAG_SRC)
    .filter((src) => src.startsWith("/flags/countries/"))
    .map((src) => {
      const iso2 = src.slice("/flags/countries/".length, -".svg".length).toUpperCase();
      return [iso2, src];
    }),
);

/** US state postal code or curated region slug → flag file stem. */
const USA_REGION_TO_USPS: Readonly<Record<string, string>> = {
  NEWY: "ny",
  NY: "ny",
  CALI: "ca",
  CA: "ca",
  ILLI: "il",
  IL: "il",
  FLOR: "fl",
  FL: "fl",
  TEXA: "tx",
  TX: "tx",
  WASH: "wa",
  WA: "wa",
  MASS: "ma",
  MA: "ma",
  GEOR: "ga",
  GA: "ga",
  PENN: "pa",
  PA: "pa",
  MINN: "mn",
  MN: "mn",
  NORT: "nc",
  NC: "nc",
  TENN: "tn",
  TN: "tn",
  COLO: "co",
  CO: "co",
  UTAH: "ut",
  UT: "ut",
  ARIZ: "az",
  AZ: "az",
  NEVA: "nv",
  NV: "nv",
  OHIO: "oh",
  OH: "oh",
  MICH: "mi",
  MI: "mi",
  OREG: "or",
  OR: "or",
  MISS: "mo",
  MO: "mo",
};

function braUfFromKey(upper: string): string | null {
  if (BRA_UF_SET.has(upper)) return upper;
  const scoped = /^BRA-([A-Z]{2})\b/.exec(upper);
  if (scoped?.[1] && BRA_UF_SET.has(scoped[1])) return scoped[1];
  return null;
}

function usaUspsFromKey(upper: string): string | null {
  const scoped = /^USA-([A-Z0-9]+)\b/.exec(upper);
  const key = scoped?.[1] ?? (upper.length === 2 ? upper : null);
  if (!key) return null;
  return USA_REGION_TO_USPS[key] ?? null;
}

/** Public URL for a nation, Brazilian UF, or mapped US state flag. */
export function flagSrcForCode(code: string): string | null {
  const upper = code.trim().toUpperCase();
  if (!upper) return null;

  const uf = braUfFromKey(upper);
  if (uf) return `/flags/states/br-${uf.toLowerCase()}.svg`;

  const nation = NATION_FLAG_SRC[upper];
  if (nation) return nation;

  if (upper.length === 2) {
    const iso = ISO2_FLAG_SRC[upper];
    if (iso) return iso;
  }

  const usps = usaUspsFromKey(upper);
  if (usps) return `/flags/subdivisions/us/us-${usps}.svg`;

  return null;
}

/** Image crest/flag asset when a shipped SVG exists for this code. */
export function flagAssetForCode(code: string): DataPackCrestAsset | null {
  const src = flagSrcForCode(code);
  return src ? { kind: "image", src } : null;
}
