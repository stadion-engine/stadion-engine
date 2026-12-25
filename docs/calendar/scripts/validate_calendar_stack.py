#!/usr/bin/env python3
"""
Stadion Engine - Calendar Hierarchy Validator (Layer 0 -> Layer 1 -> Layer 2)
Validates bitsets [u64; 6], checks World vs Continental collisions (2026-2030),
verifies national rollover uniqueness/distribution, and simulates fallback
assignment for all 199 countries.
"""

from __future__ import annotations

import datetime
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Dict, List, Set, Tuple

def find_data_dir() -> Path:
    """The calendar files live in `data/` at the repository root."""
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "data" / "world_calendar.json").exists():
            return parent / "data"
    return here.parent.parent / "data"


DATA_DIR = find_data_dir()


def is_leap(year: int) -> bool:
    return (year % 4 == 0 and year % 100 != 0) or (year % 400 == 0)


def parse_mmdd(mmdd: str, year: int) -> datetime.date:
    m, d = map(int, mmdd.split("-"))
    return datetime.date(year, m, d)


def doy(d: datetime.date) -> int:
    return d.timetuple().tm_yday - 1  # 0-based


def expand_range_dates(start_mmdd: str, end_mmdd: str, year: int) -> Set[int]:
    """Return 0-based DOYs in `year` covered by [start_mmdd, end_mmdd].
    Handles cross-year wrap (e.g., 12-15 -> 01-18).
    """
    sm, sd = map(int, start_mmdd.split("-"))
    em, ed = map(int, end_mmdd.split("-"))
    result: Set[int] = set()
    if (sm, sd) <= (em, ed):
        cur = datetime.date(year, sm, sd)
        end = datetime.date(year, em, ed)
        while cur <= end:
            result.add(doy(cur))
            cur += datetime.timedelta(days=1)
    else:
        # Wrap around Dec 31 -> Jan 1
        cur = datetime.date(year, sm, sd)
        end_y = datetime.date(year, 12, 31)
        while cur <= end_y:
            result.add(doy(cur))
            cur += datetime.timedelta(days=1)
        cur = datetime.date(year, 1, 1)
        end = datetime.date(year, em, ed)
        while cur <= end:
            result.add(doy(cur))
            cur += datetime.timedelta(days=1)
    return result


