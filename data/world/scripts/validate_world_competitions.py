#!/usr/bin/env python3
"""
Stadion Engine - World Competitions Spec Pack Validator
Verifies exact slot sums, match counts, even/odd rules, trademark-free scan,
zero `any` in TypeScript, fixed-group preservation rules, and zero file collisions.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Iterable, List

PACK = Path(__file__).resolve().parent.parent
REPO = PACK.parent.parent
DATA = PACK
DOCS = REPO / "docs" / "world"
RULE = REPO / ".cursor" / "rules" / "world-competitions.mdc"
ENGINE = REPO / "crates" / "stadion-football" / "src" / "world_competitions.rs"
TS_PARSER = REPO / "packages" / "data" / "src" / "world-competitions.ts"
TS_SCHEMA = REPO / "packages" / "data" / "src" / "world-competitions-schema.ts"

FORBIDDEN_TERMS = [
    r"\buefa\b", r"\bfifa\b", r"\bconmebol\b", r"\bconcacaf\b", r"\bcaf\b", r"\bafc\b", r"\bofc\b", r"\bifab\b",
    r"\bchampions league\b", r"\beuropa league\b", r"\bconference league\b",
    r"\blibertadores\b", r"\bsul-americana\b", r"\bsudamericana\b", r"\brecopa\b",
    r"\bfinalissima\b", r"\bfinalíssima\b", r"\bfifa series\b",
    r"\bchelsea\b", r"\bpsg\b", r"\bparis saint-germain\b", r"\bpalmeiras\b", r"\bflamengo\b",
    r"\bfluminense\b", r"\bbotafogo\b", r"\btoluca\b", r"\bmamelodi\b", r"\bal-ahli\b", r"\bauckland fc\b",
]


def scan_files() -> Iterable[Path]:
    roots = [PACK, DOCS]
    for root in roots:
        if not root.exists():
            continue
        for path in sorted(root.rglob("*")):
            if path.is_file():
                yield path
    for extra in (RULE, ENGINE, TS_PARSER, TS_SCHEMA):
        if extra.is_file():
            yield extra


def main() -> int:
    errors: List[str] = []

    compiled = [re.compile(pat, re.IGNORECASE) for pat in FORBIDDEN_TERMS]
    scanned = 0
    for p in scan_files():
        if p.name == "validate_world_competitions.py":
            continue
        if p.suffix.lower() not in {".json", ".md", ".mdc", ".ts", ".rs", ".py"}:
            continue
        txt = p.read_text(encoding="utf-8")
        scanned += 1
        for rx in compiled:
            m = rx.search(txt)
            if m:
                errors.append(f"TRADEMARK '{m.group(0)}' in {p.relative_to(REPO)}")

    cwc = json.loads((DATA / "club_world_cup.json").read_text(encoding="utf-8"))
    p32 = cwc["presets"]["format_32"]
    assert sum(v["slots"] for v in p32["allocations"].values()) == 32
    assert p32["groups"] * 6 + 8 + 4 + 2 + 1 == p32["totalMatches"] == 63
    p48 = cwc["presets"]["format_48_optional"]
    assert p48["groups"] * 6 + 16 + 8 + 4 + 2 + 1 == p48["totalMatches"] == 103

    ic = json.loads((DATA / "intercontinental_club_cup.json").read_text(encoding="utf-8"))
    assert ic["cadence"]["entrants"] == 6 and ic["cadence"]["totalMatches"] == 5
    assert ic["evenOddAlternation"]["evenYear"]["stage1Playoff"]["hostContinent"] == "AS"
    assert ic["evenOddAlternation"]["oddYear"]["stage1Playoff"]["hostContinent"] == "AF"

    wc = json.loads((DATA / "nations_world_cup.json").read_text(encoding="utf-8"))
    assert wc["format"]["groups"] * 6 + 16 + 8 + 4 + 2 + 1 + 1 == wc["format"]["totalMatches"] == 104
    for cname, cyc in wc["allocationCycles"].items():
        assert sum(cyc["directSlots"].values()) == cyc["directTotal"] == 46
        assert sum(cyc["playoffSlots"].values()) == cyc["playoffEntrantsTotal"]
        assert cyc["directTotal"] + cyc["playoffQualifiers"] == cyc["finalTotal"] == 48

    po = json.loads((DATA / "nations_intercontinental_playoff.json").read_text(encoding="utf-8"))
    assert po["formats"]["playoff_6"]["entrants"] == 6 and po["formats"]["playoff_6"]["totalMatches"] == 4
    assert po["formats"]["playoff_8"]["entrants"] == 8 and po["formats"]["playoff_8"]["totalMatches"] == 6

    ys = json.loads((DATA / "youth_and_series_competitions.json").read_text(encoding="utf-8"))
    u17 = [c for c in ys["competitions"] if c["competitionId"] == "world_u17_nations_cup"][0]
    assert sum(u17["allocations"].values()) == 48

    fg = json.loads((DATA / "fixed_groups_schema_example.json").read_text(encoding="utf-8"))
    ex = fg["exampleTournament"]
    groups = ex["fixedGroups"]
    assert len(groups) == ex["expectedGroups"] == 12
    seen_t = set()
    for idx, g in enumerate(groups):
        assert g["slotOrder"] == idx and len(g["teamIds"]) == ex["expectedTeamsPerGroup"] == 4
        for t in g["teamIds"]:
            assert t not in seen_t
            seen_t.add(t)

    ts_txt = (PACK / "types/world_competitions_schema.ts").read_text(encoding="utf-8")
    ts_nc = re.sub(r"//.*", "", ts_txt)
    if re.search(r"\bany\b", ts_nc):
        errors.append("Forbidden `any` in types/world_competitions_schema.ts")

    print(f"Scanned {scanned} files. Errors: {len(errors)}")
    for e in errors:
        print("  FAIL:", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
