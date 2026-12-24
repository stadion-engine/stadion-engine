#!/usr/bin/env python3
"""Run the world competitions validator stored with the world data package."""

from pathlib import Path
import runpy
import sys

SCRIPT = Path(__file__).resolve().parent.parent / "data/world/scripts/validate_world_competitions.py"
sys.argv[0] = str(SCRIPT)
runpy.run_path(str(SCRIPT), run_name="__main__")
