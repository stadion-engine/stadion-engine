#!/usr/bin/env python3
"""Run the extra access-list and preliminary-flow validator on the extra pack."""

from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data/coefficients"
SCRIPT = DATA / "scripts/validate_access_list_prelims.py"

PACK_FILES = [
    DATA / "access_list_per_rank.json",
    DATA / "preliminary_flows.json",
    DATA / "preliminary_window_schedule_notes.json",
    DATA / "types/access_list_prelims_schema.ts",
    DATA / "types/access_list_prelims.ts",
    DATA / "rust/preliminary_brackets_ref.rs",
    SCRIPT,
    ROOT / "docs/coefficients/04_RANK_BY_RANK_SLOTS_AND_PRELIMS.md",
    ROOT / ".cursor/rules/access-list-prelims.mdc",
]


def main() -> int:
    source = SCRIPT.read_text(encoding="utf-8")
    source = source.replace(
        'ROOT = Path(__file__).resolve().parent.parent\nDATA = ROOT / "data/coefficients"',
        'ROOT = Path(__file__).resolve().parent.parent\nDATA = ROOT',
    )
    with tempfile.TemporaryDirectory(prefix="stadion-prelims-") as raw:
        stage = Path(raw)
        for path in PACK_FILES:
            if not path.is_file():
                continue
            relative = path.name
            if path.parent.name in {"types", "rust", "scripts"}:
                relative = f"{path.parent.name}/{path.name}"
            elif path.suffix == ".md":
                relative = f"docs/{path.name}"
            elif path.suffix == ".mdc":
                relative = path.name
            target = stage / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
        staged_script = stage / "scripts/validate_access_list_prelims.py"
        namespace = {"__name__": "__main__", "__file__": str(staged_script)}
        try:
            exec(compile(source, str(staged_script), "exec"), namespace)
        except SystemExit as exit_error:
            code = exit_error.code
            return int(code) if isinstance(code, int) else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
