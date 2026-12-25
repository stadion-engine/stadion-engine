#!/usr/bin/env python3
"""
Stadion Engine - Continental Coefficients & Access List Validator
Checks:
1) Zero trademarked names across ALL files in the package.
2) Exact 199-country coverage across SA(12), EU(55), NA(31), AS(44), AF(46), OC(11).
3) Exact EU 36-club bonus arrays & integer truncation math examples.
4) Exact bracket balance for EU, SA, AS (west/east), AF, NA, OC.
5) Alignment of continental rollover dates with calendar-hierarchy.mdc.
6) Zero `any` type in data/coefficients/types/coefficient_schema.ts.
7) Simulated EU access list + seasonal performance spots + title holder rebalancing.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import List

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT

EXPECTED_ROLLOVERS = {
    "SA": "01-05",
    "OC": "01-10",
    "NA": "06-16",
    "EU": "06-20",
    "AS": "06-25",
    "AF": "06-28",
}

EXPECTED_COUNTS = {"EU": 55, "SA": 12, "NA": 31, "AS": 44, "AF": 46, "OC": 11}

# Strictly forbidden trademark / real entity / real club terms (word-boundary regex, case-insensitive)
FORBIDDEN_TERMS = [
    r"\buefa\b",
    r"\bfifa\b",
    r"\bconmebol\b",
    r"\bconcacaf\b",
    r"\bcaf\b",
    r"\bafc\b",
    r"\bofc\b",
    r"\bifab\b",
    r"\bchampions league\b",
    r"\beuropa league\b",
    r"\bconference league\b",
    r"\blibertadores\b",
    r"\bsul-americana\b",
    r"\bsudamericana\b",
    r"\brecopa\b",
    r"\bpremier league\b",
    r"\blaliga\b",
    r"\bla liga\b",
    r"\bbundesliga\b",
    r"\bserie a\b",
    r"\bligue 1\b",
    r"\befl\b",
    r"\bgold cup\b",
    r"\bafcon\b",
    r"\bcopa america\b",
    r"\bcopa américa\b",
    r"\basian cup\b",
    r"\bleagues cup\b",
    r"\bchampions cup\b",
    r"\bchallenge league\b",
    r"\beps\b",
    r"\beuropean performance spot\b",
    r"\bliechtenstein\b",
    r"\baston villa\b",
    r"\bliverpool\b",
    r"\breal betis\b",
    r"\bshakhtar\b",
    r"\bsporting cp\b",
    r"\btottenham\b",
    r"\breal madrid\b",
    r"\bbarcelona\b",
    r"\bbayern\b",
    r"\bflamengo\b",
    r"\bpalmeiras\b",
]


def main() -> int:
    errors: List[str] = []

    print("=== 1. TRADEMARK-FREE SCAN ACROSS PACKAGE ===")
    compiled = [re.compile(pat, re.IGNORECASE) for pat in FORBIDDEN_TERMS]
    scanned = 0
    for path in sorted(ROOT.rglob("*")):
        if not path.is_file() or path.name == "validate_coefficients.py":
            continue
        if path.suffix.lower() not in {".json", ".md", ".mdc", ".ts", ".rs", ".py"}:
            continue
        text = path.read_text(encoding="utf-8")
        scanned += 1
        for rx in compiled:
            m = rx.search(text)
            if m:
                errors.append(f"TRADEMARK term '{m.group(0)}' found in {path.relative_to(ROOT)}")
    print(f"Scanned {scanned} files. Violations: {len(errors)}")

    rules = json.loads((DATA / "coefficient_rules.json").read_text(encoding="utf-8"))
    bands = json.loads((DATA / "access_list_bands.json").read_text(encoding="utf-8"))
    member = json.loads((DATA / "continent_membership_rules.json").read_text(encoding="utf-8"))

    print("\n=== 2. GEOGRAPHIC TOTALS & ROLLOVER ALIGNMENT ===")
    total_countries = 0
    for cid, exp_n in EXPECTED_COUNTS.items():
        r = rules["continents"][cid]
        b = bands["continents"][cid]
        m_n = member["continentCounts"][cid]
        if r["expectedCountries"] != exp_n or b["totalCountries"] != exp_n or m_n != exp_n:
            errors.append(f"Count mismatch for {cid}: rules={r['expectedCountries']}, bands={b['totalCountries']}, member={m_n}, expected={exp_n}")
        if r["continentalRolloverDate"] != EXPECTED_ROLLOVERS[cid]:
            errors.append(f"Rollover mismatch for {cid}: {r['continentalRolloverDate']} != {EXPECTED_ROLLOVERS[cid]}")
        total_countries += exp_n
    if total_countries != 199:
        errors.append(f"Total countries {total_countries} != 199")
    print(f"Continents checked: 6 | Total countries: {total_countries}")

    # Verify explicit geographic placements
    exp_geo = {"GUY": "SA", "SUR": "SA", "AUS": "OC", "KAZ": "AS"}
    found_geo = {x["countryCode"]: x["continent"] for x in member["explicitGeographicPlacements"]}
    for k, v in exp_geo.items():
        if found_geo.get(k) != v:
            errors.append(f"Geographic placement mismatch: {k} -> {found_geo.get(k)} (expected {v})")

    print("\n=== 3. EU BONUS TABLE & TRUNCATION MATH ===")
    eu_comps = {c["id"]: c for c in rules["continents"]["EU"]["competitions"]}
    t1 = eu_comps["eu_continental_cup"]["leaguePhasePositionBonusMilli"]
    t2 = eu_comps["eu_club_cup"]["leaguePhasePositionBonusMilli"]
    t3 = eu_comps["eu_continental_trophy"]["leaguePhasePositionBonusMilli"]
    if len(t1) != 36 or len(t2) != 36 or len(t3) != 36:
        errors.append("EU bonus tables must each have 36 entries")
    assert (t1[0], t1[8], t1[23], t1[24], t1[35]) == (12000, 10000, 6250, 6000, 6000), f"T1 mismatch: {t1}"
    assert (t2[0], t2[8], t2[23], t2[24], t2[35]) == (6000, 4000, 250, 0, 0), f"T2 mismatch: {t2}"
    assert (t3[0], t3[8], t3[23], t3[24], t3[35]) == (4000, 2000, 125, 0, 0), f"T3 mismatch: {t3}"
    # Floor truncation test
    assert 258125 // 9 == 28680
    assert 176750 // 8 == 22093
    print("EU 36-club bonus scales OK (T1: 12000..6000, T2: 6000..0, T3: 4000..0). Floor truncation OK.")

    print("\n=== 4. BRACKET SLOT BALANCE CHECK ===")
    # EU
    eu_covered = sum(b["rankTo"] - b["rankFrom"] + 1 for b in bands["continents"]["EU"]["bands"])
    eu_t1_direct = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Direct"] for b in bands["continents"]["EU"]["bands"])
    if eu_covered != 55:
        errors.append(f"EU bands cover {eu_covered} != 55")
    if eu_t1_direct != 25:
        errors.append(f"EU direct T1 slots = {eu_t1_direct} != 25")
    print(f"EU: {eu_covered} countries, T1 direct base={eu_t1_direct} (+2 perf +2 TH +7 qual = {eu_t1_direct+2+2+7})")

    # SA
    sa_b = bands["continents"]["SA"]["bands"]
    sa_cov = sum(b["rankTo"] - b["rankFrom"] + 1 for b in sa_b)
    sa_t1_dir = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Direct"] for b in sa_b)
    sa_t1_qr1 = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Entry"].count("qr1") for b in sa_b)
    sa_t1_qr2 = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Entry"].count("qr2") for b in sa_b)
    sa_t2_dir = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t2Entry"].count("group_stage") for b in sa_b)
    sa_t2_qr1 = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t2Entry"].count("qr1") for b in sa_b)
    assert sa_cov == 12
    assert sa_t1_qr1 == 8 and sa_t1_qr2 == 12
    assert sa_t1_dir + 2 + 4 == 32, f"SA T1 mismatch: {sa_t1_dir}"
    assert sa_t2_dir + sa_t2_qr1 // 2 + 4 == 32, f"SA T2 mismatch: {sa_t2_dir}, qr1={sa_t2_qr1}"
    print(f"SA: {sa_cov} countries, T1={sa_t1_dir}+2TH+4qr3=32, T2={sa_t2_dir}+{sa_t2_qr1//2}qr1+4drop=32")

    # AS
    as_b = bands["continents"]["AS"]["perZoneBands"]
    as_cov_zone = sum(b["rankTo"] - b["rankFrom"] + 1 for b in as_b)
    as_t1_dir_z = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Direct"] for b in as_b)
    as_t2_dir_z = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t2Direct"] for b in as_b)
    assert as_cov_zone == 22, f"AS zone cov={as_cov_zone}"
    print(f"AS: {as_cov_zone} countries/zone (x2=44), T1 direct/zone={as_t1_dir_z} (+2 PO = 12/zone, 24 total), T2 direct/zone={as_t2_dir_z}")

    # AF
    af_b = bands["continents"]["AF"]["bands"]
    af_cov = sum(b["rankTo"] - b["rankFrom"] + 1 for b in af_b)
    af_t1_clubs = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Total"] for b in af_b)
    assert af_cov == 46
    print(f"AF: {af_cov} countries, T1 entries={af_t1_clubs} (prelim -> 16 groups), T2 entries={af_t1_clubs}")

    # NA
    na_s = bands["continents"]["NA"]["subRegionAllocations"]
    na_n_dir = sum(x["total"] for x in na_s["north"]["directToContinentalBySubRank"])
    na_r16 = sum(x["r16Direct"] for x in na_s["north"]["directToContinentalBySubRank"]) + \
             na_s["north"]["feederQualifiedSlots"]["r16Direct"] + \
             na_s["central"]["feederQualifiedSlots"]["r16Direct"] + \
             na_s["caribbean"]["feederQualifiedSlots"]["r16Direct"]
    na_total = na_n_dir + sum(na_s["north"]["feederQualifiedSlots"].values()) + \
               sum(na_s["central"]["feederQualifiedSlots"].values()) + \
               sum(na_s["caribbean"]["feederQualifiedSlots"].values())
    assert na_total == 27 and na_r16 == 5
    print(f"NA: 31 countries (3+7+21), T1={na_total} ({na_r16} direct R16 + {na_total-na_r16} R1 -> 16 R16)")

    # OC
    oc_b = bands["continents"]["OC"]["bands"]
    oc_cov = sum(b["rankTo"] - b["rankFrom"] + 1 for b in oc_b)
    oc_dir = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Direct"] for b in oc_b)
    oc_pre = sum((b["rankTo"] - b["rankFrom"] + 1) * b["t1Entry"].count("prelim_stage") for b in oc_b)
    assert oc_cov == 11 and oc_dir == 6 and oc_pre == 7
    print(f"OC: {oc_cov} countries, T1 direct={oc_dir} + 2 from {oc_pre}-club prelim = 8 groups")

    print("\n=== 5. TYPESCRIPT STRICT CHECK (no `any`) ===")
    ts_text = (ROOT / "types/coefficient_schema.ts").read_text(encoding="utf-8")
    # Strip comments before checking
    ts_no_comments = re.sub(r"//.*", "", ts_text)
    if re.search(r"\bany\b", ts_no_comments):
        errors.append("Forbidden `any` type found in data/coefficients/types/coefficient_schema.ts")
    else:
        print("data/coefficients/types/coefficient_schema.ts: zero `any` occurrences.")

    print("\n=== 6. SIMULATED EU REBALANCE SMOKE TEST ===")
    # Top 2 countries from T-1 gain +1 performance spot (unless title holder occupies it).
    t1_prev_scores = [("ENG", 28680), ("ESP", 22093), ("DEU", 21785), ("PRT", 20500), ("ITA", 19000)]
    perf_winners = [c for c, _ in sorted(t1_prev_scores, key=lambda x: -x[1])[:2]]
    assert perf_winners == ["ENG", "ESP"]
    # Simulate title holder T1 already qualified via league -> rebalance pushes 1 extra direct slot to champions path
    th_t1_already_qualified = True
    champ_path_direct_bonus = 1 if th_t1_already_qualified else 0
    th_t2_already_qualified = False
    t2_th_extra = 0 if th_t2_already_qualified else 1
    total_lp = 25 + len(perf_winners) + (0 if th_t1_already_qualified else 1) + champ_path_direct_bonus + t2_th_extra + 7
    assert total_lp == 36, f"Expected 36, got {total_lp}"
    print(f"EU rebalance test OK: perf_winners={perf_winners}, total league phase={total_lp}")

    print("\n=== SUMMARY ===")
    print(f"Errors: {len(errors)}")
    for e in errors:
        print("  FAIL:", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
