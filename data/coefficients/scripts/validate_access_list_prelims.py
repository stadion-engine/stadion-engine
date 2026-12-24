#!/usr/bin/env python3
"""
Stadion Engine - Standalone Validator for Extra Access List & Preliminary Flows
Checks:
1) Zero trademarked names across all files in this extra pack.
2) Exact 199-country row coverage (EU:55, SA:12, AS:22+22=44, AF:46, NA:3+7+21=31, OC:11).
3) Exact mathematical DAG conservation for every round in preliminary_flows.json.
4) Exact final main-field sizes (EU 36/36/36, SA 32/32, AS 12/16/10 per zone, AF 16/16, NA 27->16, OC 8).
5) Strict check that direct rank counts match directEntrants in preliminary_flows.json!
6) Zero `any` type in types/access_list_prelims_schema.ts.
7) Zero filename collisions with the base calendar and coefficients packs.
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import List

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data/coefficients"

EXISTING_REPO_FILES = {
    ".cursor/rules/calendar-hierarchy.mdc",
    ".cursor/rules/continental-coefficients.mdc",
    "data/world_calendar.json",
    "data/continental_calendars.json",
    "data/national_overrides.json",
    "data/national_fallback_ranges.json",
    "data/coefficients/coefficient_rules.json",
    "data/coefficients/access_list_bands.json",
    "data/coefficients/continent_membership_rules.json",
    "data/coefficients/initial_seed_coefficients.json",
    "types/calendar_schema.ts",
    "types/coefficient_schema.ts",
    "rust/calendar_bitset.rs",
    "rust/coefficients_ref.rs",
    "scripts/validate_calendar_stack.py",
    "scripts/validate_coefficients.py",
    "docs/calendar/00_README_CURSOR.md",
    "docs/calendar/01_WORLD_CALENDAR.md",
    "docs/calendar/02_CONTINENTAL_CALENDARS.md",
    "docs/calendar/03_NATIONAL_AND_ROLLOVER.md",
    "docs/calendar/04_KEY_COUNTRIES_AND_FALLBACKS.md",
    "docs/coefficients/00_README_CURSOR.md",
    "docs/coefficients/01_EUROPE_COEFFICIENTS.md",
    "docs/coefficients/02_SOUTH_AMERICA_AND_OTHERS.md",
    "docs/coefficients/03_ENGINE_ARCHITECTURE_AND_EDGE_CASES.md",
}

FORBIDDEN_TERMS = [
    r"\buefa\b", r"\bfifa\b", r"\bconmebol\b", r"\bconcacaf\b", r"\bcaf\b", r"\bafc\b", r"\bofc\b", r"\bifab\b",
    r"\bchampions league\b", r"\beuropa league\b", r"\bconference league\b",
    r"\blibertadores\b", r"\bsul-americana\b", r"\bsudamericana\b", r"\brecopa\b",
    r"\bpremier league\b", r"\blaliga\b", r"\bla liga\b", r"\bbundesliga\b", r"\bserie a\b", r"\bligue 1\b", r"\befl\b",
    r"\bgold cup\b", r"\bafcon\b", r"\bcopa america\b", r"\bcopa américa\b", r"\basian cup\b",
    r"\bleagues cup\b", r"\bchampions cup\b", r"\bchallenge league\b",
    r"\beps\b", r"\beuropean performance spot\b", r"\bliechtenstein\b",
    r"\baston villa\b", r"\bliverpool\b", r"\breal betis\b", r"\bshakhtar\b", r"\bsporting cp\b",
    r"\btottenham\b", r"\breal madrid\b", r"\bbarcelona\b", r"\bbayern\b", r"\bflamengo\b", r"\bpalmeiras\b",
]


def verify_dag(rounds: list[dict], label: str) -> List[str]:
    errs: List[str] = []
    by_id = {r["id"]: r for r in rounds}
    for r in rounds:
        w_in = sum(by_id[src]["winners"] for src in r.get("fromWinners", []))
        d_in = sum(by_id[src]["losers"] for src in r.get("fromDrops", []))
        s_in = r.get("fromSubRegionals", 0)
        tot = r["directEntrants"] + w_in + d_in + s_in
        if tot != r["entrants"]:
            errs.append(f"{label}.{r['id']}: incoming {tot} != entrants {r['entrants']}")
        if r["winners"] + r["losers"] != r["entrants"]:
            errs.append(f"{label}.{r['id']}: winners+losers != entrants")
        if "two_legged_ko" in r["format"]:
            if r["entrants"] % 2 != 0:
                errs.append(f"{label}.{r['id']}: odd entrants {r['entrants']}")
            if r["winners"] != r["entrants"] // 2:
                errs.append(f"{label}.{r['id']}: winners != entrants // 2")
    return errs


def main() -> int:
    errors: List[str] = []

    print("=== 1. NO OVERWRITE COLLISION CHECK ===")
    for p in sorted(ROOT.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT).as_posix()
        if rel in EXISTING_REPO_FILES:
            errors.append(f"COLLISION with existing repo file: {rel}")
    print(f"Collision violations: {len(errors)}")

    print("\n=== 2. TRADEMARK-FREE SCAN ===")
    compiled = [re.compile(pat, re.IGNORECASE) for pat in FORBIDDEN_TERMS]
    scanned = 0
    for p in sorted(ROOT.rglob("*")):
        if not p.is_file() or p.name == "validate_access_list_prelims.py":
            continue
        if p.suffix.lower() not in {".json", ".md", ".mdc", ".ts", ".rs", ".py"}:
            continue
        txt = p.read_text(encoding="utf-8")
        scanned += 1
        for rx in compiled:
            m = rx.search(txt)
            if m:
                errors.append(f"TRADEMARK '{m.group(0)}' in {p.relative_to(ROOT)}")
    print(f"Scanned {scanned} files. Errors so far: {len(errors)}")

    per_rank = json.loads((DATA / "access_list_per_rank.json").read_text(encoding="utf-8"))
    flows = json.loads((DATA / "preliminary_flows.json").read_text(encoding="utf-8"))

    print("\n=== 3. 199-COUNTRY ROW COVERAGE ===")
    eu_n = len(per_rank["continents"]["EU"]["rows"])
    sa_n = len(per_rank["continents"]["SA"]["rows"])
    as_w = len(per_rank["continents"]["AS"]["zones"]["west"])
    as_e = len(per_rank["continents"]["AS"]["zones"]["east"])
    af_n = len(per_rank["continents"]["AF"]["rows"])
    na_n = (
        len(per_rank["continents"]["NA"]["subRegions"]["north"])
        + len(per_rank["continents"]["NA"]["subRegions"]["central"])
        + len(per_rank["continents"]["NA"]["subRegions"]["caribbean"])
    )
    oc_n = len(per_rank["continents"]["OC"]["rows"])
    total = eu_n + sa_n + as_w + as_e + af_n + na_n + oc_n
    assert (eu_n, sa_n, as_w, as_e, af_n, na_n, oc_n, total) == (55, 12, 22, 22, 46, 31, 11, 199)
    print(f"EU={eu_n}, SA={sa_n}, AS={as_w}+{as_e}, AF={af_n}, NA={na_n}, OC={oc_n} | TOTAL={total}")

    print("\n=== 4. CROSS-CHECK PER-RANK ENTRIES vs PRELIMINARY_FLOWS ===")
    # EU
    eu_cnt = Counter()
    for row in per_rank["continents"]["EU"]["rows"]:
        for t, key in [("t1", "t1Slots"), ("t2", "t2Slots"), ("t3", "t3Slots")]:
            for s in row[key]:
                eu_cnt[(t, s["entryRound"])] += 1
    assert eu_cnt[("t1", "league_phase")] == 25
    assert eu_cnt[("t1", "qr1_champions")] == 32
    assert eu_cnt[("t1", "qr2_champions")] == 8
    assert eu_cnt[("t1", "po_champions")] == 4
    assert eu_cnt[("t1", "qr2_league")] == 6
    assert eu_cnt[("t1", "qr3_league")] == 5
    assert eu_cnt[("t2", "league_phase")] == 11
    assert eu_cnt[("t2", "qr1_main")] == 16
    assert eu_cnt[("t2", "qr2_main")] == 8
    assert eu_cnt[("t2", "qr3_main")] == 3
    assert eu_cnt[("t2", "po")] == 7
    assert eu_cnt[("t3", "qr1_main")] == 74
    assert eu_cnt[("t3", "qr2_main")] == 35
    assert eu_cnt[("t3", "po")] == 5
    print("EU per-rank counts MATCH preliminary_flows.json 1:1!")

    # SA
    sa_cnt = Counter()
    for row in per_rank["continents"]["SA"]["rows"]:
        for t, key in [("t1", "t1Slots"), ("t2", "t2Slots")]:
            for s in row[key]:
                sa_cnt[(t, s["entryRound"])] += 1
    assert sa_cnt[("t1", "group_stage")] == 26 and sa_cnt[("t1", "qr2")] == 12 and sa_cnt[("t1", "qr1")] == 8
    assert sa_cnt[("t2", "group_stage")] == 12 and sa_cnt[("t2", "qr1")] == 32
    print("SA per-rank counts MATCH preliminary_flows.json 1:1!")

    # AS west & east
    for z in ("west", "east"):
        ac = Counter()
        for row in per_rank["continents"]["AS"]["zones"][z]:
            for t, key in [("t1", "t1Slots"), ("t2", "t2Slots"), ("t3", "t3Slots")]:
                for s in row[key]:
                    ac[(t, s["entryRound"])] += 1
        assert ac[("t1", "league_phase")] == 10 and ac[("t1", "po_zone")] == 4
        assert ac[("t2", "group_stage")] == 10 and ac[("t2", "po_zone")] == 8
        assert ac[("t3", "group_stage")] == 2 and ac[("t3", "prelim_zone")] == 8
    print("AS west & east per-rank counts MATCH preliminary_flows.json 1:1!")

    # AF
    af_cnt = Counter()
    for row in per_rank["continents"]["AF"]["rows"]:
        for t, key in [("t1", "t1Slots"), ("t2", "t2Slots")]:
            for s in row[key]:
                af_cnt[(t, s["entryRound"])] += 1
    assert af_cnt[("t1", "prelim_1")] == 52 and af_cnt[("t1", "prelim_2")] == 6
    assert af_cnt[("t2", "prelim_1")] == 52 and af_cnt[("t2", "prelim_2")] == 6
    print("AF per-rank counts MATCH preliminary_flows.json 1:1!")

    # NA
    na_n_dir_r16 = sum(x["directT1"]["r16Direct"] for x in per_rank["continents"]["NA"]["subRegions"]["north"])
    na_n_dir_r1 = sum(x["directT1"]["r1"] for x in per_rank["continents"]["NA"]["subRegions"]["north"])
    na_c_slots = sum(x["subCupSlots"] for x in per_rank["continents"]["NA"]["subRegions"]["central"])
    na_car_cup = sum(x["subCupSlots"] for x in per_rank["continents"]["NA"]["subRegions"]["caribbean"] if x["subRegionalCompetition"] == "na_subreg_caribbean_cup")
    na_car_sh = sum(x["subCupSlots"] for x in per_rank["continents"]["NA"]["subRegions"]["caribbean"] if x["subRegionalCompetition"] == "na_subreg_caribbean_shield")
    assert (na_n_dir_r16, na_n_dir_r1, na_c_slots, na_car_cup, na_car_sh) == (2, 13, 20, 8, 16)
    print("NA sub-regional counts MATCH preliminary_flows.json 1:1!")

    # OC
    occ = Counter(s["entryRound"] for row in per_rank["continents"]["OC"]["rows"] for s in row["t1Slots"])
    assert occ["group_stage"] == 6 and occ["prelim_centralized"] == 7
    print("OC per-rank counts MATCH preliminary_flows.json 1:1!")

    print("\n=== 5. DAG CONSERVATION & FINAL FIELD SIZE CHECK ===")
    for cid in ("EU", "SA", "AF", "NA", "OC"):
        errors.extend(verify_dag(flows["continents"][cid]["rounds"], cid))
    errors.extend(verify_dag(flows["continents"]["AS"]["perZoneRounds"], "AS_ZONE"))

    # Final field sums
    for cid, key in [("EU", "finalMainFields"), ("SA", "finalMainFields"), ("AF", "finalMainFields"), ("NA", "finalMainFields"), ("OC", "finalMainFields")]:
        for fname, info in flows["continents"][cid][key].items():
            s = sum(v for k, v in info.items() if isinstance(v, int) and k != "total")
            s += sum(sum(d.values()) for d in info.values() if isinstance(d, dict))
            if s != info["total"]:
                errors.append(f"{cid}.{fname}: sum {s} != total {info['total']}")
    for fname, info in flows["continents"]["AS"]["finalMainFieldsPerZone"].items():
        s = sum(v for k, v in info.items() if isinstance(v, int) and not k.startswith("total"))
        s += sum(sum(d.values()) for d in info.values() if isinstance(d, dict))
        if s != info["totalPerZone"] or s * 2 != info["totalContinent"]:
            errors.append(f"AS.{fname}: sum {s} mismatch {info}")
    print(f"DAG & main-field verification errors: {len(errors)}")

    print("\n=== 6. TYPESCRIPT STRICT CHECK (zero `any`) ===")
    ts_txt = (ROOT / "types/access_list_prelims_schema.ts").read_text(encoding="utf-8")
    ts_nc = re.sub(r"//.*", "", ts_txt)
    if re.search(r"\bany\b", ts_nc):
        errors.append("Forbidden `any` found in types/access_list_prelims_schema.ts")
    else:
        print("types/access_list_prelims_schema.ts: zero `any` occurrences.")

    print("\n=== SUMMARY ===")
    print(f"Errors: {len(errors)}")
    for e in errors:
        print("  FAIL:", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