def mask_from_days(days: Set[int]) -> List[int]:
    words = [0] * 6  # [u64; 6] = 384 bits
    for d in days:
        if 0 <= d < 384:
            words[d // 64] |= (1 << (d % 64))
    return words


def mask_and(a: List[int], b: List[int]) -> List[int]:
    return [x & y for x, y in zip(a, b)]


def mask_or(a: List[int], b: List[int]) -> List[int]:
    return [x | y for x, y in zip(a, b)]


def mask_to_days(mask: List[int]) -> List[int]:
    out: List[int] = []
    for w_idx, w in enumerate(mask):
        if w == 0:
            continue
        for b in range(64):
            if (w >> b) & 1:
                out.append(w_idx * 64 + b)
    return out


def doy_to_mmdd(day_idx: int, year: int) -> str:
    d = datetime.date(year, 1, 1) + datetime.timedelta(days=day_idx)
    return d.strftime("%m-%d")


def fnv1a_32(text: str) -> int:
    h = 0x811C9DC5
    for byte in text.encode("utf-8"):
        h ^= byte
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def main() -> int:
    world = json.loads((DATA_DIR / "world_calendar.json").read_text(encoding="utf-8"))
    cont = json.loads((DATA_DIR / "continental_calendars.json").read_text(encoding="utf-8"))
    over = json.loads((DATA_DIR / "national_overrides.json").read_text(encoding="utf-8"))
    fb = json.loads((DATA_DIR / "national_fallback_ranges.json").read_text(encoding="utf-8"))

    errors: List[str] = []
    warnings: List[str] = []

    print("=== 1. LAYER 0 vs LAYER 1 OVERLAP CHECK (Years 2026-2030) ===")
    for year in range(2026, 2031):
        # Build World international annual mask (with buffers!) + Intercontinental
        world_hard_days: Set[int] = set()
        world_buf_days: Set[int] = set()
        world_intercont_days: Set[int] = set()
        for win in world["reservedDates"]["recurringAnnual"]:
            days = expand_range_dates(win["start"], win["end"], year)
            if win["id"] == "WORLD_INTERCONTINENTAL_FINAL_SLOT":
                world_intercont_days |= days
            else:
                world_hard_days |= days
                rel = win.get("releaseBufferDays", 0)
                rec = win.get("recoveryBufferDays", 0)
                lo = min(days) - rel
                hi = max(days) + rec
                max_d = 365 if is_leap(year) else 364
                for d in range(max(0, lo), min(max_d, hi) + 1):
                    world_buf_days.add(d)

        # Quadrennial check
        quad_days: Set[int] = set()
        for q in world["reservedDates"]["quadrennial"]:
            if year % 4 == q["yearMod4"]:
                quad_days |= expand_range_dates(q["start"], q["end"], year)

        world_club_block = mask_from_days(world_hard_days | world_buf_days | world_intercont_days)

        for c in cont["continents"]:
            cid = c["id"]
            for rw in c["reservedMatchWindows"]:
                rw_days = expand_range_dates(rw["start"], rw["end"], year)
                rw_mask = mask_from_days(rw_days)
                hit_days = mask_to_days(mask_and(world_club_block, rw_mask))
                if hit_days:
                    mmdds = [doy_to_mmdd(d, year) for d in hit_days]
                    errors.append(
                        f"[{year}] OVERLAP {cid}.{rw['id']} vs World block (incl buffers/Intercont): {mmdds[:5]} (total {len(mmdds)}d)"
                    )

            # Check national team continental tournament vs Quadrennial WC/CWC
            nt = c.get("nationalTeamTournament")
            if nt:
                plays = (
                    ("yearMod4" in nt and year % 4 == nt["yearMod4"])
                    or ("yearMod2" in nt and year % 2 == nt["yearMod2"])
                )
                if plays and quad_days:
                    nt_days = expand_range_dates(nt["start"], nt["end"], year)
                    nt_hit = nt_days & quad_days
                    if nt_hit:
                        warnings.append(
                            f"[{year}] NT Tournament overlap: {cid}.{nt['id']} overlaps World Quadrennial ({len(nt_hit)}d) - handle via priority/overlay."
                        )

    print(f"Layer 0/1 check done. Errors: {len(errors)}, Warnings: {len(warnings)}")
    for w in warnings:
        print("  WARN:", w)
    for e in errors:
        print("  ERR :", e)

    print("\n=== 2. ROLLOVER COLLISION & FORBIDDEN DATE CHECK ===")
    ref_year = 2027  # non-leap canonical test year
    forbidden = set(world["nationalRolloverConstraints"]["forbiddenNationalRolloverDates"])
    cont_rollovers: Dict[str, str] = {}
    for c in cont["continents"]:
        rd = c["continentalRolloverDate"]
        if rd in forbidden:
            errors.append(f"Continental rollover {c['id']}={rd} hits forbidden World date!")
        if rd in cont_rollovers:
            errors.append(f"Continental rollover collision: {c['id']} and {cont_rollovers[rd]} both on {rd}!")
        cont_rollovers[rd] = c["id"]
        forbidden.add(rd)

    # Also keep rollovers outside international core windows
    intl_core_days: Set[int] = set()
    for win in world["reservedDates"]["recurringAnnual"]:
        if win["id"].startswith("WORLD_INTL_"):
            intl_core_days |= expand_range_dates(win["start"], win["end"], ref_year)

    day_counts: Counter[str] = Counter()
    seen_codes: Set[str] = set()
    min_pre = world["nationalRolloverConstraints"]["minPreSeasonDays"]
    min_off = world["nationalRolloverConstraints"]["minOffSeasonDays"]
    cap = world["nationalRolloverConstraints"]["maxCountriesPerRolloverDay"]

    for country in over["countries"]:
        code = country["countryCode"]
        if code in seen_codes:
            errors.append(f"Duplicate override countryCode: {code}")
        seen_codes.add(code)

        rd = country["rolloverDate"]
        if rd in forbidden:
            errors.append(f"Override {code} rollover {rd} hits World/Continental reserved rollover date!")
        if doy(parse_mmdd(rd, ref_year)) in intl_core_days:
            errors.append(f"Override {code} rollover {rd} hits international window!")

        day_counts[rd] += 1

        # Verify pre-season and off-season gaps (distance on circular 365-day year)
        r_doy = doy(parse_mmdd(rd, ref_year))
        s_doy = doy(parse_mmdd(country["seasonWindow"]["start"], ref_year))
        e_doy = doy(parse_mmdd(country["seasonWindow"]["end"], ref_year))
        pre_gap = (s_doy - r_doy) % 365
        off_gap = (r_doy - e_doy) % 365
        if pre_gap < min_pre:
            warnings.append(f"Override {code}: pre-season gap {pre_gap}d < {min_pre}d (rollover={rd}, start={country['seasonWindow']['start']})")
        if off_gap < min_off:
            warnings.append(f"Override {code}: off-season gap {off_gap}d < {min_off}d (end={country['seasonWindow']['end']}, rollover={rd})")

    # Check uniqueness of overrides
    print(f"Mandatory overrides verified: {len(seen_codes)} countries.")
    print(f"Max overrides on a single day: {max(day_counts.values()) if day_counts else 0} (cap={cap})")

    print("\n=== 3. SIMULATING 199-COUNTRY ROLLOVER STAGGERING (60 fixed + 139 fallback) ===")
    sim_counts = Counter(day_counts)
    assigned_fb = 0
    for prof in fb["profiles"]:
        n = prof["expectedCountries"]
        if n == 0:
            continue
        raw_days = sorted(expand_range_dates(prof["rolloverRange"]["start"], prof["rolloverRange"]["end"], ref_year))
        valid_days = []
        for d in raw_days:
            mmdd = doy_to_mmdd(d, ref_year)
            if mmdd in forbidden:
                continue
            if d in intl_core_days:
                continue
            valid_days.append(mmdd)
        if not valid_days:
            errors.append(f"Fallback profile {prof['id']} has NO valid rollover days!")
            continue

        for i in range(n):
            pseudo_code = f"{prof['id']}_{i:02d}"
            start_idx = fnv1a_32(pseudo_code) % len(valid_days)
            chosen = None
            # Search for first day below cap, preferring lowest load in small local window
            for offset in range(len(valid_days)):
                cand = valid_days[(start_idx + offset) % len(valid_days)]
                if sim_counts[cand] < cap:
                    # Look ±3 ahead for even lower load
                    best = cand
                    for k in range(1, min(4, len(valid_days))):
                        alt = valid_days[(start_idx + offset + k) % len(valid_days)]
                        if sim_counts[alt] < sim_counts[best]:
                            best = alt
                    chosen = best
                    break
            if chosen is None:
                errors.append(f"Fallback profile {prof['id']} EXHAUSTED cap={cap} for country {pseudo_code}!")
            else:
                sim_counts[chosen] += 1
                assigned_fb += 1

    total_countries = len(seen_codes) + assigned_fb
    peak_day, peak_val = sim_counts.most_common(1)[0]
    days_used = len(sim_counts)
    dist_hist = Counter(sim_counts.values())

    print(f"Total countries assigned: {total_countries} (target=199)")
    print(f"Distinct rollover dates used: {days_used}")
    print(f"Peak load on a single day: {peak_val} countries on {peak_day} (hard cap={cap})")
    print("Load histogram (#countries/day -> #days):", dict(sorted(dist_hist.items())))

    by_month: Counter[str] = Counter()
    for mmdd, cnt in sim_counts.items():
        by_month[mmdd[:2]] += cnt
    print("Rollovers by month (MM: count):", dict(sorted(by_month.items())))

    if peak_val > cap:
        errors.append(f"Peak rollover load {peak_val} exceeds cap {cap}!")
    if total_countries != 199:
        errors.append(f"Total countries {total_countries} != 199!")

    print("\n=== SUMMARY ===")
    print(f"Errors: {len(errors)} | Warnings: {len(warnings)}")
    for e in errors:
        print("  FAIL:", e)
    for w in warnings:
        print("  WARN:", w)

    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
